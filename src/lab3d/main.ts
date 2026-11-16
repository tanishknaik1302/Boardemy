/**
 * BOARDEMY 3D: the circuit editor as a single page. Same data model, netlist, checks and
 * Arduino simulator as the 2D app (src/lab), drawn and edited in three.js.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { boardOutline, bom, buildNets, checkDesign, echoMicros, evaluate, inputOf, netlistText, type Evaluation, type IoState, type Issue, type Netlist } from '../lab/circuit';
import { CIRCUIT_LESSONS, Observer, evaluateLesson, type CircuitLesson } from '../lab/curriculum';
import { EXAMPLES, blankDesign } from '../lab/examples';
import { LED_COLORS, PART_GROUPS, PARTS, formatOhms, partBox, pinKey, pinLabel, refDes } from '../lab/parts';
import { Sketch } from '../lab/sim';
import type { Design, Part, PartType, PinRef, Rotation, Wire } from '../lab/types';
import { GRID_MM } from '../lab/types';
import { buildModel, outline, type Live, type Model } from './models';

let visible = false; // the app shell shows Home first; onShow() turns the circuits workspace on

/* ───────────────────────── storage (this browser only) ───────────────────────── */

const KEY_INDEX = 'boardemy3d:designs';
const KEY_LAST = 'boardemy3d:last';
const keyOf = (id: string) => `boardemy3d:design:${id}`;
const newId = () => Math.random().toString(36).slice(2, 10);
const store = {
  get<T>(k: string, fallback: T): T {
    try {
      const v = localStorage.getItem(k);
      return v ? (JSON.parse(v) as T) : fallback;
    } catch {
      return fallback;
    }
  },
  set(k: string, v: unknown) {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch {
      /* blocked or full: the design stays open in this tab */
    }
  },
  del(k: string) {
    try {
      localStorage.removeItem(k);
    } catch {
      /* ignore */
    }
  },
};
interface Meta {
  id: string;
  name: string;
  updated: number;
}
const listDesigns = () => {
  const raw = store.get<unknown>(KEY_INDEX, []);
  const list = Array.isArray(raw) ? (raw as Meta[]).filter((m) => m && typeof m.id === 'string' && typeof m.name === 'string') : [];
  return list.sort((a, b) => (Number(b.updated) || 0) - (Number(a.updated) || 0));
};
function saveDesign(d: Design) {
  store.set(keyOf(d.id), d);
  store.set(KEY_INDEX, [...listDesigns().filter((m) => m.id !== d.id), { id: d.id, name: d.name, updated: d.updated }]);
  store.set(KEY_LAST, d.id);
}
function fresh(base: Omit<Design, 'id' | 'created' | 'updated'>): Design {
  const now = Date.now();
  return { ...structuredClone(base), id: newId(), created: now, updated: now };
}

/* ───────────────────────── state ───────────────────────── */

type Sel = { kind: 'part' | 'wire'; id: string } | null;
type View = 'circuit' | 'pcb';
let design: Design = (() => {
  const last = store.get<string | null>(KEY_LAST, null);
  const d = last ? store.get<Design | null>(keyOf(last), null) : null;
  return d ?? fresh(EXAMPLES[0]!.design);
})();
let past: Design[] = [];
let future: Design[] = [];
let sel: Sel = null;
let view: View = 'circuit';
let wiring: { from: PinRef; points: { x: number; y: number }[] } | null = null;
let netlist: Netlist = buildNets(design);
let issues: Issue[] = checkDesign(design, netlist, { pcb: false });
let refs = refDes(design.parts);
let saveTimer = 0;
let skipSave = false; // true while opening a design: it is only saved after the first edit
/** The circuit lesson being followed, and its card state (see refreshLesson). */
let lesson: CircuitLesson | null = null;
let lessonUi = { why: false, hint: -1, answer: false, celebrated: false, min: false };
let lessonKey = '';
let lessonDoneHandler: ((id: string, boardMM?: { w: number; h: number }) => void) | null = null;

function commit(next: Design, record = true) {
  if (record) {
    past.push(design);
    if (past.length > 150) past.shift();
    future = [];
  }
  design = { ...next, updated: Date.now() };
  netlist = buildNets(design);
  issues = checkDesign(design, netlist, { pcb: view === 'pcb' });
  refs = refDes(design.parts);
  clearTimeout(saveTimer);
  if (!skipSave) saveTimer = window.setTimeout(() => saveDesign(design), 300);
  sync3d();
  renderPanels();
}
const undo = () => {
  const p = past.pop();
  if (!p) return;
  future.push(design);
  sel = null;
  commit({ ...p, code: design.code }, false);
};
const redo = () => {
  const n = future.pop();
  if (!n) return;
  past.push(design);
  commit({ ...n, code: design.code }, false);
};
function openDesign(d: Design) {
  stopSim();
  design = d;
  past = [];
  future = [];
  sel = null;
  wiring = null;
  clearTimeout(saveTimer);
  skipSave = true;
  commit(d, false);
  skipSave = false;
  ($('#name') as HTMLInputElement).value = d.name;
  ($('#code') as HTMLTextAreaElement).value = d.code;
  renderGutter();
  rebuildAll();
  fit();
}

/* ───────────────────────── DOM helpers ───────────────────────── */

const $ = (s: string) => document.querySelector(s) as HTMLElement;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const cssVar = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/* ───────────────────────── three.js scene ───────────────────────── */

const host = $('#stage');
// Rendered the way CADEMY renders parts: flat (no tone mapping), no shadows, a transparent
// canvas over the workspace gradient, matte bodies with dark feature edges, and a light
// that travels with the camera.
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(1.75, window.devicePixelRatio));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;
renderer.setClearColor(0x000000, 0);
host.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, 1, 0.5, 4000);
camera.position.set(14, 48, 52);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.14;
controls.zoomToCursor = true;
// Onshape mouse: right-drag rotates, middle-drag pans, wheel zooms at the cursor;
// left-drag on empty space also rotates, Shift+left or Ctrl+right pans.
controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE };
const panKeys = (e: PointerEvent) => {
  controls.mouseButtons.LEFT = e.shiftKey ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;
  controls.mouseButtons.RIGHT = e.ctrlKey || e.shiftKey ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;
};
renderer.domElement.addEventListener('pointerdown', panKeys, { capture: true });
controls.target.set(13, 0, 5);

const hemi = new THREE.HemisphereLight(0xffffff, 0xb9b4aa, 1.35);
const ambient = new THREE.AmbientLight(0xffffff, 0.45);
const head = new THREE.DirectionalLight(0xffffff, 1.25);
const fill = new THREE.DirectionalLight(0xffffff, 0.35);
fill.position.set(-300, 500, -200);
scene.add(hemi, ambient, head, fill);

// the work plane: Onshape's Top plane (a faint tinted square with a border) with a 0.1-inch grid
const mat = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshBasicMaterial({ visible: false }));
scene.add(mat);
const grid = new THREE.Group();
scene.add(grid);
function buildGrid() {
  grid.children.forEach(dispose);
  grid.clear();
  const plane = cssVar('--ws-plane');
  const fillM = new THREE.Mesh(new THREE.PlaneGeometry(120, 90), new THREE.MeshBasicMaterial({ color: plane, transparent: true, opacity: 0.05, depthWrite: false, side: THREE.DoubleSide }));
  fillM.rotation.x = -Math.PI / 2;
  fillM.position.set(13, -0.02, 8);
  const border = new THREE.LineSegments(new THREE.EdgesGeometry(fillM.geometry), new THREE.LineBasicMaterial({ color: plane, transparent: true, opacity: 0.55 }));
  border.rotation.x = -Math.PI / 2;
  border.position.copy(fillM.position);
  const minor = new THREE.GridHelper(120, 120, plane, plane);
  const major = new THREE.GridHelper(120, 12, plane, plane);
  minor.scale.z = 0.75;
  major.scale.z = 0.75;
  minor.position.set(13, -0.01, 8);
  major.position.set(13, -0.005, 8);
  (minor.material as THREE.LineBasicMaterial).transparent = true;
  (minor.material as THREE.LineBasicMaterial).opacity = 0.05;
  (major.material as THREE.LineBasicMaterial).transparent = true;
  (major.material as THREE.LineBasicMaterial).opacity = 0.2;
  const tag = textSprite('Top', plane);
  tag.scale.setScalar(1.2);
  tag.position.set(-46, 0, -28);
  grid.add(fillM, border, minor, major, tag);
}
function applyTheme() {
  const dark = cssVar('--is-dark') === '1';
  hemi.color.set(dark ? '#c9d4e3' : '#ffffff');
  hemi.groundColor.set(dark ? '#2a3038' : '#b9b4aa');
  hemi.intensity = dark ? 1.15 : 1.35;
  ambient.intensity = dark ? 0.35 : 0.45;
  head.intensity = dark ? 1.5 : 1.25;
  buildGrid();
  rebuildAll();
}
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
new MutationObserver(applyTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

const partsLayer = new THREE.Group();
const wiresLayer = new THREE.Group();
const pcbLayer = new THREE.Group();
const pinsLayer = new THREE.Group();
const overlay = new THREE.Group();
scene.add(pcbLayer, partsLayer, wiresLayer, pinsLayer, overlay);

const models = new Map<string, { model: Model; sig: string }>();
const partSig = (p: Part) => `${p.type}|${JSON.stringify(p.props)}|${view}`;

function place(group: THREE.Object3D, p: Part) {
  group.position.set(p.x, 0, p.y);
  group.rotation.y = (-p.rot * Math.PI) / 180;
}
function anchorWorld(ref: PinRef): THREE.Vector3 | null {
  const m = models.get(ref.part);
  const a = m?.model.anchors[ref.pin];
  if (!m || !a) return null;
  m.model.group.updateMatrixWorld();
  return a.clone().applyMatrix4(m.model.group.matrixWorld);
}

function sync3d() {
  const ids = new Set(design.parts.map((p) => p.id));
  for (const [id, m] of models) {
    if (!ids.has(id)) {
      partsLayer.remove(m.model.group);
      dispose(m.model.group);
      models.delete(id);
    }
  }
  for (const p of design.parts) {
    let entry = models.get(p.id);
    const sig = partSig(p);
    if (!entry || entry.sig !== sig) {
      if (entry) {
        partsLayer.remove(entry.model.group);
        dispose(entry.model.group);
      }
      const model = buildModel(p);
      outline(model.group, cssVar('--ws-edge'));
      model.group.userData.part = p.id;
      model.group.traverse((o) => (o.userData.part = p.id));
      if (view === 'pcb' && p.type === 'arduino') model.group.visible = false;
      entry = { model, sig };
      models.set(p.id, entry);
      partsLayer.add(model.group);
    }
    place(entry.model.group, p);
  }
  buildWires();
  buildPins();
  buildPcb();
  buildOverlay();
}
function rebuildAll() {
  for (const m of models.values()) {
    partsLayer.remove(m.model.group);
    dispose(m.model.group);
  }
  models.clear();
  sync3d();
}
function dispose(o: THREE.Object3D) {
  o.traverse((c) => {
    if ((c as THREE.Mesh).geometry) (c as THREE.Mesh).geometry.dispose();
  });
}

/** Jumper wires in the circuit view; flat copper traces in the PCB view. */
function wirePath(w: Wire): THREE.Vector3[] | null {
  const a = anchorWorld(w.a);
  const b = anchorWorld(w.b);
  if (!a || !b) return null;
  if (view === 'pcb') {
    const y = w.layer === 'top' ? 0.03 : -0.66;
    return [new THREE.Vector3(a.x, y, a.z), ...w.points.map((p) => new THREE.Vector3(p.x, y, p.y)), new THREE.Vector3(b.x, y, b.z)];
  }
  const h = Math.max(a.y, b.y) + 1.6;
  const pts = [a, new THREE.Vector3(a.x, h, a.z), ...w.points.map((p) => new THREE.Vector3(p.x, h, p.y)), new THREE.Vector3(b.x, h, b.z), b];
  return pts.filter((p, i) => i === 0 || p.distanceToSquared(pts[i - 1]!) > 1e-4);
}

function roundedCurve(pts: THREE.Vector3[], r: number) {
  const path = new THREE.CurvePath<THREE.Vector3>();
  let cur = pts[0]!.clone();
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i]!;
    const inDir = p.clone().sub(pts[i - 1]!);
    const outDir = pts[i + 1]!.clone().sub(p);
    const rr = Math.min(r, inDir.length() / 2, outDir.length() / 2);
    const p1 = p.clone().sub(inDir.normalize().multiplyScalar(rr));
    const p2 = p.clone().add(outDir.normalize().multiplyScalar(rr));
    if (cur.distanceTo(p1) > 1e-3) path.add(new THREE.LineCurve3(cur, p1));
    path.add(new THREE.QuadraticBezierCurve3(p1, p.clone(), p2));
    cur = p2;
  }
  path.add(new THREE.LineCurve3(cur, pts[pts.length - 1]!.clone()));
  return path;
}

function buildWires() {
  wiresLayer.children.forEach(dispose);
  wiresLayer.clear();
  for (const w of design.wires) {
    const pts = wirePath(w);
    if (!pts) continue;
    const curve = roundedCurve(pts, view === 'pcb' ? 0.6 : 1.0);
    const segs = Math.max(24, pts.length * 16);
    const selected = sel?.kind === 'wire' && sel.id === w.id;
    let mesh: THREE.Mesh;
    if (view === 'pcb') {
      const color = w.layer === 'top' ? 0xc8793a : 0x4d86d6;
      mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, segs, 0.16, 6, false), new THREE.MeshStandardMaterial({ color, metalness: 0.7, roughness: 0.35, emissive: selected ? 0xffffff : 0x000000, emissiveIntensity: selected ? 0.35 : 0 }));
      mesh.scale.y = 1;
    } else {
      mesh = new THREE.Mesh(
        new THREE.TubeGeometry(curve, segs, 0.2, 8, false),
        new THREE.MeshStandardMaterial({ color: w.color, roughness: 0.45, emissive: selected ? new THREE.Color(cssVar('--accent')) : 0x000000, emissiveIntensity: selected ? 0.6 : 0 }),
      );
      mesh.castShadow = true;
    }
    mesh.userData.wire = w.id;
    wiresLayer.add(mesh);
    // fat invisible copy so wires are easy to click
    const hit = new THREE.Mesh(new THREE.TubeGeometry(curve, segs, 0.6, 5, false), new THREE.MeshBasicMaterial({ visible: false }));
    hit.userData.wire = w.id;
    wiresLayer.add(hit);
  }
}

const pinGeo = new THREE.SphereGeometry(0.42, 12, 8);
const pinMat = new THREE.MeshBasicMaterial({ color: 0xe09a55, transparent: true, opacity: 0 });
const pinMatShow = new THREE.MeshBasicMaterial({ color: 0xe09a55, transparent: true, opacity: 0.45 });
const pinMatHot = new THREE.MeshBasicMaterial({ color: 0xffc58a, transparent: true, opacity: 0.95 });
let hotPin: string | null = null;
function buildPins() {
  pinsLayer.clear();
  if (running) return;
  for (const p of design.parts) {
    if (view === 'pcb' && p.type === 'arduino') {
      /* pads stand in for the headers */
    }
    for (const pin of PARTS[p.type].pins) {
      const at = anchorWorld({ part: p.id, pin: pin.id });
      if (!at) continue;
      if (view === 'pcb') at.y = 0.1;
      const key = `${p.id}:${pin.id}`;
      const isFrom = wiring && pinKey(wiring.from) === key;
      const m = new THREE.Mesh(pinGeo, key === hotPin || isFrom ? pinMatHot : wiring ? pinMatShow : pinMat);
      m.position.copy(at);
      m.userData.pin = key;
      pinsLayer.add(m);
    }
  }
}

/** PCB view: the shield board (outline from the parts), pads and the Arduino's outline below. */
function buildPcb() {
  pcbLayer.children.forEach(dispose);
  pcbLayer.clear();
  mat.visible = view === 'circuit';
  grid.visible = view === 'circuit';
  if (view !== 'pcb') return;
  const b = boardOutline(design);
  if (!b) return;
  const shape = new THREE.Shape();
  const r = 1.2;
  const [x0, y0, x1, y1] = [b.x, b.y, b.x + b.w, b.y + b.h];
  shape.moveTo(x0 + r, y0);
  shape.lineTo(x1 - r, y0);
  shape.quadraticCurveTo(x1, y0, x1, y0 + r);
  shape.lineTo(x1, y1 - r);
  shape.quadraticCurveTo(x1, y1, x1 - r, y1);
  shape.lineTo(x0 + r, y1);
  shape.quadraticCurveTo(x0, y1, x0, y1 - r);
  shape.lineTo(x0, y0 + r);
  shape.quadraticCurveTo(x0, y0, x0 + r, y0);
  const slab = new THREE.Mesh(
    new THREE.ExtrudeGeometry(shape, { depth: 0.63, bevelEnabled: false }),
    new THREE.MeshStandardMaterial({ color: 0x1d6b40, roughness: 0.45, transparent: true, opacity: 0.88 }),
  );
  slab.rotation.x = Math.PI / 2;
  slab.receiveShadow = true;
  pcbLayer.add(slab);
  const edge = new THREE.LineSegments(new THREE.EdgesGeometry(slab.geometry), new THREE.LineBasicMaterial({ color: 0xe5c94a }));
  edge.rotation.x = Math.PI / 2;
  pcbLayer.add(edge);
  const pad = new THREE.MeshStandardMaterial({ color: 0xd9a441, metalness: 0.8, roughness: 0.3 });
  const hole = new THREE.MeshBasicMaterial({ color: 0x0b0f0d });
  for (const p of design.parts) {
    for (const pin of PARTS[p.type].pins) {
      const at = anchorWorld({ part: p.id, pin: pin.id });
      if (!at) continue;
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.7, 16), pad);
      ring.position.set(at.x, -0.31, at.z);
      const h = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.72, 10), hole);
      h.position.copy(ring.position);
      pcbLayer.add(ring, h);
    }
    if (p.type === 'arduino') {
      // the Uno itself sits under the shield: show its outline faintly
      const ghost = new THREE.Mesh(new THREE.BoxGeometry(27, 0.63, 21), new THREE.MeshBasicMaterial({ color: 0x0f7d86, transparent: true, opacity: 0.18, depthWrite: false }));
      const g = new THREE.Group();
      ghost.position.set(13.5, -9, 10.5);
      g.add(ghost);
      place(g, p);
      pcbLayer.add(g);
    }
  }
  const label = textSprite(`${(b.w * GRID_MM).toFixed(1)} × ${(b.h * GRID_MM).toFixed(1)} mm · 1.6 mm FR-4 · 2 layers`, '#e5c94a');
  label.position.set(b.x + b.w / 2, 0.1, b.y - 1.6);
  pcbLayer.add(label);

  // silkscreen: the board's name and each part's reference (R1, D1, U2…), printed in white
  const silk = '#f4f4f0';
  const name = textSprite(design.name.slice(0, 32), silk);
  name.scale.setScalar(0.55);
  name.position.set(b.x + b.w / 2, 0.05, b.y + b.h - 1.2);
  pcbLayer.add(name);
  for (const p of design.parts) {
    if (p.type === 'arduino' || p.type === 'via') continue;
    const box = partBox(p);
    const t = textSprite(refs[p.id] ?? '', silk);
    t.scale.setScalar(0.6);
    t.position.set(box.x0 + 0.2 + (t.geometry as THREE.PlaneGeometry).parameters.width * 0.22, 0.05, box.y0 - 0.55);
    pcbLayer.add(t);
  }
  // mounting holes (M3) in the corners, so the board can be screwed into a case
  const ringMat = new THREE.MeshStandardMaterial({ color: 0xd9a441, metalness: 0.8, roughness: 0.3 });
  for (const [x, z] of [[x0 + 1.5, y0 + 1.5], [x1 - 1.5, y0 + 1.5], [x0 + 1.5, y1 - 1.5], [x1 - 1.5, y1 - 1.5]] as const) {
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 0.66, 24), ringMat);
    ring.position.set(x, -0.31, z);
    const h = new THREE.Mesh(new THREE.CylinderGeometry(0.64, 0.64, 0.7, 20), hole);
    h.position.copy(ring.position);
    pcbLayer.add(ring, h);
  }
}

function textSprite(text: string, color: string) {
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d')!;
  ctx.font = '600 44px "IBM Plex Mono", monospace';
  c.width = Math.ceil(ctx.measureText(text).width) + 20;
  c.height = 64;
  ctx.font = '600 44px "IBM Plex Mono", monospace';
  ctx.fillStyle = color;
  ctx.fillText(text, 10, 46);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(c.width / 40, c.height / 40), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  return m;
}

/** Selection box, bend handles and the wire being drawn. */
const bendGeo = new THREE.SphereGeometry(0.5, 14, 10);
function buildOverlay() {
  overlay.children.forEach(dispose);
  overlay.clear();
  if (sel?.kind === 'part') {
    const m = models.get(sel.id);
    if (m) {
      const box = new THREE.Box3().setFromObject(m.model.group);
      const helper = new THREE.Box3Helper(box.expandByScalar(0.3), new THREE.Color(cssVar('--accent')));
      overlay.add(helper);
    }
  }
  if (sel?.kind === 'wire' && !running) {
    const w = design.wires.find((x) => x.id === sel!.id);
    const a = w && anchorWorld(w.a);
    const b = w && anchorWorld(w.b);
    if (w && a && b) {
      const h = view === 'pcb' ? 0.2 : Math.max(a.y, b.y) + 1.6;
      w.points.forEach((p, i) => {
        const s = new THREE.Mesh(bendGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(cssVar('--accent')) }));
        s.position.set(p.x, h, p.y);
        s.userData.bend = `${w.id}:${i}`;
        overlay.add(s);
      });
    }
  }
  if (wiring) {
    const a = anchorWorld(wiring.from);
    if (a) {
      const h = view === 'pcb' ? 0.2 : a.y + 1.6;
      const pts = [a, new THREE.Vector3(a.x, h, a.z), ...wiring.points.map((p) => new THREE.Vector3(p.x, h, p.y)), new THREE.Vector3(mouseGrid.x, h, mouseGrid.y)];
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineDashedMaterial({ color: new THREE.Color(cssVar('--accent')), dashSize: 0.6, gapSize: 0.4 }));
      line.computeLineDistances();
      overlay.add(line);
    }
  }
}

/* ───────────────────────── camera ───────────────────────── */

function resize() {
  const r = host.getBoundingClientRect();
  if (r.width === 0 || r.height === 0) return;
  renderer.setSize(r.width, r.height, false);
  camera.aspect = r.width / Math.max(1, r.height);
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(host);

let camTween: { from: THREE.Vector3; to: THREE.Vector3; tf: THREE.Vector3; tt: THREE.Vector3; t: number } | null = null;
function flyTo(pos: THREE.Vector3, target: THREE.Vector3) {
  camTween = { from: camera.position.clone(), to: pos, tf: controls.target.clone(), tt: target, t: 0 };
}
function fit(top = false) {
  const b = boardOutline(design) ?? { x: -10, y: -10, w: 20, h: 20 };
  const c = new THREE.Vector3(b.x + b.w / 2, 0, b.y + b.h / 2);
  const size = Math.max(b.w, b.h * camera.aspect) / Math.max(1, camera.aspect);
  const dist = Math.max(25, (Math.max(b.w / camera.aspect, b.h) / 2 / Math.tan((camera.fov * Math.PI) / 360)) * 1.85 + size * 0.1);
  const dir = top ? new THREE.Vector3(0, 1, 0.001) : new THREE.Vector3(0.12, 0.85, 0.75).normalize();
  flyTo(c.clone().add(dir.multiplyScalar(dist)), c);
}

/* ───────────────────────── picking and editing ───────────────────────── */

const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
let mouseGrid = { x: 0, y: 0 };

function setRay(e: PointerEvent | MouseEvent) {
  const r = renderer.domElement.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
}
function groundPoint(height = 0) {
  ground.constant = -height;
  const p = new THREE.Vector3();
  return ray.ray.intersectPlane(ground, p) ? { x: p.x, y: p.z } : null;
}
function pick() {
  const pin = ray.intersectObjects(pinsLayer.children, false)[0];
  if (pin) return { pin: pin.object.userData.pin as string };
  const bend = ray.intersectObjects(overlay.children.filter((o) => o.userData.bend), false)[0];
  if (bend) return { bend: bend.object.userData.bend as string };
  const hits = ray.intersectObjects([...wiresLayer.children, ...partsLayer.children], true);
  for (const h of hits) {
    if (!h.object.visible && !h.object.userData.wire) continue;
    if (h.object.userData.wire) return { wire: h.object.userData.wire as string, point: h.point };
    if (h.object.userData.part) return { part: h.object.userData.part as string, point: h.point };
  }
  return {};
}

type Drag =
  | { kind: 'part'; id: string; dx: number; dy: number; before: Design; moved: boolean }
  | { kind: 'bend'; wire: string; index: number; before: Design; moved: boolean; h: number }
  | { kind: 'pot'; id: string; sy: number; start: number }
  | { kind: 'input'; id: string; sy: number; start: number }
  | { kind: 'press'; id: string }
  | { kind: 'orbit'; sx: number; sy: number };
let drag: Drag | null = null;
const snap = (p: { x: number; y: number }) => ({ x: Math.round(p.x), y: Math.round(p.y) });

const canvas = renderer.domElement;
canvas.addEventListener(
  'pointerdown',
  (e) => {
    setRay(e);
    if (e.button === 2) {
      if (wiring) {
        wiring = null;
        buildOverlay();
        buildPins();
        renderPanels();
      }
      return;
    }
    if (e.button !== 0) return;
    const hit = pick();
    const gp = groundPoint();
    const grab = () => {
      controls.enabled = false;
      canvas.setPointerCapture(e.pointerId);
    };

    if (running) {
      if (hit.part) {
        const part = design.parts.find((p) => p.id === hit.part);
        sel = { kind: 'part', id: hit.part };
        if (part?.type === 'button' && sim) {
          sim.io.pressed.add(part.id);
          sim.recompute();
          drag = { kind: 'press', id: part.id };
          grab();
        } else if (part?.type === 'pot' && sim) {
          drag = { kind: 'pot', id: part.id, sy: e.clientY, start: sim.io.pot[part.id] ?? 0.5 };
          grab();
        } else if (part && (part.type === 'slide' || part.type === 'tilt' || part.type === 'pir') && sim) {
          // click to flip / tip / wave
          if (sim.io.pressed.has(part.id)) sim.io.pressed.delete(part.id);
          else sim.io.pressed.add(part.id);
          sim.recompute();
        } else if (part && SENSORS.has(part.type) && sim) {
          drag = { kind: 'input', id: part.id, sy: e.clientY, start: inputOf(part, sim.io) };
          grab();
        }
        buildOverlay();
        renderPanels();
      } else drag = { kind: 'orbit', sx: e.clientX, sy: e.clientY };
      return;
    }

    if (hit.pin) {
      const [part, pin] = hit.pin.split(':') as [string, string];
      if (wiring) finishWire({ part, pin });
      else {
        wiring = { from: { part, pin }, points: [] };
        renderPanels();
      }
      buildPins();
      buildOverlay();
      grab();
      drag = null;
      return;
    }
    if (hit.bend) {
      const [wire, idx] = hit.bend.split(':') as [string, string];
      const w = design.wires.find((x) => x.id === wire)!;
      const a = anchorWorld(w.a)!;
      const b = anchorWorld(w.b)!;
      drag = { kind: 'bend', wire, index: Number(idx), before: design, moved: false, h: view === 'pcb' ? 0.2 : Math.max(a.y, b.y) + 1.6 };
      grab();
      return;
    }
    if (wiring) {
      if (gp) {
        wiring.points.push(snap(gp));
        buildOverlay();
      }
      grab();
      return;
    }
    if (hit.part && gp) {
      const p = design.parts.find((x) => x.id === hit.part)!;
      sel = { kind: 'part', id: p.id };
      drag = { kind: 'part', id: p.id, dx: gp.x - p.x, dy: gp.y - p.y, before: design, moved: false };
      grab();
      buildOverlay();
      buildWires();
      renderPanels();
      return;
    }
    if (hit.wire) {
      sel = { kind: 'wire', id: hit.wire };
      buildWires();
      buildOverlay();
      renderPanels();
      grab();
      return;
    }
    drag = { kind: 'orbit', sx: e.clientX, sy: e.clientY };
  },
  { capture: true },
);

canvas.addEventListener('pointermove', (e) => {
  setRay(e);
  const gp = groundPoint(drag?.kind === 'bend' ? drag.h : 0);
  if (gp) mouseGrid = snap(gp);
  if (wiring) buildOverlay();
  if (!drag) {
    const hit = running ? {} : pick();
    const next = hit.pin ?? null;
    if (next !== hotPin) {
      hotPin = next;
      buildPins();
    }
    setStatus(hit.pin ? describePin(hit.pin) : '');
    canvas.style.cursor = hit.pin ? 'crosshair' : hit.part ? (running ? 'pointer' : 'move') : hit.wire ? 'pointer' : wiring ? 'crosshair' : 'grab';
    return;
  }
  if (drag.kind === 'part' && gp) {
    const raw = groundPoint();
    if (!raw) return;
    const nx = Math.round(raw.x - drag.dx);
    const ny = Math.round(raw.y - drag.dy);
    const p = design.parts.find((x) => x.id === (drag as { id: string }).id);
    if (p && (p.x !== nx || p.y !== ny)) {
      drag.moved = true;
      const id = drag.id;
      commit({ ...design, parts: design.parts.map((x) => (x.id === id ? { ...x, x: nx, y: ny } : x)) }, false);
    }
  } else if (drag.kind === 'bend' && gp) {
    const d = drag;
    const sp = snap(gp);
    const w = design.wires.find((x) => x.id === d.wire);
    if (w && (w.points[d.index]!.x !== sp.x || w.points[d.index]!.y !== sp.y)) {
      d.moved = true;
      commit({ ...design, wires: design.wires.map((x) => (x.id === d.wire ? { ...x, points: x.points.map((p, i) => (i === d.index ? sp : p)) } : x)) }, false);
    }
  } else if (drag.kind === 'pot' && sim) {
    sim.io.pot[drag.id] = Math.max(0, Math.min(1, drag.start + (drag.sy - e.clientY) / 150));
    sim.recompute();
  } else if (drag.kind === 'input' && sim) {
    const part = design.parts.find((p) => p.id === (drag as { id: string }).id);
    const r = part && SENSOR_RANGE[part.type];
    if (r) {
      sim.io.input![drag.id] = Math.max(r.min, Math.min(r.max, drag.start + ((drag.sy - e.clientY) / 150) * (r.max - r.min)));
      sim.recompute();
    }
  }
});

canvas.addEventListener('pointerup', (e) => {
  controls.enabled = true;
  const d = drag;
  drag = null;
  if (!d) return;
  if ((d.kind === 'part' || d.kind === 'bend') && d.moved) {
    past.push(d.before);
    future = [];
    renderPanels();
  }
  if (d.kind === 'press' && sim) {
    sim.io.pressed.delete(d.id);
    sim.recompute();
  }
  if (d.kind === 'orbit' && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 4 && sel) {
    sel = null;
    buildWires();
    buildOverlay();
    renderPanels();
  }
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('dblclick', (e) => {
  if (running) return;
  setRay(e);
  const hit = pick();
  if (!hit.wire) return;
  const w = design.wires.find((x) => x.id === hit.wire)!;
  const a = anchorWorld(w.a)!;
  const b = anchorWorld(w.b)!;
  const p = snap({ x: hit.point!.x, y: hit.point!.z });
  const pts = [{ x: a.x, y: a.z }, ...w.points, { x: b.x, y: b.z }];
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i + 1 < pts.length; i++) {
    const d = segDist(p, pts[i]!, pts[i + 1]!);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  const points = [...w.points];
  points.splice(best, 0, p);
  sel = { kind: 'wire', id: w.id };
  commit({ ...design, wires: design.wires.map((x) => (x.id === w.id ? { ...x, points } : x)) });
});
function segDist(p: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const t = dx || dy ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy))) : 0;
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

// drop parts from the palette
host.addEventListener('dragover', (e) => e.preventDefault());
host.addEventListener('drop', (e) => {
  e.preventDefault();
  const type = e.dataTransfer?.getData('text/x-part') as PartType;
  if (!type || !PARTS[type] || running) return;
  setRay(e);
  const gp = groundPoint();
  addPart(type, gp ? snap(gp) : undefined);
});

function addPart(type: PartType, at?: { x: number; y: number }) {
  let pos = at;
  if (!pos) {
    ray.setFromCamera(new THREE.Vector2(0, 0), camera);
    const c = groundPoint();
    pos = c ? snap(c) : { x: 0, y: 0 };
  }
  const part: Part = { id: newId(), type, x: pos.x, y: pos.y, rot: 0, props: { ...PARTS[type].defaults } };
  sel = { kind: 'part', id: part.id };
  commit({ ...design, parts: [...design.parts, part] });
}
function deleteSel() {
  if (!sel || running) return;
  const s = sel;
  sel = null;
  if (s.kind === 'part') commit({ ...design, parts: design.parts.filter((p) => p.id !== s.id), wires: design.wires.filter((w) => w.a.part !== s.id && w.b.part !== s.id) });
  else commit({ ...design, wires: design.wires.filter((w) => w.id !== s.id) });
}
function rotateSel() {
  if (sel?.kind !== 'part' || running) return;
  const id = sel.id;
  commit({ ...design, parts: design.parts.map((p) => (p.id === id ? { ...p, rot: ((p.rot + 90) % 360) as Rotation } : p)) });
}
function duplicateSel() {
  if (sel?.kind !== 'part' || running) return;
  const src = design.parts.find((p) => p.id === sel!.id);
  if (!src || src.type === 'arduino') return;
  const copy: Part = { ...src, id: newId(), x: src.x + 3, y: src.y + 3, props: { ...src.props } };
  sel = { kind: 'part', id: copy.id };
  commit({ ...design, parts: [...design.parts, copy] });
}
function setProps(id: string, patch: Record<string, string | number>) {
  commit({ ...design, parts: design.parts.map((p) => (p.id === id ? { ...p, props: { ...p.props, ...patch } } : p)) });
}
function updateWire(id: string, patch: Partial<Wire>) {
  commit({ ...design, wires: design.wires.map((w) => (w.id === id ? { ...w, ...patch } : w)) });
}
function finishWire(to: PinRef) {
  if (!wiring) return;
  const from = wiring.from;
  if (from.part === to.part && from.pin === to.pin) {
    wiring = null;
    renderPanels();
    return;
  }
  const names = [from, to].map((r) => netlist.nets.find((n) => n.id === netlist.netOf.get(pinKey(r)))?.name ?? '');
  const color = names.some((n) => n.split('/').includes('GND')) ? '#3a3f44' : names.some((n) => /5V|3V3/.test(n)) ? '#e2533c' : '#34a853';
  const wire: Wire = { id: newId(), a: from, b: to, points: wiring.points, color, layer: 'top' };
  wiring = null;
  sel = { kind: 'wire', id: wire.id };
  commit({ ...design, wires: [...design.wires, wire] });
}

function describePin(key: string) {
  const [partId, pin] = key.split(':') as [string, string];
  const part = design.parts.find((p) => p.id === partId);
  if (!part) return '';
  const net = netlist.nets.find((n) => n.id === netlist.netOf.get(key));
  return `${refs[partId]} · ${pinLabel(part, pin)} · ${net && net.pins.length > 1 ? `net ${net.name}` : 'not connected'}`;
}

/* ───────────────────────── simulation ───────────────────────── */

let running = false;
let sim: { sketch: Sketch | null; io: IoState; ev: Evaluation | null; dirty: boolean; recompute: () => void } | null = null;
let serialBuf = '';
let serialText = '';
let simError: string | null = null;
let sound = false;
let audio: { ctx: AudioContext; osc: OscillatorNode; gain: GainNode } | null = null;
/** Sensors set by dragging them up or down while simulating, and the range of each. */
const SENSOR_RANGE: Partial<Record<PartType, { min: number; max: number; label: string; unit: string; step: number }>> = {
  ldr: { min: 0, max: 1, label: 'Light', unit: '', step: 0.01 },
  tmp36: { min: -10, max: 60, label: 'Temperature', unit: '°C', step: 1 },
  hcsr04: { min: 2, max: 200, label: 'Distance', unit: 'cm', step: 1 },
};
const SENSORS = new Set(Object.keys(SENSOR_RANGE) as PartType[]);
/** Records what the simulation does, for the lesson checks. */
const observer = new Observer();

function setTone(freq: number) {
  if (!freq || !sound) {
    if (audio) audio.gain.gain.value = 0;
    return;
  }
  if (!audio) {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    gain.gain.value = 0;
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    audio = { ctx, osc, gain };
  }
  audio.osc.frequency.value = freq;
  audio.gain.gain.value = 0.03;
}

function startSim() {
  wiring = null;
  const d = design;
  const nl = buildNets(d);
  const io: IoState = {
    pins: {},
    pressed: new Set(),
    pot: Object.fromEntries(d.parts.filter((p) => p.type === 'pot').map((p) => [p.id, Number(p.props.position ?? 0.5)])),
    input: Object.fromEntries(d.parts.filter((p) => SENSORS.has(p.type) || p.type === 'slide').map((p) => [p.id, inputOf(p, { pins: {}, pressed: new Set(), pot: {} })])),
    servo: {},
    lcd: null,
    pixels: {},
  };
  observer.reset();
  const s = {
    sketch: null as Sketch | null,
    io,
    ev: null as Evaluation | null,
    dirty: true,
    recompute: () => {
      s.ev = evaluate(d, nl, io, true);
      observer.feed(d, s.ev, io);
      s.dirty = true;
    },
  };
  sim = s;
  running = true;
  serialBuf = '';
  serialText = '';
  simError = null;
  s.recompute();
  const ard = d.parts.find((p) => p.type === 'arduino');
  if (ard) {
    const sketch = new Sketch({
      pins: io.pins,
      read: (pin) => s.ev?.voltage({ part: ard.id, pin }) ?? null,
      onChange: s.recompute,
      serial: (t) => {
        serialBuf += t;
        observer.serial(d, io, t);
        s.dirty = true;
      },
      pulseIn: (pin) => (s.ev ? echoMicros(d, nl, s.ev, io, pin) : 0),
      servo: (pin, angle) => (io.servo![pin] = angle),
      lcd: (lines, backlight) => (io.lcd = { lines, backlight }),
      pixels: (pin, colours) => (io.pixels![pin] = colours),
    });
    s.sketch = sketch;
    sketch.run(d.code).catch((err: Error) => {
      if (sim === s) {
        simError = sketch.error ?? err.message;
        renderPanels();
      }
    });
  }
  buildPins();
  buildOverlay();
  renderPanels();
}
function stopSim() {
  sim?.sketch?.stop();
  sim = null;
  running = false;
  setTone(0);
  for (const m of models.values()) m.model.update(undefined, 0);
  buildPins();
  buildOverlay();
  renderPanels();
}
function liveFor(p: Part): Live | undefined {
  if (!sim?.ev) return undefined;
  const ev = sim.ev;
  switch (p.type) {
    case 'led':
      return { brightness: ev.leds[p.id]?.brightness, burnt: ev.leds[p.id]?.burnt };
    case 'button':
      return { pressed: sim.io.pressed.has(p.id) };
    case 'pot':
      return { pot: sim.io.pot[p.id] };
    case 'buzzer':
      return { sounding: ev.buzzers[p.id]?.on };
    case 'slide':
      return { input: sim.io.pressed.has(p.id) ? 1 - inputOf(p, sim.io) : inputOf(p, sim.io) };
    case 'ldr':
    case 'tmp36':
    case 'hcsr04':
      return { input: inputOf(p, sim.io) };
    case 'pir':
    case 'tilt':
      return { pressed: sim.io.pressed.has(p.id) };
    case 'rgbled': {
      const c = ev.rgb[p.id];
      return { rgb: c ? [c.r, c.g, c.b] : [0, 0, 0] };
    }
    case 'seg7':
      return { segs: ev.segs[p.id] ?? '' };
    case 'servo':
      return { servo: ev.servos[p.id] };
    case 'motor':
      return { motor: ev.motors[p.id]?.speed ?? 0 };
    case 'lcd':
      return { lcd: ev.lcds[p.id] };
    case 'neopixel':
      return { pixels: ev.pixels[p.id] };
    case 'arduino': {
      const st = sim.io.pins.D13;
      return { powered: true, l13: st?.mode === 'OUTPUT' ? (st.level ? st.duty : 0) : 0 };
    }
  }
  return undefined;
}

/* ───────────────────────── frame loop ───────────────────────── */

const clock = new THREE.Clock();
function frame() {
  requestAnimationFrame(frame);
  if (!visible) return;
  const t = clock.getElapsedTime();
  if (camTween) {
    camTween.t = Math.min(1, camTween.t + 0.06);
    const k = 1 - Math.pow(1 - camTween.t, 3);
    camera.position.lerpVectors(camTween.from, camTween.to, k);
    controls.target.lerpVectors(camTween.tf, camTween.tt, k);
    if (camTween.t >= 1) camTween = null;
  }
  controls.update();
  head.position.copy(camera.position);
  head.target.position.copy(controls.target);
  head.target.updateMatrixWorld();
  if (sim) for (const p of design.parts) models.get(p.id)?.model.update(liveFor(p), t);
  renderer.render(scene, camera);
}

/** Serial output, tones and readouts update on a timer, so they keep going in a background tab. */
setInterval(() => {
  if (sim) {
    if (sim.dirty) {
      sim.dirty = false;
      setTone(Object.values(sim.ev?.buzzers ?? {}).find((b) => b.on)?.freq ?? 0);
      if (serialBuf) {
        serialText = (serialText + serialBuf).slice(-20000);
        serialBuf = '';
        const out = $('#serial');
        out.textContent = serialText;
        out.scrollTop = out.scrollHeight;
      }
      renderLive();
      refreshLesson();
    }
  }
}, 80);

/* ───────────────────────── panels ───────────────────────── */

const WIRE_COLORS = ['#e2533c', '#3a3f44', '#34a853', '#3f7fe0', '#e5b522', '#9b59b6', '#e8ecef'];
const RESISTOR_VALUES = [100, 150, 220, 330, 470, 1000, 2200, 4700, 10000, 47000, 100000];
let tab: 'code' | 'checks' | 'parts' = 'code';

function setStatus(text: string) {
  $('#status-left').textContent =
    text || (wiring ? 'Wiring: click a pin to finish, the mat to bend, right-click or Esc to cancel' : sel ? (sel.kind === 'part' ? `${refs[sel.id]} selected` : 'Wire selected') : `${design.parts.length} parts · ${design.wires.length} wires`);
}

const THUMB: Record<PartType, string> = {
  arduino: '<rect x="4" y="8" width="40" height="30" rx="3" fill="#0f7d86"/><rect x="16" y="9" width="24" height="3" fill="#1c1d1f"/><rect x="2" y="15" width="7" height="7" fill="#b9c0c6"/><rect x="22" y="26" width="16" height="4" fill="#1c1d1f"/>',
  led: '<line x1="20" y1="30" x2="20" y2="42" stroke="#9aa3ab" stroke-width="2"/><line x1="28" y1="30" x2="28" y2="40" stroke="#9aa3ab" stroke-width="2"/><path d="M17 30V16a7 7 0 0 1 14 0v14z" fill="#d83a32"/>',
  resistor: '<line x1="4" y1="24" x2="44" y2="24" stroke="#9aa3ab" stroke-width="2"/><rect x="13" y="19" width="22" height="10" rx="5" fill="#d8c193"/><rect x="17" y="19" width="2.5" height="10" fill="#d7322b"/><rect x="21" y="19" width="2.5" height="10" fill="#d7322b"/><rect x="25" y="19" width="2.5" height="10" fill="#7a4a1f"/>',
  button: '<rect x="10" y="12" width="28" height="24" rx="3" fill="#2a2d30"/><circle cx="24" cy="24" r="7" fill="#16181a" stroke="#4a4f54" stroke-width="2"/>',
  pot: '<rect x="10" y="10" width="28" height="26" rx="3" fill="#2a5fa8"/><circle cx="24" cy="23" r="8" fill="#e9eaec"/><line x1="24" y1="23" x2="24" y2="16" stroke="#2a2d30" stroke-width="2.5"/>',
  buzzer: '<circle cx="24" cy="24" r="14" fill="#1b1d1f"/><circle cx="24" cy="24" r="2.5" fill="#000"/><text x="13" y="17" fill="#c9ced3" font-size="9">+</text>',
  slide: '<rect x="8" y="18" width="32" height="14" rx="2" fill="#2b2f33"/><rect x="12" y="13" width="9" height="8" rx="1.5" fill="#1b1c1e" stroke="#9aa3ab"/><line x1="14" y1="32" x2="14" y2="42" stroke="#9aa3ab" stroke-width="2"/><line x1="24" y1="32" x2="24" y2="42" stroke="#9aa3ab" stroke-width="2"/><line x1="34" y1="32" x2="34" y2="42" stroke="#9aa3ab" stroke-width="2"/>',
  ldr: '<circle cx="24" cy="20" r="12" fill="#d9822b"/><path d="M16 14h4v4h4v4h4v4h4" fill="none" stroke="#5a2c0a" stroke-width="2"/><line x1="19" y1="31" x2="19" y2="43" stroke="#9aa3ab" stroke-width="2"/><line x1="29" y1="31" x2="29" y2="43" stroke="#9aa3ab" stroke-width="2"/>',
  tmp36: '<path d="M13 30V18a11 11 0 0 1 22 0v12z" fill="#1b1c1e"/><text x="14" y="26" fill="#c9ced3" font-size="7">TMP</text><line x1="17" y1="30" x2="17" y2="43" stroke="#9aa3ab" stroke-width="2"/><line x1="24" y1="30" x2="24" y2="43" stroke="#9aa3ab" stroke-width="2"/><line x1="31" y1="30" x2="31" y2="43" stroke="#9aa3ab" stroke-width="2"/>',
  hcsr04: '<rect x="3" y="12" width="42" height="20" rx="2" fill="#1f4f9a"/><circle cx="14" cy="22" r="8" fill="#c3c9cf"/><circle cx="34" cy="22" r="8" fill="#c3c9cf"/><circle cx="14" cy="22" r="5" fill="#2a2d30"/><circle cx="34" cy="22" r="5" fill="#2a2d30"/>',
  pir: '<rect x="7" y="20" width="34" height="18" rx="2" fill="#2f8a4a"/><path d="M11 22a13 13 0 0 1 26 0z" fill="#f2f2f2" stroke="#c9ced3"/>',
  tilt: '<rect x="14" y="12" width="20" height="16" rx="8" fill="#c3c9cf"/><line x1="19" y1="28" x2="19" y2="42" stroke="#9aa3ab" stroke-width="2"/><line x1="29" y1="28" x2="29" y2="42" stroke="#9aa3ab" stroke-width="2"/>',
  rgbled: '<path d="M15 30V16a9 9 0 0 1 18 0v14z" fill="url(#rgbg)"/><defs><linearGradient id="rgbg"><stop offset="0" stop-color="#ff5a4a"/><stop offset=".5" stop-color="#5dff86"/><stop offset="1" stop-color="#67a4ff"/></linearGradient></defs><line x1="17" y1="30" x2="17" y2="42" stroke="#9aa3ab" stroke-width="2"/><line x1="22" y1="30" x2="22" y2="44" stroke="#9aa3ab" stroke-width="2"/><line x1="27" y1="30" x2="27" y2="42" stroke="#9aa3ab" stroke-width="2"/><line x1="32" y1="30" x2="32" y2="42" stroke="#9aa3ab" stroke-width="2"/>',
  servo: '<rect x="8" y="16" width="30" height="18" rx="2" fill="#2f6fd8"/><circle cx="16" cy="25" r="4" fill="#f2f2f2"/><rect x="14" y="23" width="22" height="4" rx="2" fill="#f2f2f2"/><path d="M38 30h6" stroke="#ef8a1c" stroke-width="2"/>',
  motor: '<rect x="8" y="16" width="26" height="18" rx="9" fill="#c3c9cf"/><rect x="34" y="23" width="8" height="4" fill="#9aa3ab"/><rect x="40" y="14" width="3" height="22" rx="1.5" fill="#ef8a1c"/>',
  seg7: '<rect x="10" y="6" width="28" height="36" rx="2" fill="#1b1c1e"/><path d="M18 11h12M31 13v9M31 26v9M18 37h12M16 26v9M16 13v9M18 24h12" stroke="#ff5a4a" stroke-width="3" stroke-linecap="round"/>',
  lcd: '<rect x="2" y="10" width="44" height="26" rx="2" fill="#2f8a4a"/><rect x="5" y="14" width="38" height="17" fill="#1b1c1e"/><rect x="7" y="16" width="34" height="13" fill="#7fd2ff"/><text x="9" y="26" fill="#0d2a52" font-size="8" font-family="monospace">Hi!</text>',
  neopixel: '<rect x="2" y="18" width="44" height="12" rx="2" fill="#1b1c1e"/><rect x="5" y="20" width="7" height="8" fill="#ff5a4a"/><rect x="15" y="20" width="7" height="8" fill="#ffe25a"/><rect x="25" y="20" width="7" height="8" fill="#5dff86"/><rect x="35" y="20" width="7" height="8" fill="#67a4ff"/>',
  capacitor: '<rect x="15" y="8" width="18" height="26" rx="4" fill="#1f3a6b"/><rect x="27" y="8" width="4" height="26" fill="#d8dde2"/><line x1="19" y1="34" x2="19" y2="44" stroke="#9aa3ab" stroke-width="2"/><line x1="29" y1="34" x2="29" y2="42" stroke="#9aa3ab" stroke-width="2"/>',
  diode: '<line x1="4" y1="24" x2="44" y2="24" stroke="#9aa3ab" stroke-width="2"/><rect x="14" y="19" width="20" height="10" rx="3" fill="#1b1c1e"/><rect x="28" y="19" width="3" height="10" fill="#d8dde2"/>',
  npn: '<path d="M13 30V18a11 11 0 0 1 22 0v12z" fill="#1b1c1e"/><text x="18" y="26" fill="#c9ced3" font-size="8">Q</text><line x1="17" y1="30" x2="17" y2="43" stroke="#9aa3ab" stroke-width="2"/><line x1="24" y1="30" x2="24" y2="43" stroke="#9aa3ab" stroke-width="2"/><line x1="31" y1="30" x2="31" y2="43" stroke="#9aa3ab" stroke-width="2"/>',
  battery: '<rect x="6" y="8" width="36" height="32" rx="2" fill="#1b1c1e"/><rect x="9" y="11" width="6" height="26" rx="3" fill="#3f7fe0"/><rect x="17" y="11" width="6" height="26" rx="3" fill="#2b2f33"/><rect x="25" y="11" width="6" height="26" rx="3" fill="#3f7fe0"/><rect x="33" y="11" width="6" height="26" rx="3" fill="#2b2f33"/>',
  rail: '<rect x="2" y="14" width="44" height="20" rx="2" fill="#f2f0ea"/><line x1="4" y1="17" x2="44" y2="17" stroke="#d83a32" stroke-width="1.5"/><line x1="4" y1="31" x2="44" y2="31" stroke="#2f6fd8" stroke-width="1.5"/><g fill="#3a3d40"><rect x="7" y="20" width="3" height="3"/><rect x="15" y="20" width="3" height="3"/><rect x="23" y="20" width="3" height="3"/><rect x="31" y="20" width="3" height="3"/><rect x="39" y="20" width="3" height="3"/><rect x="7" y="25" width="3" height="3"/><rect x="15" y="25" width="3" height="3"/><rect x="23" y="25" width="3" height="3"/><rect x="31" y="25" width="3" height="3"/><rect x="39" y="25" width="3" height="3"/></g>',
  via: '<rect x="6" y="6" width="36" height="36" rx="4" fill="#1d6b40"/><circle cx="24" cy="24" r="9" fill="#d9a441"/><circle cx="24" cy="24" r="4" fill="#0b0f0d"/>',
};

function renderPalette() {
  $('#palette').innerHTML = PART_GROUPS.map(
    (g) =>
      `<p class="pal-head">${esc(g.title)}</p>` +
      g.types.map((t) => `<button class="pal" draggable="true" data-add="${t}" title="${esc(PARTS[t].blurb)}"><svg viewBox="0 0 48 48" aria-hidden="true">${THUMB[t]}</svg><span>${PARTS[t].name}</span></button>`).join(''),
  ).join('');
}

function renderProps() {
  const el = $('#props');
  const part = sel?.kind === 'part' ? design.parts.find((p) => p.id === sel!.id) : undefined;
  const wire = sel?.kind === 'wire' ? design.wires.find((w) => w.id === sel!.id) : undefined;
  const dis = running ? 'disabled' : '';
  if (part) {
    const def = PARTS[part.type];
    let fields = '';
    if (part.type === 'led')
      fields += `<label class="field">Colour<select data-prop="color" ${dis}>${Object.keys(LED_COLORS)
        .map((c) => `<option value="${c}" ${c === part.props.color ? 'selected' : ''}>${c} (≈${LED_COLORS[c]!.vf} V)</option>`)
        .join('')}</select></label>`;
    if (part.type === 'resistor')
      fields += `<label class="field">Resistance<select data-prop="ohms" ${dis}>${[...new Set([...RESISTOR_VALUES, Number(part.props.ohms)])]
        .sort((a, b) => a - b)
        .map((v) => `<option value="${v}" ${v === Number(part.props.ohms) ? 'selected' : ''}>${formatOhms(v)}</option>`)
        .join('')}</select></label>`;
    if (part.type === 'pot') {
      fields += `<label class="field">Resistance<select data-prop="ohms" ${dis}>${[1000, 10000, 100000]
        .map((v) => `<option value="${v}" ${v === Number(part.props.ohms) ? 'selected' : ''}>${formatOhms(v)}</option>`)
        .join('')}</select></label>`;
      const pos = running ? sim?.io.pot[part.id] ?? 0.5 : Number(part.props.position ?? 0.5);
      fields += `<label class="field">Knob<input id="knob" type="range" min="0" max="1" step="0.01" value="${pos}"></label>`;
    }
    const range = SENSOR_RANGE[part.type];
    if (range) {
      const v = running && sim ? inputOf(part, sim.io) : inputOf(part, { pins: {}, pressed: new Set(), pot: {} });
      fields += `<label class="field">${range.label}${range.unit ? ` (${range.unit})` : ' (dark → bright)'}<input id="sensor" type="range" min="${range.min}" max="${range.max}" step="${range.step}" value="${v}"></label>`;
    }
    if (part.type === 'seg7')
      fields += `<label class="field">Colour<select data-prop="color" ${dis}>${['red', 'green', 'blue', 'yellow', 'white'].map((c) => `<option value="${c}" ${c === part.props.color ? 'selected' : ''}>${c}</option>`).join('')}</select></label>`;
    if (part.type === 'capacitor')
      fields += `<label class="field">Capacitance<select data-prop="uf" ${dis}>${[1, 10, 47, 100, 470, 1000].map((v) => `<option value="${v}" ${v === Number(part.props.uf) ? 'selected' : ''}>${v} µF</option>`).join('')}</select></label>`;
    if (part.type === 'battery')
      fields += `<label class="field">Voltage<select data-prop="volts" ${dis}>${[[3, '2 × AA, 3 V'], [4.5, '3 × AA, 4.5 V'], [6, '4 × AA, 6 V'], [9, '9 V battery']].map(([v, l]) => `<option value="${v}" ${v === Number(part.props.volts) ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`;
    if (part.type === 'slide' && !running)
      fields += `<label class="field">Switch<select data-prop="on" ${dis}><option value="0" ${Number(part.props.on) ? '' : 'selected'}>middle ↔ left</option><option value="1" ${Number(part.props.on) ? 'selected' : ''}>middle ↔ right</option></select></label>`;
    const pins = def.pins
      .filter((p) => part.type !== 'arduino' || (netlist.nets.find((n) => n.id === netlist.netOf.get(`${part.id}:${p.id}`))?.pins.length ?? 0) > 1)
      .map((p) => {
        const net = netlist.nets.find((n) => n.id === netlist.netOf.get(`${part.id}:${p.id}`));
        return `<div class="pinrow"><span>${esc(p.label)}</span><span class="mono" data-volt="${part.id}:${p.id}">${net && net.pins.length > 1 ? esc(net.name) : '—'}</span></div>`;
      })
      .join('');
    el.innerHTML = `
      <div class="prophead"><b>${refs[part.id]}</b> ${def.name}</div>
      <p class="hint">${esc(def.blurb)}</p>
      ${fields}
      <p class="measure" id="measure"></p>
      ${pins ? `<div class="pins">${pins}</div>` : '<p class="hint">No pins wired yet.</p>'}
      ${running ? '' : `<div class="actions"><button class="btn" data-act="rotate">Rotate</button>${part.type !== 'arduino' ? '<button class="btn" data-act="duplicate">Duplicate</button>' : ''}<button class="btn danger" data-act="delete">Delete</button></div>`}`;
  } else if (wire) {
    const pa = design.parts.find((p) => p.id === wire.a.part)!;
    const pb = design.parts.find((p) => p.id === wire.b.part)!;
    el.innerHTML = `
      <div class="prophead"><b>Wire</b> ${refs[pa.id]}.${esc(pinLabel(pa, wire.a.pin))} → ${refs[pb.id]}.${esc(pinLabel(pb, wire.b.pin))}</div>
      <div class="field">Colour<div class="swatches">${WIRE_COLORS.map((c) => `<button class="swatch" style="background:${c}" data-color="${c}" aria-pressed="${wire.color === c}" aria-label="${c}" ${dis}></button>`).join('')}</div></div>
      <div class="field">PCB layer<div class="seg"><button data-layer="top" aria-pressed="${wire.layer === 'top'}" ${dis}>Top</button><button data-layer="bottom" aria-pressed="${wire.layer === 'bottom'}" ${dis}>Bottom</button></div></div>
      <p class="hint">Double-click the wire to add a bend. Drag the round handles to move bends.</p>
      ${running ? '' : `<div class="actions"><button class="btn" data-act="straighten" ${wire.points.length ? '' : 'disabled'}>Straighten</button><button class="btn danger" data-act="delete">Delete</button></div>`}`;
  } else {
    el.innerHTML = `<ul class="tips">
      <li>Click a pin, then another pin, to wire them. Click the mat on the way to add bends.</li>
      <li>Drag parts to move them. <kbd>R</kbd> rotates, <kbd>Del</kbd> deletes, <kbd>Ctrl</kbd>+<kbd>D</kbd> duplicates, <kbd>Ctrl</kbd>+<kbd>Z</kbd> undoes.</li>
      <li>Drag empty space to orbit, right-drag to pan, scroll to zoom. <kbd>F</kbd> fits, <kbd>T</kbd> looks from the top.</li>
      <li>PCB view turns the same design into a shield board with copper traces.</li></ul>`;
  }
  renderLive();
}

function renderLive() {
  document.querySelectorAll<HTMLElement>('[data-volt]').forEach((n) => {
    const [part, pin] = n.dataset.volt!.split(':') as [string, string];
    const key = `${part}:${pin}`;
    const net = netlist.nets.find((x) => x.id === netlist.netOf.get(key));
    const v = sim?.ev?.voltage({ part, pin });
    n.textContent = `${net && net.pins.length > 1 ? net.name : '—'}${running ? ` · ${v == null ? 'float' : `${v.toFixed(2)} V`}` : ''}`;
  });
  const m = document.getElementById('measure');
  if (m) {
    const id = sel?.kind === 'part' ? sel.id : '';
    const ev = sim?.ev;
    const part = design.parts.find((p) => p.id === id);
    const led = ev?.leds[id];
    const motor = ev?.motors[id];
    const range = part && SENSOR_RANGE[part.type];
    m.textContent = !running || !ev || !part
      ? ''
      : led
        ? `Current ${led.mA.toFixed(1)} mA${led.burnt ? ', too much: it burned out' : ''}`
        : motor
          ? `Motor current ${motor.mA.toFixed(0)} mA · speed ${Math.round(Math.abs(motor.speed) * 100)}%`
          : part.type === 'servo'
            ? ev.servos[id] == null ? (ev.powered[id] ? 'Waiting for myServo.write()' : 'No power: brown to GND, red to 5V') : `Angle ${ev.servos[id]}°`
            : part.type === 'npn'
              ? ev.transistors[id] ? 'Switched on: current flows from C to E' : 'Off: no base current'
              : range && sim
                ? `${range.label} ${part.type === 'ldr' ? `${Math.round(inputOf(part, sim.io) * 100)}%` : `${Math.round(inputOf(part, sim.io))} ${range.unit}`}${ev.powered[id] === false ? ' · no power' : ''}`
                : ev.powered[id] === false
                  ? 'No power: check its 5V and GND wires'
                  : '';
  }
  const knob = document.getElementById('knob') as HTMLInputElement | null;
  if (knob && running && sel && document.activeElement !== knob) knob.value = String(sim?.io.pot[sel.id] ?? knob.value);
  const sensor = document.getElementById('sensor') as HTMLInputElement | null;
  const sensorPart = sel?.kind === 'part' ? design.parts.find((p) => p.id === sel!.id) : undefined;
  if (sensor && running && sim && sensorPart && document.activeElement !== sensor) sensor.value = String(inputOf(sensorPart, sim.io));
  const short = $('#short');
  const s = sim?.ev?.shorts[0];
  short.hidden = !s;
  if (s) short.textContent = `Short circuit: ${s}`;
}

function renderRight() {
  refreshLesson();
  const errors = issues.filter((i) => i.level === 'error').length;
  const warnings = issues.filter((i) => i.level === 'warning').length;
  $('#checks-count').className = `count ${errors ? 'bad' : warnings ? 'warn' : 'ok'}`;
  $('#checks-count').textContent = errors ? String(errors) : warnings ? String(warnings) : '✓';
  document.querySelectorAll<HTMLElement>('[data-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
  $('#pane-code').hidden = tab !== 'code';
  $('#pane-checks').hidden = tab !== 'checks';
  $('#pane-parts').hidden = tab !== 'parts';
  $('#sim-error').hidden = !simError;
  $('#sim-error').textContent = simError ?? '';
  if (tab === 'checks') {
    const real = issues.filter((i) => i.level !== 'info');
    $('#checks').innerHTML =
      (real.length ? '' : '<p class="allgood">No problems found.</p>') +
      `<ul class="issues">${issues
        .map((i, n) => `<li data-level="${i.level}"><button data-issue="${n}" ${i.target ? '' : 'disabled'}><span class="lvl">${i.level}</span>${esc(i.text)}</button></li>`)
        .join('')}</ul>`;
  }
  if (tab === 'parts') {
    $('#bom').innerHTML = bom(design)
      .map((r) => `<tr><td>${r.refs.length}</td><td>${esc(r.item)}</td><td>${esc(r.value)}</td><td class="mono">${r.refs.join(' ')}</td></tr>`)
      .join('');
    $('#netlist').textContent = netlistText(design, netlist).split('\n').slice(2).join('\n') || 'No connections yet.';
  }
}

function renderTop() {
  ($('#undo') as HTMLButtonElement).disabled = running || !past.length;
  ($('#redo') as HTMLButtonElement).disabled = running || !future.length;
  ($('#rotate') as HTMLButtonElement).disabled = running || sel?.kind !== 'part';
  ($('#delete') as HTMLButtonElement).disabled = running || !sel;
  const run = $('#run');
  run.textContent = running ? 'Stop simulation' : 'Start simulation';
  run.classList.toggle('stop', running);
  run.setAttribute('aria-pressed', String(running));
  $('#sound').setAttribute('aria-pressed', String(sound));
  $('#sound').textContent = sound ? 'Sound on' : 'Sound off';
  document.querySelectorAll<HTMLElement>('[data-view]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === view)));
  document.querySelectorAll<HTMLButtonElement>('[data-add]').forEach((b) => (b.disabled = running));
  $('#banner').hidden = !running && !wiring;
  $('#banner').textContent = running
    ? `Simulating${design.parts.some((p) => p.type === 'button') ? ' · hold a button to press it' : ''}${design.parts.some((p) => p.type === 'pot') ? ' · drag a knob up or down' : ''}${design.parts.some((p) => SENSORS.has(p.type)) ? ' · drag a sensor up or down' : ''}${design.parts.some((p) => p.type === 'slide' || p.type === 'tilt' || p.type === 'pir') ? ' · click a switch or sensor to flip it' : ''} · stop to edit`
    : wiring
      ? `Wiring from ${refs[wiring.from.part]}.${pinLabel(design.parts.find((p) => p.id === wiring!.from.part)!, wiring.from.pin)}: click a pin to finish`
      : '';
}

function renderPanels() {
  renderTop();
  renderProps();
  renderRight();
  setStatus('');
}

/* ── code editor ── */
const code = $('#code') as HTMLTextAreaElement;
function renderGutter() {
  const n = code.value.split('\n').length;
  $('#gutter').textContent = Array.from({ length: n }, (_, i) => i + 1).join('\n');
}
code.addEventListener('input', () => {
  design = { ...design, code: code.value, updated: Date.now() };
  issues = checkDesign(design, netlist, { pcb: view === 'pcb' });
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => saveDesign(design), 400);
  renderGutter();
  renderRight();
});
code.addEventListener('scroll', () => ($('#gutter').scrollTop = code.scrollTop));
code.addEventListener('keydown', (e) => {
  if (e.key !== 'Tab') return;
  e.preventDefault();
  const a = code.selectionStart;
  code.setRangeText('  ', a, code.selectionEnd, 'end');
  code.dispatchEvent(new Event('input'));
});

/* ── events ── */
document.addEventListener('click', (e) => {
  if (!visible) return;
  const t = (e.target as HTMLElement).closest<HTMLElement>('button, [data-issue]');
  if (!t) return;
  const d = t.dataset;
  if (d.add) addPart(d.add as PartType);
  else if (d.act === 'rotate') rotateSel();
  else if (d.act === 'duplicate') duplicateSel();
  else if (d.act === 'delete') deleteSel();
  else if (d.act === 'straighten' && sel) updateWire(sel.id, { points: [] });
  else if (d.color && sel) updateWire(sel.id, { color: d.color });
  else if (d.layer && sel) updateWire(sel.id, { layer: d.layer as 'top' | 'bottom' });
  else if (d.tab) {
    tab = d.tab as typeof tab;
    renderRight();
  } else if (d.view) {
    view = d.view as View;
    wiring = null;
    issues = checkDesign(design, netlist, { pcb: view === 'pcb' });
    rebuildAll();
    renderPanels();
  } else if (d.issue) {
    const i = issues[Number(d.issue)];
    if (i?.target) {
      sel = i.target;
      sync3d();
      renderPanels();
    }
  }
});
document.addEventListener('change', (e) => {
  if (!visible) return;
  const t = e.target as HTMLSelectElement;
  if (t.dataset.prop && sel) setProps(sel.id, { [t.dataset.prop]: t.dataset.prop === 'color' ? t.value : Number(t.value) });
});
document.addEventListener('input', (e) => {
  if (!visible) return;
  const t = e.target as HTMLInputElement;
  if (t.id === 'sensor' && sel) {
    const v = Number(t.value);
    const id = sel.id;
    if (sim) {
      sim.io.input![id] = v;
      sim.recompute();
    } else {
      const part = design.parts.find((p) => p.id === id);
      const key = part?.type === 'ldr' ? 'light' : part?.type === 'tmp36' ? 'temp' : 'cm';
      design = { ...design, parts: design.parts.map((p) => (p.id === id ? { ...p, props: { ...p.props, [key]: v } } : p)) };
      if (part) models.get(id)?.model.update({ input: v }, 0);
      clearTimeout(saveTimer);
      saveTimer = window.setTimeout(() => saveDesign(design), 300);
    }
    return;
  }
  if (t.id !== 'knob' || !sel) return;
  const v = Number(t.value);
  if (sim) {
    sim.io.pot[sel.id] = v;
    sim.recompute();
  } else {
    const id = sel.id;
    design = { ...design, parts: design.parts.map((p) => (p.id === id ? { ...p, props: { ...p.props, position: v } } : p)) };
    models.get(id)?.model.update({ pot: v }, 0);
    clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => saveDesign(design), 300);
  }
});
document.addEventListener('dragstart', (e) => {
  const t = (e.target as HTMLElement).closest<HTMLElement>('[data-add]');
  if (t) e.dataTransfer?.setData('text/x-part', t.dataset.add!);
});
$('#undo').onclick = undo;
$('#redo').onclick = redo;
$('#rotate').onclick = rotateSel;
$('#delete').onclick = deleteSel;
$('#fit').onclick = () => fit();
$('#top').onclick = () => fit(true);
$('#sound').onclick = () => {
  sound = !sound;
  if (!sound) setTone(0);
  renderTop();
};
$('#run').onclick = () => (running ? stopSim() : startSim());
($('#name') as HTMLInputElement).addEventListener('input', (e) => {
  design = { ...design, name: (e.target as HTMLInputElement).value, updated: Date.now() };
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => saveDesign(design), 400);
});
$('#serial-clear').onclick = () => {
  serialText = '';
  $('#serial').textContent = '';
};

window.addEventListener('keydown', (e) => {
  if (!visible) return;
  const t = e.target as HTMLElement;
  if (['TEXTAREA', 'INPUT', 'SELECT'].includes(t.tagName)) return;
  const mod = e.ctrlKey || e.metaKey;
  const k = e.key.toLowerCase();
  if (mod && k === 'z') {
    e.preventDefault();
    if (!running) (e.shiftKey ? redo : undo)();
  } else if (mod && k === 'y') {
    e.preventDefault();
    if (!running) redo();
  } else if (mod && k === 'd') {
    e.preventDefault();
    duplicateSel();
  } else if (e.key === 'Delete' || e.key === 'Backspace') deleteSel();
  else if (k === 'r' && !mod) rotateSel();
  else if (k === 'f' && !mod) fit();
  else if (k === 't' && !mod) fit(true);
  else if (e.key === 'Escape') {
    if (wiring) wiring = null;
    else sel = null;
    sync3d();
    renderPanels();
  }
});

/* ── designs dialog ── */
const dlg = $('#designs') as HTMLDialogElement;
let pendingDelete: string | null = null;
function renderDesigns() {
  const list = listDesigns();
  $('#starters').innerHTML = EXAMPLES.map(
    (ex) => `<li><button data-starter="${ex.slug}"><span class="tag">${esc(ex.level)}</span><b>${esc(ex.title)}</b><span>${esc(ex.summary)}</span></button></li>`,
  ).join('');
  $('#saved').innerHTML = list.length
    ? list
        .map(
          (m) => `<li class="saved-row${m.id === design.id ? ' current' : ''}">
        <button data-open="${m.id}"><b>${esc(m.name)}</b><span>${new Date(m.updated).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}${m.id === design.id ? ' · open now' : ''}</span></button>
        ${pendingDelete === m.id ? `<button class="btn danger" data-del-confirm="${m.id}">Delete for good</button><button class="btn" data-del-cancel>Keep</button>` : `<button class="btn" data-del="${m.id}" aria-label="Delete ${esc(m.name)}">Delete</button>`}
      </li>`,
        )
        .join('')
    : '<li class="hint">Nothing saved yet.</li>';
}
$('#open-designs').onclick = () => {
  pendingDelete = null;
  renderDesigns();
  dlg.showModal();
};
dlg.addEventListener('click', (e) => {
  if (e.target === dlg) return dlg.close();
  const t = (e.target as HTMLElement).closest<HTMLElement>('button');
  if (!t) return;
  const d = t.dataset;
  if (d.starter) {
    const ex = EXAMPLES.find((x) => x.slug === d.starter)!;
    openDesign(fresh(ex.design));
    dlg.close();
  } else if (d.open) {
    const des = store.get<Design | null>(keyOf(d.open), null);
    if (des) openDesign(des);
    dlg.close();
  } else if (d.del) {
    pendingDelete = d.del;
    renderDesigns();
  } else if (d.delConfirm) {
    store.del(keyOf(d.delConfirm));
    store.set(KEY_INDEX, listDesigns().filter((m) => m.id !== d.delConfirm));
    if (d.delConfirm === design.id) openDesign(fresh(blankDesign()));
    pendingDelete = null;
    renderDesigns();
  } else if ('delCancel' in d) {
    pendingDelete = null;
    renderDesigns();
  } else if (t.id === 'new-blank') {
    openDesign(fresh(blankDesign()));
    dlg.close();
  } else if (t.id === 'close-designs') dlg.close();
  else if (t.id === 'import') {
    const msg = $('#import-msg');
    try {
      const data = JSON.parse(($('#import-text') as HTMLTextAreaElement).value) as Partial<Design>;
      if (!Array.isArray(data.parts) || !Array.isArray(data.wires)) throw new Error('That text is not a BOARDEMY design: it needs "parts" and "wires".');
      openDesign(fresh({ name: String(data.name ?? 'Imported design'), parts: data.parts, wires: data.wires, code: String(data.code ?? '') }));
      dlg.close();
    } catch (err) {
      msg.textContent = err instanceof SyntaxError ? 'That is not valid JSON. Paste the whole text from Copy design.' : (err as Error).message;
    }
  }
});

async function copy(text: string, btn: HTMLElement) {
  const label = btn.textContent;
  try {
    await navigator.clipboard.writeText(text);
    btn.textContent = 'Copied';
  } catch {
    const ta = $('#copy-fallback') as HTMLTextAreaElement;
    ta.hidden = false;
    ta.value = text;
    ta.select();
    btn.textContent = 'Select and copy below';
  }
  setTimeout(() => (btn.textContent = label), 1600);
}
$('#copy-design').onclick = (e) => copy(JSON.stringify(design, null, 2), e.currentTarget as HTMLElement);
$('#copy-bom').onclick = (e) => copy(['Qty,Item,Value,References', ...bom(design).map((r) => `${r.refs.length},${r.item},${r.value},"${r.refs.join(' ')}"`)].join('\n'), e.currentTarget as HTMLElement);
$('#copy-netlist').onclick = (e) => copy(netlistText(design, netlist), e.currentTarget as HTMLElement);

/* ───────────────────────── start ───────────────────────── */

($('#name') as HTMLInputElement).value = design.name;
code.value = design.code;
renderGutter();
renderPalette();
resize();
applyTheme();
renderPanels();
// fonts used on canvas textures may arrive after the first build
document.fonts?.ready.then(() => rebuildAll());
requestAnimationFrame(() => {
  resize();
  fit();
  if (camTween) {
    camera.position.copy(camTween.to);
    controls.target.copy(camTween.tt);
    camTween = null;
  }
});
frame();

/* ───────────────────────── hooks for the app shell (Home / 3D Designs / Circuits) ───────────────────────── */

export function onShow() {
  visible = true;
  resize();
  sync3d();
  renderPanels();
  fit();
}
export function onHide() {
  visible = false;
  stopSim();
  sel = null;
  wiring = null;
}
export function openStarter(slug: string) {
  const ex = EXAMPLES.find((x) => x.slug === slug);
  lesson = null;
  if (ex) openDesign(fresh(ex.design));
}
export function openCircuitById(id: string) {
  const d = store.get<Design | null>(keyOf(id), null);
  lesson = null;
  if (d) openDesign(d);
}
export function newCircuit() {
  lesson = null;
  openDesign(fresh(blankDesign()));
}
/** Open a circuit lesson: a fresh copy of its starter design, with the lesson card showing. */
export function startCircuitLesson(id: string) {
  const l = CIRCUIT_LESSONS.find((x) => x.id === id);
  if (!l) return;
  lesson = l;
  lessonUi = { why: false, hint: -1, answer: false, celebrated: false, min: false };
  view = 'circuit';
  openDesign(fresh(l.starter));
  observer.reset();
  lessonKey = '';
  refreshLesson();
}
/** Called when a lesson is finished (the app shell marks it done on Home). */
export function onLessonDone(fn: (id: string, boardMM?: { w: number; h: number }) => void) {
  lessonDoneHandler = fn;
}

/* ───────────────────────── lesson card ───────────────────────── */


function refreshLesson() {
  const el = document.getElementById('c-lesson');
  if (!el) return;
  if (!lesson) {
    el.hidden = true;
    lessonKey = '';
    return;
  }
  const l = lesson;
  const st = evaluateLesson(l, { design, netlist, issues, obs: observer, view });
  const key = JSON.stringify([l.id, st.doneFlags, lessonUi, running]);
  if (key === lessonKey) return;
  lessonKey = key;
  el.hidden = false;
  el.classList.toggle('min', lessonUi.min);
  if (st.finished && !lessonUi.celebrated) {
    lessonUi.celebrated = true;
    const b = boardOutline(design);
    lessonDoneHandler?.(l.id, l.id === 'c-pcb' && b ? { w: b.w * GRID_MM, h: b.h * GRID_MM } : undefined);
  }
  const done = st.doneFlags.filter(Boolean).length;
  const steps = l.steps
    .map((s, i) => {
      const cls = st.doneFlags[i] ? 'done' : i === st.stepIndex ? 'current' : '';
      const hint = i === st.stepIndex && lessonUi.hint === i ? `<div class="hintbox">${esc(s.hint)}</div>` : '';
      const ask = i === st.stepIndex && lessonUi.hint !== i ? `<button class="link" type="button" data-lhint="${i}">Show me a hint</button>` : '';
      const runNote = s.run && i === st.stepIndex && !running ? '<span class="hint">Press Start simulation to try it.</span>' : '';
      return `<li class="${cls}"><span class="tick"></span>${esc(s.text)}${ask}${hint}${runNote}</li>`;
    })
    .join('');
  const why = `<details class="why" ${lessonUi.why ? 'open' : ''}><summary>Why it works</summary><ul>${l.why.map((w) => `<li>${esc(w)}</li>`).join('')}</ul></details>`;
  const finished = st.finished ? `<div class="hintbox celebrate"><b>Lesson complete!</b> ${l.id === 'c-pcb' ? 'Next: print a box for your board in the 3D workspace (last lesson on Home).' : 'Head back Home for the next one.'}</div>` : '';
  const answer = st.finished
    ? ''
    : lessonUi.answer
      ? `<div class="actions"><span class="hint">Replace your circuit and code with the answer?</span><button class="btn small" type="button" data-lanswer="yes">Yes, show it</button><button class="btn small" type="button" data-lanswer="no">Keep mine</button></div>`
      : `<div class="actions"><button class="link" type="button" data-lanswer="ask">Stuck? Show me the answer</button></div>`;
  el.innerHTML = `
    <div class="lesson-head"><div><span class="tag">${esc(l.level)} · lesson ${CIRCUIT_LESSONS.indexOf(l) + 1}</span><h2>${esc(l.title)}</h2></div><div class="head-btns"><button class="x" type="button" data-lmin aria-label="${lessonUi.min ? 'Show the whole lesson' : 'Make the lesson card smaller'}">${lessonUi.min ? '+' : '−'}</button><button class="x" type="button" data-lclose aria-label="Close lesson">×</button></div></div>
    <div class="bar"><i style="width:${(done / l.steps.length) * 100}%"></i></div>
    <ol class="steps">${steps}</ol>${finished}${why}${answer}`;
}

document.addEventListener('click', (e) => {
  if (!visible || !lesson) return;
  const t = (e.target as HTMLElement).closest<HTMLElement>('[data-lhint], [data-lanswer], [data-lclose], [data-lmin], #c-lesson summary');
  if (!t) return;
  if (t.tagName === 'SUMMARY') {
    lessonUi.why = !(t.parentElement as HTMLDetailsElement).open;
    return;
  }
  const d = t.dataset;
  if (d.lhint) lessonUi.hint = Number(d.lhint);
  else if ('lclose' in d) lesson = null;
  else if ('lmin' in d) lessonUi.min = !lessonUi.min;
  else if (d.lanswer === 'ask') lessonUi.answer = true;
  else if (d.lanswer === 'no') lessonUi.answer = false;
  else if (d.lanswer === 'yes' && !running) {
    const sol = lesson.solution;
    lessonUi.answer = false;
    commit({ ...design, parts: structuredClone(sol.parts), wires: structuredClone(sol.wires), code: sol.code });
    ($('#code') as HTMLTextAreaElement).value = sol.code;
    renderGutter();
    rebuildAll();
    fit();
  }
  lessonKey = '';
  refreshLesson();
});
export function listCircuits(): Meta[] {
  return listDesigns();
}
export type { Meta as CircuitMeta };

