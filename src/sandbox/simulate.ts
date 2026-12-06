/**
 * Simulate: a physics playground. Whatever is on the workplane becomes real objects with mass, gravity,
 * friction and collisions (Rapier, a rigid-body engine compiled to WebAssembly), so different designs
 * move differently:
 *   - parts that touch are glued into one solid body; its mass comes from its volume in PLA plastic;
 *   - round parts lying on their side (a cylinder, ring or tube turned 90°) become wheels on a hinge,
 *     with a motor, so a car rolls and can be driven; a block can only slide, tip or be pushed;
 *   - groups with holes become one solid (a convex hull of the baked shape).
 * Ways to make things move: drive (W/A/S/D: wheel motors, steering by turning the left and right wheels
 * at different speeds), grab and drag with the mouse (Shift lifts), push or spin the picked object along
 * X/Y/Z, drop ramps, bumps, walls and blocks, change gravity and floor grip, slow time down.
 * Camera like a CAD program: right-drag (or left-drag on empty space) orbits, middle-drag or Shift pans,
 * scroll zooms, with Iso / Top / Front / Side / Follow views, and a 4-view layout with the three flat
 * engineering views. Optional floor markings (circle, rectangle, racetrack) to drive along.
 *
 * Units: the physics runs in centimetres (Rapier is happiest with objects 0.1–10 units across);
 * the design is in millimetres, so everything is scaled by 0.1 going in and 10 coming out.
 */
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { outline } from '../lab3d/models';
import { bounds, ungroup, unitGeometry, worldMatrix } from '../shapes/geometry';
import { h } from '../shapes/dialogs';
import type { Shape } from '../shapes/types';

export type TrackKind = 'circle' | 'rectangle' | 'stadium';

const MM = 0.1; // mm → physics units (cm)
const PLA = 1.24; // g/cm³: mass of printed plastic
const G = 981; // cm/s²

/* ───────────────────────── parts of the design ───────────────────────── */

const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;
const turned90 = (s: Shape) => [s.rot.x, s.rot.z].some((r) => near(((Math.abs(r) % 180) + 180) % 180, 90, 12));
const hasHole = (s: Shape): boolean => s.hole || (s.children ?? []).some(hasHole);

/** Top-level shapes opened up into parts: groups without holes are opened so their wheels can turn. */
function partsOf(shapes: Shape[]): Shape[] {
  const out: Shape[] = [];
  const walk = (s: Shape) => {
    if (s.hole) return;
    if (s.kind === 'group' && s.children?.length && !hasHole(s)) ungroup(s).forEach(walk);
    else out.push(s);
  };
  shapes.forEach(walk);
  return out;
}

export function isWheel(s: Shape): boolean {
  return (s.kind === 'cylinder' || s.kind === 'torus' || s.kind === 'tube') && !s.hole && turned90(s);
}

const quatOf = (s: Shape) => new THREE.Quaternion().setFromEuler(new THREE.Euler((s.rot.x * Math.PI) / 180, (s.rot.y * Math.PI) / 180, (s.rot.z * Math.PI) / 180, 'YXZ'));
/** Centre of a shape in world mm (the middle of its unit box, which spans y 0..1). */
const centreOf = (s: Shape) => new THREE.Vector3(0, 0.5, 0).applyMatrix4(worldMatrix(s));

function materialFor(s: Shape, mats: THREE.Material[]) {
  const make = (color: string) => {
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.05, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    mats.push(m);
    return m;
  };
  return s.kind === 'group' && s.multicolor && s.params.colors?.length ? s.params.colors.map(make) : make(s.color);
}

/* ───────────────────────── floor markings (optional) ───────────────────────── */

export interface Track {
  kind: TrackKind;
  pts: THREE.Vector2[];
  dist: number[];
  length: number;
  width: number;
  height: number;
}

/** A rounded rectangle W × H (mm): a circle, a rectangle with small corners, or a stadium. */
export function makeTrack(kind: TrackKind, size: number): Track {
  const W = size;
  const H = kind === 'circle' ? size : kind === 'stadium' ? size * 0.46 : size * 0.62;
  const r = kind === 'circle' ? size / 2 : kind === 'stadium' ? H / 2 : Math.min(W, H) * 0.12;
  const pts: THREE.Vector2[] = [];
  const hw = W / 2 - r;
  const hh = H / 2 - r;
  const corners: [number, number, number][] = [[hw, -hh, -Math.PI / 2], [hw, hh, 0], [-hw, hh, Math.PI / 2], [-hw, -hh, Math.PI]];
  for (const [cx, cz, a0] of corners) for (let i = 0; i <= 48; i++) {
    const a = a0 + (i / 48) * (Math.PI / 2);
    pts.push(new THREE.Vector2(cx + r * Math.cos(a), cz + r * Math.sin(a)));
  }
  const dist = [0];
  for (let i = 1; i <= pts.length; i++) dist.push(dist[i - 1]! + pts[i % pts.length]!.distanceTo(pts[i - 1]!));
  return { kind, pts, dist, length: dist[dist.length - 1]!, width: W, height: H };
}

/** Position and direction of travel at a distance along a track. */
export function pointOnTrack(t: Track, s: number): { p: THREE.Vector2; dir: THREE.Vector2 } {
  const d = ((s % t.length) + t.length) % t.length;
  let lo = 0;
  let hi = t.dist.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (t.dist[mid]! <= d) lo = mid;
    else hi = mid;
  }
  const a = t.pts[lo % t.pts.length]!;
  const b = t.pts[(lo + 1) % t.pts.length]!;
  const k = (d - t.dist[lo]!) / Math.max(1e-9, t.dist[lo + 1]! - t.dist[lo]!);
  const dir = b.clone().sub(a);
  if (dir.lengthSq() < 1e-12) dir.set(1, 0);
  return { p: a.clone().lerp(b, k), dir: dir.normalize() };
}

/* ───────────────────────── the physics world ───────────────────────── */

interface Body {
  rb: RAPIER.RigidBody;
  obj: THREE.Group; // follows the rigid body
  name: string;
  /** Design body (true) or an obstacle added in the simulation (false). */
  design: boolean;
  /** Bodies with the same unit are joined (an assembly, or glued parts with their wheels). */
  unit: number;
}
interface Wheel {
  body: Body;
  joint: RAPIER.RevoluteImpulseJoint;
  /** +1 or −1: turning the motor forward drives the vehicle forward. */
  sign: number;
  /** +1 for a wheel on the left of the vehicle, −1 on the right. */
  side: number;
  radius: number; // cm
}

let rapierReady: Promise<void> | null = null;
const loadRapier = () => (rapierReady ??= RAPIER.init());

export interface SimOptions {
  onClose?: () => void;
  /** Glue touching loose parts together (undefined: automatic). */
  glue?: boolean;
  /** Rebuild the simulation with a different glue setting. */
  onRebuild?: (glue: boolean) => void;
}

export async function openSimulation(host: HTMLElement, shapes: Shape[], opts: SimOptions = {}): Promise<{ close(): void }> {
  const css = (n: string) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const dark = css('--is-dark') === '1';
  const edge = css('--ws-edge') || '#23262b';

  /* ── window ── */
  const loading = h('div', { class: 'sim-loading' }, 'Getting the physics ready…');
  const win = h('div', { class: 'sim', role: 'dialog', 'aria-label': 'Simulation' }, loading);
  host.append(win);
  await loadRapier();
  loading.remove();

  /* ── scene ── */
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(dark ? '#c9d4e3' : '#ffffff', dark ? '#2a3038' : '#b9b4aa', dark ? 1.15 : 1.3), new THREE.AmbientLight(0xffffff, 0.4));
  const sun = new THREE.DirectionalLight(0xffffff, 1.2);
  sun.position.set(300, 600, 400);
  scene.add(sun);
  const grid = new THREE.GridHelper(4000, 200, dark ? 0x3a5a86 : 0x8fb0d8, dark ? 0x1f3350 : 0xd3e1f2);
  (grid.material as THREE.Material).transparent = true;
  (grid.material as THREE.Material).opacity = 0.55;
  scene.add(grid);
  const floorMarks = new THREE.Group();
  scene.add(floorMarks);
  const mats: THREE.Material[] = [];

  /* ── physics ── */
  const world = new RAPIER.World({ x: 0, y: -G, z: 0 });
  world.lengthUnit = 100; // units per metre: centimetres
  const groundCollider = world.createCollider(RAPIER.ColliderDesc.cuboid(400, 5, 400).setTranslation(0, -5, 0).setFriction(0.8));
  const bodies: Body[] = [];
  let unitSeq = 0;
  const wheels: Wheel[] = [];
  const pickables: THREE.Object3D[] = [];
  const bodyOfMesh = new Map<THREE.Object3D, Body>();

  /** A collider for one part, positioned relative to its body's origin (both in cm). */
  function colliderFor(s: Shape, origin: THREE.Vector3): RAPIER.ColliderDesc | null {
    const c = centreOf(s).multiplyScalar(MM).sub(origin);
    const q = quatOf(s);
    const sx = s.size.x * MM / 2, sy = s.size.y * MM / 2, sz = s.size.z * MM / 2;
    let d: RAPIER.ColliderDesc | null = null;
    if (s.kind === 'box') d = RAPIER.ColliderDesc.cuboid(sx, sy, sz);
    else if (s.kind === 'cylinder' && near(s.size.x, s.size.z, 0.5)) d = RAPIER.ColliderDesc.cylinder(sy, sx);
    else if (s.kind === 'sphere' && near(s.size.x, s.size.y, 0.5) && near(s.size.x, s.size.z, 0.5)) d = RAPIER.ColliderDesc.ball(sx);
    if (d) return d.setTranslation(c.x, c.y, c.z).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
    // anything else: the convex hull of its real shape
    const g = unitGeometry(s);
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    const m = worldMatrix(s);
    const step = Math.max(1, Math.floor(p.count / 600)); // keep hulls light
    const pts: number[] = [];
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i += step) {
      v.fromBufferAttribute(p, i).applyMatrix4(m).multiplyScalar(MM).sub(origin);
      pts.push(v.x, v.y, v.z);
    }
    return RAPIER.ColliderDesc.convexHull(new Float32Array(pts));
  }

  /** Draw a part inside a body's group (its matrix is relative to the body origin, in mm). */
  function addMesh(group: THREE.Group, s: Shape, originMM: THREE.Vector3, body: Body) {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(unitGeometry(s), materialFor(s, mats)));
    g.matrixAutoUpdate = false;
    g.matrix.copy(new THREE.Matrix4().makeTranslation(-originMM.x, -originMM.y, -originMM.z).multiply(worldMatrix(s)));
    outline(g, edge);
    group.add(g);
    g.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        pickables.push(o);
        bodyOfMesh.set(o, body);
      }
    });
  }

  function makeBody(parts: Shape[], name: string, design: boolean, fixed = false, unit = ++unitSeq): Body | null {
    const box = new THREE.Box3();
    for (const s of parts) box.union(bounds(s));
    const originMM = box.getCenter(new THREE.Vector3());
    const origin = originMM.clone().multiplyScalar(MM);
    const desc = (fixed ? RAPIER.RigidBodyDesc.fixed() : RAPIER.RigidBodyDesc.dynamic()).setTranslation(origin.x, origin.y, origin.z).setLinearDamping(0.05).setAngularDamping(0.15).setCcdEnabled(true);
    const rb = world.createRigidBody(desc);
    const obj = new THREE.Group();
    const body: Body = { rb, obj, name, design, unit };
    let ok = false;
    for (const s of parts) {
      const cd = colliderFor(s, origin);
      if (!cd) continue;
      world.createCollider(cd.setDensity(PLA).setFriction(0.7).setRestitution(0.1), rb);
      addMesh(obj, s, originMM, body);
      ok = true;
    }
    if (!ok) {
      world.removeRigidBody(rb);
      return null;
    }
    scene.add(obj);
    bodies.push(body);
    return body;
  }

  /* ── the design: assemblies move as one machine, loose parts are free ── */
  // An assembly (made with Assemble) is one rigid body plus wheels on hinges. Everything else is a loose
  // part on its own, so a tower of separate blocks can fall. With "glue touching parts" on (the default
  // for a quick build that has wheels but no assemblies), touching loose parts are glued together and
  // wheels hinge to whatever they touch.
  const topShapes = shapes.filter((s) => !s.hole);
  const isAssembly = (s: Shape) => s.kind === 'group' && s.assembly === true;
  const assemblies = topShapes.filter(isAssembly);
  const loose = topShapes.filter((s) => !isAssembly(s));
  const flatAssembly = (a: Shape): Shape[] => ungroup(a).flatMap((c) => (isAssembly(c) ? flatAssembly(c) : c.hole ? [] : [c]));
  const autoGlue = assemblies.length === 0 && partsOf(loose).some(isWheel);
  const glue = opts.glue ?? autoGlue;
  const pending: { w: Shape; hosts: { body: Body; parts: Shape[] }[]; mustHost: boolean }[] = [];

  for (const a of assemblies) {
    const unit = ++unitSeq;
    const kids = flatAssembly(a);
    const rest = kids.filter((k) => !isWheel(k));
    const b = rest.length ? makeBody(rest, 'Assembly', true, false, unit) : null;
    for (const w of kids.filter(isWheel)) pending.push({ w, hosts: b ? [{ body: b, parts: rest }] : [], mustHost: true });
  }
  if (glue) {
    const parts = partsOf(loose);
    const solidParts = parts.filter((p) => !isWheel(p));
    const boxes = solidParts.map((p) => bounds(p).expandByScalar(0.6));
    const root = solidParts.map((_, i) => i);
    const find = (i: number): number => (root[i] === i ? i : (root[i] = find(root[i]!)));
    for (let i = 0; i < solidParts.length; i++) for (let j = i + 1; j < solidParts.length; j++) if (boxes[i]!.intersectsBox(boxes[j]!)) root[find(i)] = find(j);
    const clusters = new Map<number, Shape[]>();
    solidParts.forEach((p, i) => (clusters.get(find(i)) ?? clusters.set(find(i), []).get(find(i))!).push(p));
    const solids: { body: Body; parts: Shape[] }[] = [];
    for (const list of clusters.values()) {
      const b = makeBody(list, list.length === 1 ? kindName(list[0]!) : 'Body', true, false, ++unitSeq);
      if (b) solids.push({ body: b, parts: list });
    }
    for (const w of parts.filter(isWheel)) pending.push({ w, hosts: solids, mustHost: false });
  } else {
    for (const s of loose) {
      if (isWheel(s)) pending.push({ w: s, hosts: [], mustHost: false }); // a loose wheel rolls by itself
      else makeBody(partsOf([s]), kindName(s), true, false, ++unitSeq);
    }
  }
  const wheelParts = pending.map((p) => p.w);

  // forward for driving: across the wheel axles (along X if there are none)
  const axleSum = new THREE.Vector3();
  for (const w of wheelParts) {
    const a = new THREE.Vector3(0, 1, 0).applyQuaternion(quatOf(w));
    axleSum.add(axleSum.dot(a) < 0 ? a.negate() : a);
  }
  axleSum.y = 0;
  const forward = axleSum.lengthSq() > 1e-6 ? new THREE.Vector3(-axleSum.z, 0, axleSum.x).normalize() : new THREE.Vector3(1, 0, 0);
  if (forward.x < -1e-6 || (Math.abs(forward.x) < 1e-6 && forward.z < 0)) forward.negate();
  const left = new THREE.Vector3(0, 1, 0).cross(forward).normalize(); // up × forward: the vehicle's left

  for (const { w, hosts, mustHost } of pending) {
    // the solid it touches carries it (in an assembly, the assembly does even if it does not touch)
    const wbox = bounds(w).expandByScalar(1.5);
    const host = hosts.find((s) => s.parts.some((p) => bounds(p).intersectsBox(wbox))) ?? (mustHost ? hosts[0] : undefined);
    const wb = makeBody([w], 'Wheel', true, false, host ? host.body.unit : ++unitSeq);
    if (!wb) continue;
    if (!host) continue; // a loose wheel just rolls on its own
    const centre = centreOf(w).multiplyScalar(MM);
    const axle = new THREE.Vector3(0, 1, 0).applyQuaternion(quatOf(w)).normalize();
    const radius = (Math.max(w.size.x, w.size.z) / 2) * MM;
    const hostPos = host.body.rb.translation();
    const a1 = { x: centre.x - hostPos.x, y: centre.y - hostPos.y, z: centre.z - hostPos.z };
    const joint = world.createImpulseJoint(RAPIER.JointData.revolute(a1, { x: 0, y: 0, z: 0 }, { x: axle.x, y: axle.y, z: axle.z }), host.body.rb, wb.rb, true) as RAPIER.RevoluteImpulseJoint;
    joint.setContactsEnabled(false);
    // turning about +axle rolls the wheel along axle × up
    const rollDir = axle.clone().cross(new THREE.Vector3(0, 1, 0));
    const side = new THREE.Vector3(centre.x - hostPos.x, 0, centre.z - hostPos.z).dot(left) >= 0 ? 1 : -1;
    wheels.push({ body: wb, joint, sign: rollDir.dot(forward) >= 0 ? 1 : -1, side, radius });
    wb.rb.collider(0)?.setFriction(1.6);
  }

  function kindName(s: Shape) {
    const n: Record<string, string> = { box: 'Box', cylinder: 'Cylinder', sphere: 'Sphere', cone: 'Cone', pyramid: 'Pyramid', roof: 'Roof', wedge: 'Wedge', torus: 'Ring', tube: 'Tube', halfsphere: 'Dome', star: 'Star', heart: 'Heart', text: 'Text', group: 'Group' };
    return n[s.kind] ?? 'Part';
  }

  // where everything started, for Reset
  const start = bodies.map((b) => ({ t: { ...b.rb.translation() }, r: { ...b.rb.rotation() } }));
  const designBox = new THREE.Box3();
  for (const p of topShapes) designBox.union(bounds(p));
  const designSize = designBox.getSize(new THREE.Vector3());

  /* ── obstacles ── */
  let obstacleCount = 0;
  function aheadOfDesign(dist: number) {
    const c = designCentre();
    return c.add(forward.clone().multiplyScalar(dist));
  }
  function addObstacle(kind: 'ramp' | 'bump' | 'wall' | 'blocks') {
    const at = aheadOfDesign(Math.max(designSize.x, designSize.z) * 1.4 + 60 + obstacleCount * 150);
    const yawDeg = (Math.atan2(-forward.z, forward.x) * 180) / Math.PI;
    obstacleCount++;
    const base = { hole: false, params: {}, flip: { x: false, y: false, z: false } };
    if (kind === 'ramp') {
      // a wedge rising away from the design
      makeBody([{ ...base, id: `ob${obstacleCount}`, kind: 'wedge', color: '#f39c34', pos: { x: at.x, y: 0, z: at.z }, size: { x: 120, y: 30, z: Math.max(90, designSize.z * 1.6) }, rot: { x: 0, y: yawDeg + 180, z: 0 } }], 'Ramp', false, true);
    } else if (kind === 'bump') {
      // a log lying across the way, half sunk into the floor (a turned shape's centre is pos.y + length / 2)
      const L = Math.max(120, Math.max(designSize.x, designSize.z) * 2);
      makeBody([{ ...base, id: `ob${obstacleCount}`, kind: 'cylinder', color: '#f7d23e', pos: { x: at.x, y: 3 - L / 2, z: at.z }, size: { x: 24, y: L, z: 24 }, rot: { x: 90, y: yawDeg, z: 0 } }], 'Bump', false, true);
    } else if (kind === 'wall') {
      makeBody([{ ...base, id: `ob${obstacleCount}`, kind: 'box', color: '#8b939b', pos: { x: at.x, y: 0, z: at.z }, size: { x: 12, y: 40, z: Math.max(160, designSize.z * 2.5) }, rot: { x: 0, y: yawDeg, z: 0 } }], 'Wall', false, true);
    } else {
      for (let i = 0; i < 3; i++) for (let j = 0; j < 2 - (i === 2 ? 1 : 0); j++) {
        makeBody([{ ...base, id: `ob${obstacleCount}-${i}-${j}`, kind: 'box', color: ['#3c8de0', '#5bba47', '#ee6fa8'][i]!, pos: { x: at.x + j * 24 - 12 + (i === 2 ? 12 : 0), y: i * 20, z: at.z }, size: { x: 20, y: 20, z: 20 }, rot: { x: 0, y: yawDeg, z: 0 } }], 'Block', false);
      }
    }
  }
  function clearObstacles() {
    for (let i = bodies.length - 1; i >= 0; i--) {
      const b = bodies[i]!;
      if (b.design) continue;
      world.removeRigidBody(b.rb);
      scene.remove(b.obj);
      bodies.splice(i, 1);
    }
    if (picked && !bodies.includes(picked)) picked = null;
    obstacleCount = 0;
  }

  function designCentre() {
    const c = new THREE.Vector3();
    let n = 0;
    for (const b of bodies) {
      if (!b.design) continue;
      const t = b.rb.translation();
      c.add(new THREE.Vector3(t.x, t.y, t.z));
      n++;
    }
    return n ? c.multiplyScalar(1 / n / MM) : new THREE.Vector3();
  }

  /* ── DOM ── */
  const canvas = document.createElement('canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.setScissorTest(true);
  const label = (title: string, note: string) => h('div', { class: 'sim-label' }, h('b', {}, title), h('span', {}, note));
  const cells = {
    persp: h('div', { class: 'sim-cell sim-3d' }, label('3D view', 'Right-drag to turn · middle-drag or Shift to pan · scroll to zoom')),
    top: h('div', { class: 'sim-cell sim-flat' }, label('Top view', 'Looking straight down')),
    front: h('div', { class: 'sim-cell sim-flat' }, label('Front view', 'Looking from the front (along −Z)')),
    side: h('div', { class: 'sim-cell sim-flat' }, label('Side view', 'Looking from the right side (along −X)')),
  };
  const grid4 = h('div', { class: 'sim-grid one' }, cells.persp, cells.top, cells.front, cells.side);
  const stage = h('div', { class: 'sim-stage' }, canvas, grid4);

  const btn = (text: string, title: string, cls = 'btn') => h('button', { class: cls, type: 'button', title }, text) as HTMLButtonElement;
  const sel = (label: string, items: [string, string][], value: string) => {
    const s = h('select', { 'aria-label': label }) as HTMLSelectElement;
    for (const [v, t] of items) s.append(h('option', { value: v }, t));
    s.value = value;
    return s;
  };
  const range = (labelText: string, min: number, max: number, step: number, value: number) => h('input', { type: 'range', min: String(min), max: String(max), step: String(step), value: String(value), 'aria-label': labelText }) as HTMLInputElement;

  // row 1: time and world
  const playBtn = btn('Pause', 'Pause or play (P)', 'btn primary');
  const stepBtn = btn('Step', 'Move time on by one frame');
  const resetBtn = btn('Reset', 'Put everything back where it started (R)');
  const timeSel = sel('Time', [['1', 'Real time'], ['0.5', 'Slow ×½'], ['0.25', 'Slow ×¼'], ['0.1', 'Slow ×⅒']], '1');
  const gravSel = sel('Gravity', [['1', 'Earth gravity'], ['0.165', 'Moon gravity'], ['0', 'No gravity']], '1');
  const grip = range('Floor grip', 0, 1.5, 0.05, 0.8);
  const marksSel = sel('Floor markings', [['none', 'No markings'], ['circle', 'Circle track'], ['rectangle', 'Rectangle track'], ['stadium', 'Racetrack']], 'none');
  const viewsBtn = btn('4 views', 'Show the top, front and side views as well');
  const glueBox = h('input', { type: 'checkbox', 'aria-label': 'Glue touching loose parts' }) as HTMLInputElement;
  glueBox.checked = glue;
  const glueLabel = h('label', { title: 'On: loose parts that touch are stuck together. Off: every loose part moves on its own. Parts you joined with Assemble always move together.' }, glueBox, ' Glue touching parts');
  const closeBtn = btn('Back to building', 'Close the simulation (Esc)');
  // row 2: views
  const views = (['Iso', 'Top', 'Front', 'Side', 'Follow'] as const).map((v) => btn(v, v === 'Follow' ? 'Keep the camera on the picked object' : `Look from ${v === 'Iso' ? 'an angle' : `the ${v.toLowerCase()}`}`, 'btn small'));
  // row 3: make it move
  const power = range('Motor speed', 1, 40, 1, 14);
  const pushBtns = (['+X', '−X', '+Y', '−Y', '+Z', '−Z'] as const).map((d) => btn(d, `Push the picked object along ${d}`, 'btn small'));
  const spinBtn = btn('Spin ⟲', 'Spin the picked object about the up axis', 'btn small');
  const obstacleBtns = (['ramp', 'bump', 'wall', 'blocks'] as const).map((k) => {
    const b = btn(k === 'blocks' ? '+ Blocks' : `+ ${k[0]!.toUpperCase()}${k.slice(1)}`, `Drop a ${k} in front of your design`, 'btn small');
    b.addEventListener('click', () => addObstacle(k));
    return b;
  });
  const clearBtn = btn('Clear obstacles', 'Remove everything you dropped in', 'btn small');
  const info = h('span', { class: 'sim-info' });
  const pickInfo = h('span', { class: 'sim-pick' });

  const bar = h(
    'div',
    { class: 'sim-bar' },
    h('div', { class: 'sim-row' }, h('b', { class: 'sim-title' }, 'Simulate'), playBtn, stepBtn, resetBtn, timeSel, gravSel, h('label', {}, 'Floor grip ', grip), marksSel, glueLabel, viewsBtn, h('span', { class: 'sim-spacer' }), closeBtn),
    h(
      'div',
      { class: 'sim-row' },
      h('span', { class: 'sim-group' }, h('span', { class: 'sim-k' }, 'Camera'), ...views),
      h('span', { class: 'sim-group' }, h('span', { class: 'sim-k' }, 'Drive'), h('span', { class: 'sim-keys' }, 'W A S D · Space brakes'), h('label', {}, 'Motor ', power)),
      h('span', { class: 'sim-group' }, h('span', { class: 'sim-k' }, 'Push picked'), ...pushBtns, spinBtn),
      h('span', { class: 'sim-group' }, h('span', { class: 'sim-k' }, 'Add'), ...obstacleBtns, clearBtn),
    ),
    h('div', { class: 'sim-row sim-status' }, info, pickInfo),
  );
  win.append(bar, stage);

  /* ── cameras ── */
  const persp = new THREE.PerspectiveCamera(35, 1, 1, 40000);
  const top = new THREE.OrthographicCamera(-1, 1, 1, -1, -20000, 20000);
  const front = new THREE.OrthographicCamera(-1, 1, 1, -1, -20000, 20000);
  const side = new THREE.OrthographicCamera(-1, 1, 1, -1, -20000, 20000);
  const controls = new OrbitControls(persp, canvas);
  controls.enableDamping = true;
  controls.mouseButtons = { LEFT: null as unknown as THREE.MOUSE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE };
  controls.screenSpacePanning = true;
  const reach = Math.max(designSize.x, designSize.y, designSize.z, 60);
  let tween: { p0: THREE.Vector3; p1: THREE.Vector3; t0: THREE.Vector3; t1: THREE.Vector3; k: number } | null = null;
  function viewFrom(dir: THREE.Vector3, dist = reach * 4.2) {
    const target = following && picked ? pos(picked) : designCentre().setY(designSize.y / 2);
    tween = { p0: persp.position.clone(), p1: target.clone().addScaledVector(dir.normalize(), dist), t0: controls.target.clone(), t1: target, k: 0 };
  }
  // start looking at the design from an angle, close enough to fill the view
  const startTarget = designBox.getCenter(new THREE.Vector3()).setY(designSize.y / 2);
  controls.target.copy(startTarget);
  persp.position.copy(startTarget).add(new THREE.Vector3(0.55, 0.5, 0.8).normalize().multiplyScalar(reach * 2.4 + 40));
  controls.update();

  /* ── state ── */
  let playing = true;
  let timeScale = 1;
  let picked: Body | null = null;
  let following = false;
  let fourViews = false;
  const keys = new Set<string>();
  let grab: { body: Body; local: THREE.Vector3; plane: THREE.Plane; target: THREE.Vector3 } | null = null;
  const pos = (b: Body) => {
    const t = b.rb.translation();
    return new THREE.Vector3(t.x, t.y, t.z).multiplyScalar(1 / MM);
  };

  /* ── picking and grabbing (left mouse) ── */
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function setRay(e: PointerEvent | MouseEvent) {
    const r = cells.persp.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, persp);
  }
  canvas.addEventListener(
    'pointerdown',
    (e) => {
      const r = cells.persp.getBoundingClientRect();
      const inPersp = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      controls.mouseButtons.LEFT = null as unknown as THREE.MOUSE;
      if (e.button !== 0 || !inPersp) return;
      setRay(e);
      const hit = ray.intersectObjects(pickables, false)[0];
      const body = hit && bodyOfMesh.get(hit.object);
      if (!hit || !body) {
        controls.mouseButtons.LEFT = THREE.MOUSE.ROTATE; // left-drag on empty space orbits, as in a CAD program
        return;
      }
      picked = body;
      if (body.rb.isFixed()) return;
      // hold the point that was clicked, in the body's own frame
      const p = hit.point.clone().multiplyScalar(MM);
      const t = body.rb.translation();
      const q = body.rb.rotation();
      const local = p.clone().sub(new THREE.Vector3(t.x, t.y, t.z)).applyQuaternion(new THREE.Quaternion(q.x, q.y, q.z, q.w).invert());
      const normal = e.shiftKey ? persp.getWorldDirection(new THREE.Vector3()).setY(0).normalize().negate() : new THREE.Vector3(0, 1, 0);
      grab = { body, local, plane: new THREE.Plane().setFromNormalAndCoplanarPoint(normal, hit.point), target: hit.point.clone() };
      canvas.setPointerCapture(e.pointerId);
      e.stopImmediatePropagation();
      body.rb.wakeUp();
    },
    { capture: true },
  );
  canvas.addEventListener('pointermove', (e) => {
    if (!grab) return;
    setRay(e);
    const p = new THREE.Vector3();
    if (ray.ray.intersectPlane(grab.plane, p)) grab.target.copy(p);
  });
  const release = () => (grab = null);
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);

  /* ── forces ── */
  function stepForces(dt: number) {
    // drive: wheel motors; steering turns the left and right wheels at different speeds
    const throttle = (keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 1 : 0);
    const steer = (keys.has('a') || keys.has('arrowleft') ? 1 : 0) - (keys.has('d') || keys.has('arrowright') ? 1 : 0);
    const brake = keys.has(' ');
    const omega = Number(power.value); // rad/s
    for (const w of wheels) {
      const speed = brake ? 0 : omega * (throttle - steer * w.side * 0.7 * (throttle === 0 ? 1.4 : 1));
      const driving = throttle !== 0 || steer !== 0 || brake;
      w.joint.configureMotorVelocity(w.sign * speed, driving ? 2e5 : 0);
      if (driving) w.body.rb.wakeUp();
    }
    // grab: a stiff, damped spring from the held point to the mouse
    if (grab) {
      const rb = grab.body.rb;
      const t = rb.translation();
      const q = rb.rotation();
      const held = grab.local.clone().applyQuaternion(new THREE.Quaternion(q.x, q.y, q.z, q.w)).add(new THREE.Vector3(t.x, t.y, t.z));
      const target = grab.target.clone().multiplyScalar(MM);
      const v = rb.linvel();
      const m = rb.mass();
      const k = 60;
      const c = 2 * Math.sqrt(k);
      const f = target.sub(held).multiplyScalar(k).sub(new THREE.Vector3(v.x, v.y, v.z).multiplyScalar(c)).multiplyScalar(m * dt);
      f.y += m * G * Number(gravSel.value) * dt; // hold its weight while carrying it
      rb.applyImpulseAtPoint({ x: f.x, y: f.y, z: f.z }, { x: held.x, y: held.y, z: held.z }, true);
      const av = rb.angvel();
      rb.setAngvel({ x: av.x * 0.9, y: av.y * 0.9, z: av.z * 0.9 }, true);
    }
  }

  /** The picked object and everything joined to it: your whole design, or one loose obstacle. */
  const assembly = (b: Body) => bodies.filter((x) => x.unit === b.unit);
  const massOf = (list: Body[]) => list.reduce((m, x) => m + x.rb.mass(), 0);
  function centreOfMass(list: Body[]) {
    const c = new THREE.Vector3();
    for (const x of list) {
      const t = x.rb.translation();
      c.addScaledVector(new THREE.Vector3(t.x, t.y, t.z), x.rb.mass());
    }
    return c.multiplyScalar(1 / Math.max(1e-9, massOf(list)));
  }
  function push(dir: THREE.Vector3) {
    const b = picked;
    if (!b || b.rb.isFixed()) return flash('Pick an object first: click it in the 3D view.');
    // the same change of speed for every piece, so the whole thing moves together (about 1 m/s)
    const dv = dir.clone().multiplyScalar(dir.y > 0 ? 160 : 90);
    for (const x of assembly(b)) {
      const m = x.rb.mass();
      x.rb.applyImpulse({ x: dv.x * m, y: dv.y * m, z: dv.z * m }, true);
    }
  }
  function spin() {
    const b = picked;
    if (!b || b.rb.isFixed()) return flash('Pick an object first: click it in the 3D view.');
    // turn the whole thing about the up axis through its centre of mass, at about 4 rad/s
    const list = assembly(b);
    const c = centreOfMass(list);
    const w = new THREE.Vector3(0, 4, 0);
    for (const x of list) {
      const t = x.rb.translation();
      const dv = w.clone().cross(new THREE.Vector3(t.x, t.y, t.z).sub(c));
      const m = x.rb.mass();
      x.rb.applyImpulse({ x: dv.x * m, y: 0, z: dv.z * m }, true);
      const av = x.rb.angvel();
      x.rb.setAngvel({ x: av.x, y: av.y + w.y, z: av.z }, true);
    }
  }
  let flashTimer = 0;
  function flash(msg: string) {
    pickInfo.textContent = msg;
    flashTimer = performance.now() + 2500;
  }

  function reset() {
    clearObstacles();
    bodies.forEach((b, i) => {
      const s = start[i];
      if (!s) return;
      b.rb.setTranslation(s.t, true);
      b.rb.setRotation(s.r, true);
      b.rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
      b.rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
    });
    grab = null;
    syncMeshes();
  }

  /* ── floor markings ── */
  function buildMarks() {
    floorMarks.children.forEach((c) => (c as THREE.Mesh).geometry?.dispose());
    floorMarks.clear();
    if (marksSel.value === 'none') return;
    const t = makeTrack(marksSel.value as TrackKind, Math.max(400, Math.max(designSize.x, designSize.z) * 7));
    const half = Math.max(designSize.z, designSize.x) * 0.8;
    const pos: number[] = [];
    const idx: number[] = [];
    const n = t.pts.length;
    for (let i = 0; i < n; i++) {
      const a = t.pts[i]!;
      const d = t.pts[(i + 1) % n]!.clone().sub(t.pts[(i - 1 + n) % n]!).normalize();
      pos.push(a.x - d.y * half, 0.08, a.y + d.x * half, a.x + d.y * half, 0.08, a.y - d.x * half);
      const j = (i + 1) % n;
      idx.push(i * 2, j * 2, i * 2 + 1, i * 2 + 1, j * 2, j * 2 + 1);
    }
    const road = new THREE.BufferGeometry();
    road.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    road.setIndex(idx);
    road.computeVertexNormals();
    // put the start line under the design
    const c = designCentre();
    const off = new THREE.Vector3(c.x - t.pts[0]!.x, 0, c.z - t.pts[0]!.y);
    const mesh = new THREE.Mesh(road, new THREE.MeshStandardMaterial({ color: dark ? 0x2b3442 : 0x5f6b78, roughness: 0.95, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 }));
    const line = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(t.pts.map((p) => new THREE.Vector3(p.x, 0.2, p.y))), new THREE.LineDashedMaterial({ color: 0xffffff, dashSize: 8, gapSize: 8 }));
    line.computeLineDistances();
    floorMarks.add(mesh, line);
    floorMarks.position.copy(off);
  }

  /* ── render ── */
  function syncMeshes() {
    for (const b of bodies) {
      const t = b.rb.translation();
      const q = b.rb.rotation();
      b.obj.position.set(t.x / MM, t.y / MM, t.z / MM);
      b.obj.quaternion.set(q.x, q.y, q.z, q.w);
    }
  }
  const selBox = new THREE.BoxHelper(new THREE.Object3D(), new THREE.Color(css('--accent') || '#1a6ae0'));
  scene.add(selBox);

  function ortho(cam: THREE.OrthographicCamera, w: number, hgt: number, aspect: number, centre: THREE.Vector3, axes: 'xz' | 'xy' | 'zy') {
    let hw = w / 2;
    let hh = hgt / 2;
    if (hw / hh > aspect) hh = hw / aspect;
    else hw = hh * aspect;
    cam.left = -hw;
    cam.right = hw;
    cam.top = hh;
    cam.bottom = -hh;
    if (axes === 'xz') {
      cam.position.set(centre.x, 5000, centre.z);
      cam.up.set(0, 0, -1);
    } else if (axes === 'xy') {
      cam.position.set(centre.x, centre.y, 5000);
      cam.up.set(0, 1, 0);
    } else {
      cam.position.set(5000, centre.y, centre.z);
      cam.up.set(0, 1, 0);
    }
    cam.lookAt(axes === 'xz' ? new THREE.Vector3(centre.x, 0, centre.z) : centre);
    cam.updateProjectionMatrix();
  }

  const clear = new THREE.Color(css('--ws-bg-bottom') || (dark ? '#091322' : '#e4eefb'));
  let raf = 0;
  let last = performance.now();
  let acc = 0;
  const STEP = 1 / 120;
  let stepOnce = false;
  function frame(now: number) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (playing || stepOnce) {
      acc += stepOnce ? STEP : dt * timeScale;
      stepOnce = false;
      let n = 0;
      while (acc >= STEP && n < 12) {
        world.timestep = STEP;
        stepForces(STEP);
        world.step();
        acc -= STEP;
        n++;
      }
    }
    syncMeshes();
    if (tween) {
      tween.k = Math.min(1, tween.k + 0.08);
      const e = 1 - (1 - tween.k) ** 3;
      persp.position.lerpVectors(tween.p0, tween.p1, e);
      controls.target.lerpVectors(tween.t0, tween.t1, e);
      if (tween.k >= 1) tween = null;
    } else if (following && picked) {
      const p = pos(picked);
      const d = p.clone().sub(controls.target);
      controls.target.add(d);
      persp.position.add(d);
    }
    controls.update();
    if (picked) {
      selBox.setFromObject(picked.obj);
      selBox.visible = true;
    } else selBox.visible = false;

    const base = stage.getBoundingClientRect();
    renderer.setSize(base.width, base.height, false);
    const c = designCentre();
    const span = Math.max(reach * 6, 500);
    const list = fourViews ? ([[persp, cells.persp], [top, cells.top], [front, cells.front], [side, cells.side]] as const) : ([[persp, cells.persp]] as const);
    for (const [cam, el] of list) {
      const r = el.getBoundingClientRect();
      const x = r.left - base.left;
      const y = base.bottom - r.bottom;
      if (r.width < 2 || r.height < 2) continue;
      const aspect = r.width / r.height;
      if (cam === persp) {
        persp.aspect = aspect;
        persp.updateProjectionMatrix();
      } else if (cam === top) ortho(top, span, span, aspect, c, 'xz');
      else ortho(cam as THREE.OrthographicCamera, span, span * 0.45, aspect, new THREE.Vector3(c.x, span * 0.15, c.z), cam === front ? 'xy' : 'zy');
      grid.visible = cam === persp || cam === top;
      renderer.setViewport(x, y, r.width, r.height);
      renderer.setScissor(x, y, r.width, r.height);
      renderer.setClearColor(clear, 1);
      renderer.render(scene, cam);
    }
    paintInfo();
  }

  function paintInfo() {
    const mine = bodies.filter((b) => b.design);
    const mass = mine.reduce((s, b) => s + b.rb.mass(), 0);
    const units = new Set(mine.map((b) => b.unit)).size;
    const parts = `${assemblies.length ? `${assemblies.length} assembl${assemblies.length === 1 ? 'y' : 'ies'} · ` : ''}${units} moving thing${units === 1 ? '' : 's'}`;
    info.textContent = `${parts} · ${wheels.length ? `${wheels.length} driven wheel${wheels.length === 1 ? '' : 's'}` : 'no wheels: push or grab things to move them'} · total mass ${mass.toFixed(1)} g${playing ? '' : ' · paused'}`;
    if (performance.now() < flashTimer) return;
    if (!picked) {
      pickInfo.textContent = 'Click an object to pick it. Drag it to pull it along the floor; hold Shift to lift.';
      return;
    }
    const list = assembly(picked);
    const main = list.reduce((a, x) => (x.rb.mass() > a.rb.mass() ? x : a), list[0]!);
    const v = main.rb.linvel();
    const p = centreOfMass(list).multiplyScalar(1 / MM);
    const what = picked.design ? (list.length > 1 ? `your design (you clicked a ${picked.name.toLowerCase()})` : 'your design') : picked.name;
    pickInfo.textContent = `Picked: ${what}${picked.rb.isFixed() ? ' (fixed)' : ''} · ${massOf(list).toFixed(1)} g · speed ${Math.round(Math.hypot(v.x, v.y, v.z) / MM)} mm/s · centre at x ${Math.round(p.x)}, y ${Math.round(p.y)}, z ${Math.round(p.z)} mm`;
  }

  /* ── wiring ── */
  const paintPlay = () => (playBtn.textContent = playing ? 'Pause' : 'Play');
  playBtn.addEventListener('click', () => {
    playing = !playing;
    paintPlay();
  });
  stepBtn.addEventListener('click', () => {
    playing = false;
    stepOnce = true;
    paintPlay();
  });
  resetBtn.addEventListener('click', reset);
  timeSel.addEventListener('change', () => (timeScale = Number(timeSel.value)));
  gravSel.addEventListener('change', () => {
    world.gravity = { x: 0, y: -G * Number(gravSel.value), z: 0 };
    bodies.forEach((b) => b.rb.wakeUp());
  });
  grip.addEventListener('input', () => groundCollider.setFriction(Number(grip.value)));
  marksSel.addEventListener('change', buildMarks);
  viewsBtn.addEventListener('click', () => {
    fourViews = !fourViews;
    grid4.classList.toggle('one', !fourViews);
    viewsBtn.textContent = fourViews ? '1 view' : '4 views';
  });
  const dirs: Record<string, THREE.Vector3> = { Iso: new THREE.Vector3(0.8, 0.7, 1), Top: new THREE.Vector3(0, 1, 0.0001), Front: new THREE.Vector3(0, 0.12, 1), Side: new THREE.Vector3(1, 0.12, 0) };
  views.forEach((b) =>
    b.addEventListener('click', () => {
      const v = b.textContent!;
      if (v === 'Follow') {
        following = !following;
        b.setAttribute('aria-pressed', String(following));
        if (following && !picked) flash('Pick an object for the camera to follow.');
        return;
      }
      viewFrom(dirs[v]!.clone());
    }),
  );
  const unit: Record<string, THREE.Vector3> = { '+X': new THREE.Vector3(1, 0, 0), '−X': new THREE.Vector3(-1, 0, 0), '+Y': new THREE.Vector3(0, 1, 0), '−Y': new THREE.Vector3(0, -1, 0), '+Z': new THREE.Vector3(0, 0, 1), '−Z': new THREE.Vector3(0, 0, -1) };
  pushBtns.forEach((b) => b.addEventListener('click', () => push(unit[b.textContent!]!)));
  spinBtn.addEventListener('click', spin);
  clearBtn.addEventListener('click', clearObstacles);
  closeBtn.addEventListener('click', () => close());
  glueBox.addEventListener('change', () => {
    if (!opts.onRebuild) return;
    const on = glueBox.checked;
    close();
    opts.onRebuild(on);
  });
  const onKeyDown = (e: KeyboardEvent) => {
    if (['INPUT', 'SELECT', 'TEXTAREA'].includes((e.target as HTMLElement).tagName)) return;
    const k = e.key.toLowerCase();
    if (k === 'escape') return close();
    if (k === 'p') return playBtn.click();
    if (k === 'r' && !e.ctrlKey && !e.metaKey) return reset();
    if (['w', 'a', 's', 'd', ' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
      e.preventDefault();
      keys.add(k);
    }
  };
  const onKeyUp = (e: KeyboardEvent) => keys.delete(e.key.toLowerCase());
  const onBlur = () => keys.clear();
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);

  syncMeshes();
  raf = requestAnimationFrame(frame);
  closeBtn.focus();

  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    cancelAnimationFrame(raf);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onBlur);
    controls.dispose();
    world.free();
    floorMarks.children.forEach((c) => (c as THREE.Mesh).geometry?.dispose());
    mats.forEach((m) => m.dispose());
    scene.traverse((o) => {
      const l = o as THREE.LineSegments;
      if (l.isLineSegments) l.geometry.dispose();
    });
    renderer.dispose();
    renderer.forceContextLoss();
    win.remove();
    opts.onClose?.();
  }
  return { close };
}
