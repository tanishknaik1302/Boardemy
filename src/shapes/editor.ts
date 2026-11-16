/**
 * The 3D Designs editor: scene, camera, selection, moving / resizing with handles, keyboard,
 * undo, group / ungroup, align, mirror, thumbnails and autosave. It knows nothing about panels;
 * panels.ts listens to its events and calls its actions.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { outline } from '../lab3d/models';
import { shapeEngineSettled, shapeEngineState } from './engine';
import { bounds, defaultSize, geoSig, makeGroup, newId, ungroup, unionBounds, unitGeometry, worldMatrix } from './geometry';
import { HandleDrag, Handles, type HandleInfo } from './handles';
import { History, KEY_SNAP, clipboard, kv, saveDoc } from './store';
import { DEFAULT_COLOR, HOLE_COLOR, type Shape, type ShapeDoc, type ShapeKind } from './types';

export type Axis = 'x' | 'y' | 'z';
export type EditorEvent = 'change' | 'selection' | 'toast' | 'history';
type Listener = (info?: unknown) => void;

export interface Editor {
  readonly doc: ShapeDoc;
  readonly selection: Set<string>;
  readonly history: History;
  open(doc: ShapeDoc): void;
  add(kind: ShapeKind, at?: { x: number; z: number; y?: number }, opts?: { hole?: boolean }): Shape;
  commit(next: ShapeDoc, record?: boolean): void;
  update(id: string, patch: Partial<Shape>, record?: boolean): void;
  rename(name: string): void;
  select(ids: string[]): void;
  selected(): Shape[];
  actions: {
    copy(): void; paste(): void; duplicate(): void; remove(): void; undo(): void; redo(): void;
    group(): void; ungroup(): void; align(axis: Axis, mode: 'min' | 'mid' | 'max'): void; mirror(axis: Axis): void;
    drop(): void; toggleHole(): void; selectAll(): void;
  };
  views: { home(): void; fit(): void; zoom(f: number): void; top(): void; front(): void; side(): void };
  snap: number;
  setSnap(mm: number): void;
  captureThumb(): string;
  /** World point under the screen position (on a shape top or the workplane), or null when outside the stage. */
  pointAt(clientX: number, clientY: number): { x: number; y: number; z: number } | null;
  flush(): void;
  on(evt: EditorEvent, fn: Listener): void;
  show(): void;
  hide(): void;
}

const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const r2 = (n: number) => Math.round(n * 100) / 100;
const SEL_EDGE = '#2e7de0';
const HOME_POS = new THREE.Vector3(70, 85, 110);

interface Entry {
  obj: THREE.Group;
  sig: string;
  lines: THREE.LineSegments[];
}

type Gesture =
  | { type: 'handle'; drag: HandleDrag; id: string; before: ShapeDoc }
  | { type: 'candidate'; id: string; x: number; y: number; wasNew: boolean; shift: boolean; point: THREE.Vector3 }
  | { type: 'move'; before: ShapeDoc; plane: THREE.Plane; point: THREE.Vector3; starts: Map<string, THREE.Vector3>; primary: string }
  | { type: 'marquee'; x: number; y: number; base: string[] }
  | { type: 'tap'; x: number; y: number };

export function createEditor(host: HTMLElement): Editor {
  /* ───────── state ───────── */
  let doc: ShapeDoc = { id: 'x', name: 'Untitled', shapes: [], created: Date.now(), updated: Date.now() };
  const selection = new Set<string>();
  const history = new History();
  let active = false;
  let snap = kv.get<number>(KEY_SNAP, 1);
  const listeners = new Map<EditorEvent, Listener[]>();
  const emit = (e: EditorEvent, info?: unknown) => listeners.get(e)?.forEach((fn) => fn(info));
  const toast = (msg: string) => emit('toast', msg);

  /* ───────── renderer, camera, lights ───────── */
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(1.75, window.devicePixelRatio));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.setClearColor(0x000000, 0);
  const canvas = renderer.domElement;
  canvas.style.touchAction = 'none';
  host.appendChild(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 1, 4000);
  camera.position.copy(HOME_POS);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.14;
  controls.zoomToCursor = true;
  controls.minDistance = 8;
  controls.maxDistance = 900;
  controls.maxPolarAngle = Math.PI / 2;
  // Left button belongs to the editor (move, marquee); right-drag rotates, Shift+right-drag or middle-drag pans.
  controls.mouseButtons = { LEFT: null, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE };
  controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
  controls.target.set(0, 0, 0);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  const hemi = new THREE.HemisphereLight(0xffffff, 0xb9b4aa, 1.35);
  const ambient = new THREE.AmbientLight(0xffffff, 0.45);
  const head = new THREE.DirectionalLight(0xffffff, 1.25);
  const fill = new THREE.DirectionalLight(0xffffff, 0.35);
  fill.position.set(-300, 500, -200);
  scene.add(hemi, ambient, head, fill, head.target);

  /* ───────── workplane ───────── */
  const plane = new THREE.Group();
  scene.add(plane);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(2000, 2000).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ visible: false }));
  scene.add(ground);
  const disposeTree = (o: THREE.Object3D) => {
    o.traverse((c) => {
      const m = c as THREE.Mesh;
      m.geometry?.dispose();
      const mt = m.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mt)) mt.forEach((x) => x.dispose());
      else mt?.dispose();
    });
  };
  function buildPlane() {
    plane.children.slice().forEach(disposeTree);
    plane.clear();
    const dark = css('--is-dark') === '1';
    const fillC = css('--wp-fill') || (dark ? '#16304e' : '#dfeaf7');
    const lineC = css('--wp-line') || (dark ? '#5d93d6' : '#3a78c4');
    const fillM = new THREE.Mesh(new THREE.PlaneGeometry(200, 200).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: fillC, transparent: true, opacity: 0.85, depthWrite: false }));
    fillM.position.y = -0.04;
    const mk = (div: number, opacity: number, y: number) => {
      const g = new THREE.GridHelper(200, div, lineC, lineC);
      const m = g.material as THREE.LineBasicMaterial;
      m.transparent = true;
      m.opacity = opacity;
      m.depthWrite = false;
      g.position.y = y;
      return g;
    };
    const border = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(200, 200).rotateX(-Math.PI / 2)), new THREE.LineBasicMaterial({ color: lineC }));
    border.position.y = -0.01;
    plane.add(fillM, mk(200, dark ? 0.1 : 0.12, -0.03), mk(20, dark ? 0.4 : 0.42, -0.02), border);
  }

  /* ───────── shapes layer ───────── */
  const shapesLayer = new THREE.Group();
  scene.add(shapesLayer);
  const handles = new Handles();
  scene.add(handles.group);
  const entries = new Map<string, Entry>();
  const solidMats = new Map<string, THREE.MeshStandardMaterial>();
  const solidMat = (color: string) => {
    let m = solidMats.get(color);
    if (!m) {
      m = new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.05, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
      solidMats.set(color, m);
    }
    return m;
  };
  const holeMat = new THREE.MeshStandardMaterial({ color: '#c3ccd4', emissive: '#2c353d', roughness: 0.9, metalness: 0, transparent: true, opacity: 0.55, depthWrite: false });
  const holeEdgeMat = new THREE.LineBasicMaterial({ color: '#e4eaef', transparent: true, opacity: 0.85 });
  const selEdgeMat = new THREE.LineBasicMaterial({ color: SEL_EDGE });

  let edgeCol = css('--ws-edge') || '#23262b';
  const sigOf = (s: Shape) => `${geoSig(s)}|${s.hole ? 1 : 0}|${s.color}|${s.multicolor ? 1 : 0}|${(s.params.colors ?? []).join(',')}|${edgeCol}`;

  function buildEntry(s: Shape): Entry {
    const obj = new THREE.Group();
    obj.matrixAutoUpdate = false;
    let geo: THREE.BufferGeometry;
    try {
      geo = unitGeometry(s);
    } catch {
      geo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
      toast('One of the groups could not be rebuilt, so a plain box is shown instead.');
    }
    let material: THREE.Material | THREE.Material[];
    if (s.hole) material = holeMat;
    else if (s.kind === 'group' && s.multicolor && (s.params.colors?.length ?? 0) > 1) material = s.params.colors!.map(solidMat);
    else material = solidMat(s.color);
    const mesh = new THREE.Mesh(geo, material);
    mesh.userData.shapeId = s.id;
    obj.add(mesh);
    const lines: THREE.LineSegments[] = [];
    if (s.hole) {
      const l = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 20), holeEdgeMat);
      l.raycast = () => {};
      l.userData.baseMat = holeEdgeMat;
      mesh.add(l);
      lines.push(l);
    } else {
      outline(obj, edgeCol || '#23262b');
      mesh.children.forEach((c) => {
        const l = c as THREE.LineSegments;
        if (l.isLineSegments) {
          l.userData.baseMat = l.material;
          lines.push(l);
        }
      });
    }
    return { obj, sig: sigOf(s), lines };
  }

  function disposeEntry(e: Entry) {
    e.obj.removeFromParent();
    e.lines.forEach((l) => l.geometry.dispose()); // unit geometries are shared and cached, edges are not
  }

  function sync() {
    edgeCol = css('--ws-edge') || '#23262b';
    const seen = new Set<string>();
    for (const s of doc.shapes) {
      seen.add(s.id);
      let e = entries.get(s.id);
      const sig = sigOf(s);
      if (!e || e.sig !== sig) {
        if (e) disposeEntry(e);
        e = buildEntry(s);
        entries.set(s.id, e);
        shapesLayer.add(e.obj);
      }
      e.obj.matrix.copy(worldMatrix(s));
      e.obj.matrixWorldNeedsUpdate = true;
    }
    for (const [id, e] of entries) {
      if (!seen.has(id)) {
        disposeEntry(e);
        entries.delete(id);
      }
    }
    refreshSelectionLook();
  }

  /** Cheap update while dragging: only matrices and handles. */
  function touch() {
    for (const s of doc.shapes) {
      const e = entries.get(s.id);
      if (e) {
        e.obj.matrix.copy(worldMatrix(s));
        e.obj.matrixWorldNeedsUpdate = true;
      }
    }
    updateHandles();
  }

  function refreshSelectionLook() {
    for (const [id, e] of entries) {
      const sel = selection.has(id);
      e.lines.forEach((l) => (l.material = sel ? selEdgeMat : (l.userData.baseMat as THREE.Material)));
    }
    updateHandles();
  }

  const selected = () => doc.shapes.filter((s) => selection.has(s.id));
  function updateHandles() {
    const sel = selected();
    if (sel.length === 1) handles.show(sel[0]!, null);
    else if (sel.length > 1) handles.show(null, unionBounds(sel));
    else handles.show(null, null);
  }

  /* ───────── theme ───────── */
  function applyTheme() {
    const dark = css('--is-dark') === '1';
    hemi.color.set(dark ? '#c9d4e3' : '#ffffff');
    hemi.groundColor.set(dark ? '#2a3038' : '#b9b4aa');
    hemi.intensity = dark ? 1.15 : 1.35;
    ambient.intensity = dark ? 0.35 : 0.45;
    head.intensity = dark ? 1.5 : 1.25;
    buildPlane();
    sync();
  }
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
  new MutationObserver(applyTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  /* ───────── size ───────── */
  function resize() {
    const r = host.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return;
    renderer.setSize(r.width, r.height, false);
    camera.aspect = r.width / r.height;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(host);

  /* ───────── camera moves ───────── */
  let tween: { from: THREE.Vector3; to: THREE.Vector3; tf: THREE.Vector3; tt: THREE.Vector3; t: number } | null = null;
  const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function flyTo(pos: THREE.Vector3, target: THREE.Vector3) {
    if (reduceMotion()) {
      camera.position.copy(pos);
      controls.target.copy(target);
      tween = null;
      return;
    }
    tween = { from: camera.position.clone(), to: pos, tf: controls.target.clone(), tt: target, t: 0 };
  }
  function fitPose(box: THREE.Box3, dir: THREE.Vector3) {
    const c = box.getCenter(new THREE.Vector3());
    const r = Math.max(30, box.getSize(new THREE.Vector3()).length() / 2);
    const vHalf = (camera.fov * Math.PI) / 360;
    const hHalf = Math.atan(Math.tan(vHalf) * camera.aspect);
    const dist = Math.min(controls.maxDistance, (r / Math.sin(Math.min(vHalf, hHalf))) * 1.55); // room for handles and the floating panels
    return { pos: c.clone().add(dir.clone().normalize().multiplyScalar(dist)), target: c };
  }
  const allBounds = () => (doc.shapes.length ? unionBounds(doc.shapes) : new THREE.Box3(new THREE.Vector3(-55, 0, -55), new THREE.Vector3(55, 10, 55)));
  const currentDir = () => camera.position.clone().sub(controls.target);
  const views = {
    home() {
      const b = allBounds();
      const p = fitPose(b, HOME_POS.clone());
      flyTo(p.pos, p.target);
    },
    fit() {
      const sel = selected();
      const p = fitPose(sel.length ? unionBounds(sel) : allBounds(), currentDir().lengthSq() > 1 ? currentDir() : HOME_POS.clone());
      flyTo(p.pos, p.target);
    },
    zoom(f: number) {
      const d = currentDir().multiplyScalar(f);
      d.setLength(Math.min(controls.maxDistance, Math.max(controls.minDistance, d.length())));
      flyTo(controls.target.clone().add(d), controls.target.clone());
    },
    top() {
      const p = fitPose(allBounds(), new THREE.Vector3(0, 1, 0.001));
      flyTo(p.pos, p.target);
    },
    front() {
      const p = fitPose(allBounds(), new THREE.Vector3(0, 0.001, 1));
      flyTo(p.pos, p.target);
    },
    side() {
      const p = fitPose(allBounds(), new THREE.Vector3(1, 0.001, 0));
      flyTo(p.pos, p.target);
    },
  };

  /* ───────── doc mutation ───────── */
  let saveTimer = 0;
  let thumbTimer = 0;
  let dirty = false;
  function clearTimers() {
    clearTimeout(saveTimer);
    clearTimeout(thumbTimer);
  }
  function scheduleSave() {
    clearTimers();
    dirty = true;
    saveTimer = window.setTimeout(() => {
      if (saveDoc(doc)) dirty = false;
    }, 400);
    thumbTimer = window.setTimeout(() => {
      if (active && saveDoc(doc, captureThumb() || undefined)) dirty = false;
    }, 1500);
  }

  function setSelection(ids: Iterable<string>, silent = false) {
    const next = new Set(ids);
    const same = next.size === selection.size && [...next].every((i) => selection.has(i));
    selection.clear();
    next.forEach((i) => selection.add(i));
    refreshSelectionLook();
    if (!same && !silent) emit('selection');
  }

  function commit(next: ShapeDoc, record = true) {
    if (record) history.push(doc);
    doc = next;
    doc.updated = Date.now();
    const gone = [...selection].filter((id) => !doc.shapes.some((s) => s.id === id));
    if (gone.length) gone.forEach((id) => selection.delete(id));
    sync();
    scheduleSave();
    emit('change');
    if (gone.length) emit('selection');
    emit('history');
  }

  function mutate(fn: (d: ShapeDoc) => void, record = true) {
    const next = structuredClone(doc);
    fn(next);
    commit(next, record);
  }

  const snapV = (v: number) => (snap > 0 ? Math.round(v / snap) * snap : v);

  /* ───────── adding ───────── */
  function pointAt(clientX: number, clientY: number): { x: number; y: number; z: number } | null {
    const r = canvas.getBoundingClientRect();
    if (clientX < r.left || clientX > r.right || clientY < r.top || clientY > r.bottom) return null;
    ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = pickShapeHit(true);
    if (hit) return { x: hit.point.x, y: hit.point.y, z: hit.point.z };
    const p = ray.ray.intersectPlane(groundPlane, new THREE.Vector3());
    return p ? { x: p.x, y: 0, z: p.z } : null;
  }

  function freeSpot(x: number, z: number, w: number, d: number): { x: number; z: number } {
    const taken = (cx: number, cz: number) =>
      doc.shapes.some((s) => {
        const b = bounds(s);
        return b.min.y < 5 && cx - w / 2 < b.max.x && cx + w / 2 > b.min.x && cz - d / 2 < b.max.z && cz + d / 2 > b.min.z;
      });
    const step = Math.max(w, d) + 6;
    for (let ring = 0; ring < 5; ring++) {
      for (let i = -ring; i <= ring; i++) {
        for (let j = -ring; j <= ring; j++) {
          if (Math.max(Math.abs(i), Math.abs(j)) !== ring) continue;
          const cx = x + i * step;
          const cz = z + j * step;
          if (Math.abs(cx) < 95 && Math.abs(cz) < 95 && !taken(cx, cz)) return { x: cx, z: cz };
        }
      }
    }
    return { x, z };
  }

  function viewCentre(): { x: number; z: number } {
    ndc.set(0, 0);
    ray.setFromCamera(ndc, camera);
    const p = ray.ray.intersectPlane(groundPlane, new THREE.Vector3());
    return p ? { x: Math.max(-90, Math.min(90, p.x)), z: Math.max(-90, Math.min(90, p.z)) } : { x: 0, z: 0 };
  }

  function add(kind: ShapeKind, at?: { x: number; z: number; y?: number }, opts?: { hole?: boolean }): Shape {
    const params: Shape['params'] = kind === 'text' ? { text: 'Hi' } : kind === 'cylinder' || kind === 'cone' ? { sides: 32 } : {};
    const size = defaultSize(kind, params.text);
    let pos: { x: number; z: number; y: number };
    if (at) {
      pos = { x: r2(snapV(at.x)), y: r2(at.y ?? 0), z: r2(snapV(at.z)) };
    } else {
      const c = viewCentre();
      const spot = freeSpot(snapV(c.x), snapV(c.z), size.x, size.z);
      pos = { x: r2(spot.x), y: 0, z: r2(spot.z) };
    }
    const hole = !!opts?.hole;
    const s: Shape = {
      id: newId(), kind, pos, size, rot: { x: 0, y: 0, z: 0 },
      color: hole ? HOLE_COLOR : DEFAULT_COLOR, hole, params, flip: { x: false, y: false, z: false },
    };
    mutate((d) => d.shapes.push(s));
    setSelection([s.id]);
    return s;
  }

  function update(id: string, patch: Partial<Shape>, record = true) {
    mutate((d) => {
      const s = d.shapes.find((x) => x.id === id);
      if (s) Object.assign(s, patch);
    }, record);
  }

  /* ───────── actions ───────── */
  const sel = () => selected();
  let groupWaiting = false;

  /** Join shapes into one group (the solid maths runs in Manifold, or three-bvh-csg as a fallback). */
  function joinShapes(s: Shape[]) {
    try {
      const g = makeGroup(s);
      if (!g) return toast('The hole removed everything!');
      const ids = new Set(s.map((x) => x.id));
      mutate((d) => {
        d.shapes = d.shapes.filter((x) => !ids.has(x.id));
        d.shapes.push(g);
      });
      setSelection([g.id]);
    } catch (err) {
      console.error(err);
      toast('Those shapes could not be joined. Try moving them a little apart or together.');
    }
  }
  const offsetClone = (s: Shape, dx: number, dz: number): Shape => {
    const c = structuredClone(s);
    c.id = newId();
    c.pos.x = r2(c.pos.x + dx);
    c.pos.z = r2(c.pos.z + dz);
    return c;
  };

  const actions: Editor['actions'] = {
    copy() {
      const s = sel();
      if (!s.length) return;
      clipboard.write(structuredClone(s));
      toast(s.length === 1 ? 'Copied. Press Ctrl+V to paste.' : `Copied ${s.length} shapes.`);
    },
    paste() {
      const clip = clipboard.read();
      if (!clip.length) return toast('Nothing copied yet.');
      const copies = clip.map((s) => offsetClone(s, 10, 10));
      mutate((d) => d.shapes.push(...copies));
      setSelection(copies.map((c) => c.id));
    },
    duplicate() {
      const s = sel();
      if (!s.length) return;
      const copies = s.map((x) => offsetClone(x, 10, 10));
      mutate((d) => d.shapes.push(...copies));
      setSelection(copies.map((c) => c.id));
    },
    remove() {
      if (!selection.size) return;
      const ids = new Set(selection);
      mutate((d) => (d.shapes = d.shapes.filter((s) => !ids.has(s.id))));
      setSelection([]);
    },
    undo() {
      const prev = history.undo(doc);
      if (!prev) return toast('Nothing to undo.');
      doc = prev;
      afterHistory();
    },
    redo() {
      const next = history.redo(doc);
      if (!next) return toast('Nothing to redo.');
      doc = next;
      afterHistory();
    },
    group() {
      const s = sel();
      if (s.length < 2) return toast('Pick two or more shapes first. Drag a box around them.');
      if (shapeEngineState() !== 'loading') return joinShapes(s);
      // Manifold (the solid-maths engine) loads in the background at start-up. If it is not ready
      // yet, show a small note, wait, then group the same shapes (if they are all still there).
      if (groupWaiting) return;
      groupWaiting = true;
      host.classList.add('engine-wait');
      toast('Getting the shape tools ready…');
      void shapeEngineSettled().then(() => {
        groupWaiting = false;
        host.classList.remove('engine-wait');
        const now = s.map((x) => doc.shapes.find((y) => y.id === x.id));
        if (now.every((x): x is Shape => !!x)) joinShapes(now);
      });
    },
    ungroup() {
      const groups = sel().filter((s) => s.kind === 'group');
      if (!groups.length) return toast('Select a group first.');
      const kids = groups.flatMap((g) => ungroup(g));
      const ids = new Set(groups.map((g) => g.id));
      mutate((d) => {
        d.shapes = d.shapes.filter((x) => !ids.has(x.id));
        d.shapes.push(...kids);
      });
      setSelection(kids.map((k) => k.id));
    },
    align(axis, mode) {
      const s = sel();
      if (s.length < 2) return toast('Pick two or more shapes to line them up.');
      const u = unionBounds(s);
      const target = mode === 'min' ? u.min[axis] : mode === 'max' ? u.max[axis] : (u.min[axis] + u.max[axis]) / 2;
      mutate((d) => {
        for (const x of d.shapes) {
          if (!selection.has(x.id)) continue;
          const b = bounds(x);
          const from = mode === 'min' ? b.min[axis] : mode === 'max' ? b.max[axis] : (b.min[axis] + b.max[axis]) / 2;
          x.pos[axis] = r2(x.pos[axis] + target - from);
        }
      });
    },
    mirror(axis) {
      const s = sel();
      if (!s.length) return toast('Pick a shape to flip.');
      const ub = unionBounds(s);
      const mid = (ub.min[axis] + ub.max[axis]) / 2;
      const DEG = Math.PI / 180;
      const M = new THREE.Matrix4().makeScale(axis === 'x' ? -1 : 1, axis === 'y' ? -1 : 1, axis === 'z' ? -1 : 1);
      const axisVec = new THREE.Vector3(axis === 'x' ? 1 : 0, axis === 'y' ? 1 : 0, axis === 'z' ? 1 : 0);
      mutate((d) => {
        for (const x of d.shapes) {
          if (!selection.has(x.id)) continue;
          // Reflecting a rotated shape: R' = M·R·F, where F flips the shape's own axis that points most along the mirror axis.
          const R = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(x.rot.x * DEG, x.rot.y * DEG, x.rot.z * DEG, 'YXZ'));
          const cols = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
          R.extractBasis(cols[0]!, cols[1]!, cols[2]!);
          let k = 0;
          cols.forEach((c, i) => {
            if (Math.abs(c.dot(axisVec)) > Math.abs(cols[k]!.dot(axisVec))) k = i;
          });
          const key = (['x', 'y', 'z'] as const)[k]!;
          const F = new THREE.Matrix4().makeScale(k === 0 ? -1 : 1, k === 1 ? -1 : 1, k === 2 ? -1 : 1);
          const R2 = M.clone().multiply(R).multiply(F);
          const e = new THREE.Euler().setFromRotationMatrix(R2, 'YXZ');
          x.rot = { x: r2(e.x / DEG), y: r2(e.y / DEG), z: r2(e.z / DEG) };
          x.flip[key] = !x.flip[key];
          const centre = { x: x.pos.x, y: x.pos.y + x.size.y / 2, z: x.pos.z };
          centre[axis] = 2 * mid - centre[axis];
          x.pos = { x: r2(centre.x), y: r2(centre.y - x.size.y / 2), z: r2(centre.z) };
        }
      });
    },
    drop() {
      if (!selection.size) return;
      mutate((d) => {
        for (const x of d.shapes) if (selection.has(x.id)) x.pos.y = r2(x.pos.y - bounds(x).min.y);
      });
    },
    toggleHole() {
      if (!selection.size) return;
      mutate((d) => {
        for (const x of d.shapes) if (selection.has(x.id)) x.hole = !x.hole;
      });
    },
    selectAll() {
      setSelection(doc.shapes.map((s) => s.id));
    },
  };

  function afterHistory() {
    doc.updated = Date.now();
    [...selection].filter((id) => !doc.shapes.some((s) => s.id === id)).forEach((id) => selection.delete(id));
    sync();
    scheduleSave();
    emit('change');
    emit('selection');
    emit('history');
  }

  /* ───────── picking ───────── */
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  function setRay(e: { clientX: number; clientY: number }) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
  }
  /** Nearest shape under the current ray. With `topOnly`, only upward-facing surfaces count. */
  function pickShapeHit(topOnly = false): { id: string; point: THREE.Vector3 } | null {
    const meshes: THREE.Object3D[] = [];
    entries.forEach((e) => meshes.push(e.obj));
    const hits = ray.intersectObjects(meshes, true);
    for (const h of hits) {
      const id = h.object.userData.shapeId as string | undefined;
      if (!id) continue;
      if (topOnly) {
        const n = h.face?.normal.clone().transformDirection(h.object.matrixWorld);
        if (!n || n.y < 0.3) continue;
        if (doc.shapes.find((s) => s.id === id)?.hole) continue;
      }
      return { id, point: h.point.clone() };
    }
    return null;
  }

  /* ───────── pointer gestures ───────── */
  let gesture: Gesture | null = null;
  const dim = ensure('s-dim', 'div');
  const marquee = ensure('s-marquee', 'div');
  dim.hidden = true;
  marquee.hidden = true;
  function ensure(id: string, tag: string): HTMLElement {
    let el = host.querySelector<HTMLElement>(`#${id}`);
    if (!el) {
      el = document.createElement(tag);
      el.id = id;
      host.appendChild(el);
    }
    return el;
  }
  const showDim = (text: string, e: PointerEvent) => {
    const r = host.getBoundingClientRect();
    dim.textContent = text;
    dim.hidden = false;
    dim.style.left = `${Math.min(r.width - 120, e.clientX - r.left + 16)}px`;
    dim.style.top = `${Math.max(8, e.clientY - r.top - 34)}px`;
  };

  function applyLive(id: string, patch: Partial<Shape>) {
    const s = doc.shapes.find((x) => x.id === id);
    if (s) Object.assign(s, patch);
  }

  function finishLiveEdit(before: ShapeDoc) {
    if (JSON.stringify(before.shapes) === JSON.stringify(doc.shapes)) return;
    history.push(before);
    doc.updated = Date.now();
    sync();
    scheduleSave();
    emit('change');
    emit('history');
  }

  const mods = (e: PointerEvent) => ({ shift: e.shiftKey, alt: e.altKey });

  canvas.addEventListener(
    'pointerdown',
    (e) => {
      if (!active || !e.isPrimary) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return; // right / middle belong to the camera
      setRay(e);
      const h = handles.pick(ray);
      const single = selected()[0];
      if (h && single && selection.size === 1) {
        controls.enabled = false;
        canvas.setPointerCapture(e.pointerId);
        gesture = { type: 'handle', drag: new HandleDrag(h, single, ray.ray.clone(), camera), id: single.id, before: structuredClone(doc) };
        e.preventDefault();
        return;
      }
      const hit = pickShapeHit();
      if (hit) {
        controls.enabled = false;
        canvas.setPointerCapture(e.pointerId);
        const wasNew = !selection.has(hit.id);
        if (wasNew) setSelection(e.shiftKey ? [...selection, hit.id] : [hit.id]);
        gesture = { type: 'candidate', id: hit.id, x: e.clientX, y: e.clientY, wasNew, shift: e.shiftKey, point: hit.point };
        e.preventDefault();
        return;
      }
      if (e.pointerType === 'mouse') {
        controls.enabled = false;
        canvas.setPointerCapture(e.pointerId);
        gesture = { type: 'marquee', x: e.clientX, y: e.clientY, base: e.shiftKey ? [...selection] : [] };
        e.preventDefault();
      } else {
        gesture = { type: 'tap', x: e.clientX, y: e.clientY }; // touch: the camera keeps the gesture
      }
    },
    { capture: true },
  );

  let hoverQueued = false;
  function onMove(e: PointerEvent) {
    if (!active) return;
    const g = gesture;
    if (!g) {
      if (e.pointerType === 'mouse' && e.buttons === 0 && !hoverQueued) {
        hoverQueued = true;
        const cx = e.clientX;
        const cy = e.clientY;
        requestAnimationFrame(() => {
          hoverQueued = false;
          if (!active || gesture) return;
          setRay({ clientX: cx, clientY: cy });
          canvas.style.cursor = handles.pick(ray) ? 'pointer' : pickShapeHit() ? 'move' : '';
        });
      }
      return;
    }
    if (g.type === 'handle') {
      setRay(e);
      const res = g.drag.update(ray.ray, mods(e), snap);
      if (res) {
        applyLive(g.id, res.patch);
        touch();
        showDim(res.label, e);
      }
    } else if (g.type === 'candidate') {
      if (Math.hypot(e.clientX - g.x, e.clientY - g.y) < 4) return;
      const plane3 = new THREE.Plane(new THREE.Vector3(0, 1, 0), -g.point.y);
      const starts = new Map<string, THREE.Vector3>();
      for (const s of selected()) starts.set(s.id, new THREE.Vector3(s.pos.x, s.pos.y, s.pos.z));
      gesture = { type: 'move', before: structuredClone(doc), plane: plane3, point: g.point.clone(), starts, primary: g.id };
      onMove(e);
    } else if (g.type === 'move') {
      setRay(e);
      const p = ray.ray.intersectPlane(g.plane, new THREE.Vector3());
      if (!p) return;
      const first = g.starts.get(g.primary);
      if (!first) return;
      const dx = snapV(first.x + (p.x - g.point.x)) - first.x;
      const dz = snapV(first.z + (p.z - g.point.z)) - first.z;
      for (const [id, st] of g.starts) applyLive(id, { pos: { x: r2(st.x + dx), y: st.y, z: r2(st.z + dz) } });
      touch();
      showDim(`X ${r2(first.x + dx)}  Z ${r2(first.z + dz)} mm`, e);
    } else if (g.type === 'marquee') {
      const r = host.getBoundingClientRect();
      const x0 = Math.min(g.x, e.clientX);
      const y0 = Math.min(g.y, e.clientY);
      const x1 = Math.max(g.x, e.clientX);
      const y1 = Math.max(g.y, e.clientY);
      if (x1 - x0 < 4 && y1 - y0 < 4) return;
      marquee.hidden = false;
      Object.assign(marquee.style, { left: `${x0 - r.left}px`, top: `${y0 - r.top}px`, width: `${x1 - x0}px`, height: `${y1 - y0}px` });
      const hit = doc.shapes.filter((s) => overlapsRect(s, x0, y0, x1, y1)).map((s) => s.id);
      setSelection([...g.base, ...hit]);
    }
  }
  canvas.addEventListener('pointermove', onMove);

  const cr = new THREE.Vector3();
  function overlapsRect(s: Shape, x0: number, y0: number, x1: number, y1: number): boolean {
    const b = bounds(s);
    const r = canvas.getBoundingClientRect();
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) {
      cr.set(x, y, z).project(camera);
      const sx = r.left + ((cr.x + 1) / 2) * r.width;
      const sy = r.top + ((1 - cr.y) / 2) * r.height;
      minX = Math.min(minX, sx); maxX = Math.max(maxX, sx); minY = Math.min(minY, sy); maxY = Math.max(maxY, sy);
    }
    return minX <= x1 && maxX >= x0 && minY <= y1 && maxY >= y0;
  }

  function endGesture(e: PointerEvent, cancelled: boolean) {
    const g = gesture;
    gesture = null;
    controls.enabled = true;
    dim.hidden = true;
    marquee.hidden = true;
    try {
      canvas.releasePointerCapture(e.pointerId);
    } catch {
      /* not captured */
    }
    if (!g) return;
    if (g.type === 'handle' || g.type === 'move') {
      if (cancelled) {
        doc = g.before;
        sync();
        emit('change');
        emit('history');
      } else finishLiveEdit(g.before);
    } else if (g.type === 'candidate') {
      if (!cancelled && !g.wasNew) {
        if (g.shift) setSelection([...selection].filter((i) => i !== g.id));
        else if (selection.size > 1) setSelection([g.id]);
      }
    } else if (g.type === 'marquee') {
      if (Math.hypot(e.clientX - g.x, e.clientY - g.y) < 4 && !g.base.length) setSelection([]);
    } else if (g.type === 'tap') {
      if (!cancelled && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 6) setSelection([]);
    }
  }
  canvas.addEventListener('pointerup', (e) => active && endGesture(e, false));
  canvas.addEventListener('pointercancel', (e) => active && endGesture(e, true));

  /* ───────── keyboard ───────── */
  function quantisedAxes() {
    const f = camera.getWorldDirection(new THREE.Vector3());
    const fwd = Math.abs(f.x) > Math.abs(f.z) ? { x: Math.sign(f.x), z: 0 } : { x: 0, z: Math.sign(f.z) || -1 };
    return { fwd, right: { x: -fwd.z, z: fwd.x } };
  }
  function nudge(dx: number, dz: number, dy: number, record = true) {
    if (!selection.size) return;
    mutate((d) => {
      for (const s of d.shapes) {
        if (!selection.has(s.id)) continue;
        s.pos.x = r2(s.pos.x + dx);
        s.pos.z = r2(s.pos.z + dz);
        s.pos.y = Math.max(-200, r2(s.pos.y + dy));
      }
    }, record);
  }
  window.addEventListener('keydown', (e) => {
    if (!active) return;
    const t = e.target as HTMLElement | null;
    if (t && (['TEXTAREA', 'INPUT', 'SELECT'].includes(t.tagName) || t.isContentEditable)) return;
    if (document.querySelector('dialog[open]')) return;
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    const step = (snap > 0 ? snap : 1) * (e.shiftKey ? 10 : 1);
    if (mod && k === 'z') { e.preventDefault(); (e.shiftKey ? actions.redo : actions.undo)(); }
    else if (mod && k === 'y') { e.preventDefault(); actions.redo(); }
    else if (mod && k === 'c') { e.preventDefault(); actions.copy(); }
    else if (mod && k === 'v') { e.preventDefault(); actions.paste(); }
    else if (mod && k === 'd') { e.preventDefault(); actions.duplicate(); }
    else if (mod && k === 'g') { e.preventDefault(); (e.shiftKey ? actions.ungroup : actions.group)(); }
    else if (mod && k === 'a') { e.preventDefault(); actions.selectAll(); }
    else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); actions.remove(); }
    else if (e.key.startsWith('Arrow') && selection.size) {
      e.preventDefault();
      if (mod && e.key === 'ArrowUp') return nudge(0, 0, step, !e.repeat);
      if (mod && e.key === 'ArrowDown') return nudge(0, 0, -step, !e.repeat);
      const { fwd, right } = quantisedAxes();
      if (e.key === 'ArrowUp') nudge(fwd.x * step, fwd.z * step, 0, !e.repeat);
      else if (e.key === 'ArrowDown') nudge(-fwd.x * step, -fwd.z * step, 0, !e.repeat);
      else if (e.key === 'ArrowRight') nudge(right.x * step, right.z * step, 0, !e.repeat);
      else if (e.key === 'ArrowLeft') nudge(-right.x * step, -right.z * step, 0, !e.repeat);
    } else if (!mod && k === 'd') actions.drop();
    else if (!mod && k === 'h') actions.toggleHole();
    else if (!mod && k === 'f') views.fit();
    else if (e.key === 'Escape') setSelection([]);
  });

  /* ───────── thumbnails ───────── */
  function captureThumb(): string {
    if (!active || renderer.domElement.width === 0 || doc.shapes.length === 0) return '';
    const keepPos = camera.position.clone();
    const keepTarget = controls.target.clone();
    const handlesWere = handles.group.visible;
    try {
      const p = fitPose(allBounds(), new THREE.Vector3(0.55, 0.62, 0.85));
      camera.position.copy(p.pos);
      camera.lookAt(p.target);
      handles.group.visible = false;
      plane.visible = true;
      renderer.render(scene, camera);
      const out = document.createElement('canvas');
      out.width = 160;
      out.height = 120;
      const ctx = out.getContext('2d');
      if (!ctx) return '';
      const g = ctx.createLinearGradient(0, 0, 0, 120);
      g.addColorStop(0, css('--ws-bg-top') || '#ffffff');
      g.addColorStop(1, css('--ws-bg-bottom') || '#eeeeee');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 160, 120);
      const cw = renderer.domElement.width;
      const ch = renderer.domElement.height;
      const scale = Math.max(160 / cw, 120 / ch);
      ctx.drawImage(renderer.domElement, (160 - cw * scale) / 2, (120 - ch * scale) / 2, cw * scale, ch * scale);
      return out.toDataURL('image/jpeg', 0.6);
    } catch {
      return '';
    } finally {
      handles.group.visible = handlesWere;
      camera.position.copy(keepPos);
      camera.lookAt(keepTarget);
      controls.target.copy(keepTarget);
    }
  }

  /* ───────── loop ───────── */
  const clockSize = new THREE.Vector2();
  function frame() {
    requestAnimationFrame(frame);
    if (!active) return;
    if (tween) {
      tween.t = Math.min(1, tween.t + 0.07);
      const k = 1 - Math.pow(1 - tween.t, 3);
      camera.position.lerpVectors(tween.from, tween.to, k);
      controls.target.lerpVectors(tween.tf, tween.tt, k);
      if (tween.t >= 1) tween = null;
    }
    controls.update();
    head.position.copy(camera.position);
    head.target.position.copy(controls.target);
    head.target.updateMatrixWorld();
    renderer.getSize(clockSize);
    handles.layout(camera, clockSize.y || 1);
    renderer.render(scene, camera);
  }
  requestAnimationFrame(frame);

  /* ───────── public object ───────── */
  const editor: Editor = {
    get doc() { return doc; },
    selection,
    history,
    open(d) {
      clearTimers();
      dirty = false;
      doc = d;
      history.clear();
      selection.clear();
      gesture = null;
      controls.enabled = true;
      sync();
      resize();
      emit('selection');
      emit('change');
      emit('history');
      tween = null;
      const p = fitPose(allBounds(), HOME_POS.clone());
      camera.position.copy(p.pos);
      controls.target.copy(p.target);
    },
    add,
    commit,
    update,
    rename(name) {
      doc.name = name;
      doc.updated = Date.now();
      scheduleSave();
    },
    select: (ids) => setSelection(ids),
    selected,
    actions,
    views,
    get snap() { return snap; },
    set snap(v: number) { snap = v; },
    setSnap(mm) {
      snap = mm;
      kv.set(KEY_SNAP, mm);
    },
    captureThumb,
    pointAt,
    flush() {
      clearTimers();
      if (saveDoc(doc, captureThumb() || undefined)) dirty = false;
    },
    on(evt, fn) {
      const list = listeners.get(evt) ?? [];
      list.push(fn);
      listeners.set(evt, list);
    },
    show() {
      active = true;
      resize();
      applyTheme();
      document.fonts?.ready.then(() => resize());
    },
    hide() {
      if (dirty && doc.shapes.length) editor.flush();
      clearTimers();
      active = false;
      gesture = null;
      controls.enabled = true;
      dim.hidden = true;
      marquee.hidden = true;
    },
  };
  buildPlane();
  applyTheme();
  return editor;
}
