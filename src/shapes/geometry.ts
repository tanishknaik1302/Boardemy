/**
 * Geometry for the 3D Designs workspace.
 *
 * Every shape kind is built once as a "unit geometry": x and z in [-0.5, 0.5], y in [0, 1], only
 * position + normal attributes, non-indexed. The mesh is that geometry scaled by `size`, rotated
 * about the shape centre and moved to `pos` (see worldMatrix). Groups are CSG results baked into
 * the same unit box, so a group behaves like any other shape.
 *
 * Two engines do the solid maths for groups. Manifold (csg-manifold.ts, WebAssembly) is the main one:
 * once it has loaded, the app plugs it in with setGroupBaker(). three-bvh-csg (bakeGroupBvh below) is
 * kept only as the fallback for when Manifold cannot load or fails on one group.
 */
import * as THREE from 'three';
import { Brush, Evaluator, ADDITION, SUBTRACTION } from 'three-bvh-csg';
import { FontLoader, type Font } from 'three/examples/jsm/loaders/FontLoader.js';
import { TextGeometry } from 'three/examples/jsm/geometries/TextGeometry.js';
import fontJson from 'three/examples/fonts/helvetiker_bold.typeface.json';
import type { Shape, ShapeKind, Vec3 } from './types';

/* ───────────────────────── helpers ───────────────────────── */

const DEG = Math.PI / 180;
const round = (n: number, d = 3) => Math.round(n * 10 ** d) / 10 ** d;
const clampInt = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(n)));
export const textOf = (t?: string) => (t && t.trim() ? t.slice(0, 24) : 'Hi');
export const newId = () => Math.random().toString(36).slice(2, 10);

let font: Font | null = null;
export function getFont(): Font {
  font ??= new FontLoader().parse(fontJson as never);
  return font;
}

function textGeo(text?: string): THREE.BufferGeometry {
  return new TextGeometry(textOf(text), { font: getFont(), size: 1, depth: 0.35, curveSegments: 6, bevelEnabled: false });
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
/** True when the triangle starting at vertex i has (almost) no area. */
function degenerate(p: THREE.BufferAttribute, i: number): boolean {
  _a.fromBufferAttribute(p, i);
  _b.fromBufferAttribute(p, i + 1).sub(_a);
  _c.fromBufferAttribute(p, i + 2).sub(_a);
  return _b.cross(_c).lengthSq() < 1e-14;
}

/** Strip uv, make non-indexed, drop zero-area triangles (poles of lathes confuse CSG). */
function clean(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const src = geo.index ? geo.toNonIndexed() : geo;
  const pos = src.getAttribute('position') as THREE.BufferAttribute;
  if (!src.getAttribute('normal')) src.computeVertexNormals();
  const nor = src.getAttribute('normal') as THREE.BufferAttribute;
  const outP: number[] = [];
  const outN: number[] = [];
  for (let i = 0; i + 2 < pos.count; i += 3) {
    if (degenerate(pos, i)) continue;
    for (let k = 0; k < 3; k++) {
      outP.push(pos.getX(i + k), pos.getY(i + k), pos.getZ(i + k));
      outN.push(nor.getX(i + k), nor.getY(i + k), nor.getZ(i + k));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(outP, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(outN, 3));
  if (src !== geo) src.dispose();
  geo.dispose();
  return g;
}

/** Centre in XZ, rest on y = 0, and scale every axis to extent 1. */
function normalizeToUnit(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  const ex = bb.max.x - bb.min.x;
  const ey = bb.max.y - bb.min.y;
  const ez = bb.max.z - bb.min.z;
  const m = new THREE.Matrix4()
    .makeScale(ex > 1e-6 ? 1 / ex : 1, ey > 1e-6 ? 1 / ey : 1, ez > 1e-6 ? 1 / ez : 1)
    .multiply(new THREE.Matrix4().makeTranslation(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2));
  geo.applyMatrix4(m);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

function extrudeFlat(shape: THREE.Shape, depth: number, curveSegments = 12): THREE.BufferGeometry {
  return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments });
}

/* ───────────────────────── primitive builders ───────────────────────── */

function rawGeometry(s: Shape): THREE.BufferGeometry {
  const p = s.params;
  switch (s.kind) {
    case 'cylinder':
      return new THREE.CylinderGeometry(0.5, 0.5, 1, clampInt(p.sides ?? 32, 3, 64));
    case 'cone':
      return new THREE.CylinderGeometry(0, 0.5, 1, clampInt(p.sides ?? 32, 3, 64));
    case 'sphere':
      return new THREE.SphereGeometry(0.5, 32, 20);
    case 'halfsphere': {
      const pts = [new THREE.Vector2(0, 0), new THREE.Vector2(0.5, 0)];
      for (let i = 1; i <= 12; i++) {
        const a = (i / 12) * (Math.PI / 2);
        pts.push(new THREE.Vector2(0.5 * Math.cos(a), 0.5 * Math.sin(a)));
      }
      return new THREE.LatheGeometry(pts, 32);
    }
    case 'pyramid': {
      const g = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1, false);
      g.rotateY(Math.PI / 4);
      return g;
    }
    case 'roof': {
      const sh = new THREE.Shape();
      sh.moveTo(0, 0);
      sh.lineTo(1, 0);
      sh.lineTo(0.5, 1);
      sh.closePath();
      return extrudeFlat(sh, 1);
    }
    case 'wedge': {
      const sh = new THREE.Shape();
      sh.moveTo(0, 0);
      sh.lineTo(1, 0);
      sh.lineTo(0, 1);
      sh.closePath();
      return extrudeFlat(sh, 1);
    }
    case 'torus': {
      const t = Math.min(0.6, Math.max(0.08, p.thickness ?? 0.25));
      const g = new THREE.TorusGeometry(0.5 - t / 2, t / 2, 16, 48);
      g.rotateX(Math.PI / 2);
      return g;
    }
    case 'tube': {
      const wall = Math.min(0.9, Math.max(0.05, p.wall ?? 0.3));
      const ri = 0.5 * (1 - wall);
      const pts = [new THREE.Vector2(ri, 0), new THREE.Vector2(0.5, 0), new THREE.Vector2(0.5, 1), new THREE.Vector2(ri, 1), new THREE.Vector2(ri, 0)];
      return new THREE.LatheGeometry(pts, 40);
    }
    case 'star': {
      const n = clampInt(p.points ?? 5, 3, 12);
      const sh = new THREE.Shape();
      for (let i = 0; i < n * 2; i++) {
        const r = i % 2 === 0 ? 0.5 : 0.225;
        const a = Math.PI / 2 + (i / (n * 2)) * Math.PI * 2;
        const x = Math.cos(a) * r;
        const y = Math.sin(a) * r;
        if (i === 0) sh.moveTo(x, y);
        else sh.lineTo(x, y);
      }
      sh.closePath();
      const g = extrudeFlat(sh, 1);
      g.rotateX(-Math.PI / 2);
      return g;
    }
    case 'heart': {
      const sh = new THREE.Shape();
      sh.moveTo(5, 5);
      sh.bezierCurveTo(5, 5, 4, 0, 0, 0);
      sh.bezierCurveTo(-6, 0, -6, 7, -6, 7);
      sh.bezierCurveTo(-6, 11, -3, 15.4, 5, 19);
      sh.bezierCurveTo(12, 15.4, 16, 11, 16, 7);
      sh.bezierCurveTo(16, 7, 16, 0, 10, 0);
      sh.bezierCurveTo(7, 0, 5, 5, 5, 5);
      const g = extrudeFlat(sh, 8, 14);
      g.rotateX(-Math.PI / 2);
      return g;
    }
    case 'text': {
      const g = textGeo(p.text);
      g.rotateX(-Math.PI / 2);
      return g;
    }
    default:
      return new THREE.BoxGeometry(1, 1, 1);
  }
}

/** Width : letter-height ratio of a text, so a new text box keeps the letters undistorted. */
export function textAspect(text: string): number {
  const g = textGeo(text);
  g.computeBoundingBox();
  const bb = g.boundingBox!;
  g.dispose();
  return (bb.max.x - bb.min.x) / Math.max(1e-6, bb.max.y - bb.min.y);
}

/** Default size (mm) for a freshly added shape. */
export function defaultSize(kind: ShapeKind, text?: string): Vec3 {
  switch (kind) {
    case 'torus':
      return { x: 20, y: 6, z: 20 };
    case 'text':
      return { x: round(Math.min(120, 12 * textAspect(text ?? 'Hi')), 1), y: 6, z: 12 };
    case 'star':
    case 'heart':
      return { x: 20, y: 8, z: 20 };
    case 'halfsphere':
      return { x: 20, y: 10, z: 20 };
    default:
      return { x: 20, y: 20, z: 20 };
  }
}

/* ───────────────────────── signatures and cache ───────────────────────── */

function hash(str: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

function childKey(c: Shape): string {
  const v = (a: Vec3) => `${round(a.x)},${round(a.y)},${round(a.z)}`;
  const own = `${c.kind}|${v(c.pos)}|${v(c.size)}|${v(c.rot)}|${c.hole ? 1 : 0}|${c.color}|${c.multicolor ? 1 : 0}|${geoSig(c)}`;
  return c.children ? `${own}[${c.children.map(childKey).join(';')}]` : own;
}

const noFlip = { x: false, y: false, z: false };

/** Changes whenever the unit geometry of the shape would change (not for position, size, rotation or colour). */
export function geoSig(s: Shape): string {
  const f = `${s.flip.x ? 'x' : ''}${s.flip.y ? 'y' : ''}${s.flip.z ? 'z' : ''}`;
  const p = s.params;
  switch (s.kind) {
    case 'cylinder':
    case 'cone':
      return `${s.kind}|${p.sides ?? 32}|${f}`;
    case 'text':
      return `text|${textOf(p.text)}|${f}`;
    case 'tube':
      return `tube|${p.wall ?? 0.3}|${f}`;
    case 'torus':
      return `torus|${p.thickness ?? 0.25}|${f}`;
    case 'star':
      return `star|${p.points ?? 5}|${f}`;
    case 'group':
      return `group|${hash((s.children ?? []).map(childKey).join(';'))}|${f}`;
    default:
      return `${s.kind}|${f}`;
  }
}

const baseCache = new Map<string, THREE.BufferGeometry>();
const unitCache = new Map<string, THREE.BufferGeometry>();
const bakeCache = new Map<string, BakeResult | null>();

function remember<T>(map: Map<string, T>, key: string, value: T, limit = 400) {
  if (map.size >= limit) {
    const first = map.keys().next().value;
    if (first !== undefined) {
      const old = map.get(first) as unknown as { geometry?: THREE.BufferGeometry; dispose?: () => void } | null;
      map.delete(first);
      old?.dispose?.();
      old?.geometry?.dispose();
    }
  }
  map.set(key, value);
}

/** Mirror a unit geometry on the given axes, keeping triangle winding (and so the faces) outward. */
function applyFlip(geo: THREE.BufferGeometry, flip: Shape['flip']): THREE.BufferGeometry {
  if (!flip.x && !flip.y && !flip.z) return geo;
  const g = geo.clone();
  const m = new THREE.Matrix4().makeScale(flip.x ? -1 : 1, flip.y ? -1 : 1, flip.z ? -1 : 1);
  if (flip.y) m.premultiply(new THREE.Matrix4().makeTranslation(0, 1, 0));
  g.applyMatrix4(m);
  if ((Number(flip.x) + Number(flip.y) + Number(flip.z)) % 2 === 1) {
    for (const name of ['position', 'normal'] as const) {
      const a = g.getAttribute(name) as THREE.BufferAttribute;
      for (let i = 0; i + 2 < a.count; i += 3) {
        const x = a.getX(i + 1);
        const y = a.getY(i + 1);
        const z = a.getZ(i + 1);
        a.setXYZ(i + 1, a.getX(i + 2), a.getY(i + 2), a.getZ(i + 2));
        a.setXYZ(i + 2, x, y, z);
      }
      a.needsUpdate = true;
    }
    // vertex order changed inside every triangle, so the material groups (whole triangles) stay valid
  }
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

/** The cached unit geometry for a shape. Never mutate the result; clone it first. */
export function unitGeometry(s: Shape): THREE.BufferGeometry {
  const sig = geoSig(s);
  const hit = unitCache.get(sig);
  if (hit) return hit;
  const plain: Shape = { ...s, flip: noFlip };
  const baseSig = geoSig(plain);
  let base = baseCache.get(baseSig);
  if (!base) {
    if (s.kind === 'group') {
      const r = bakeCached(plain);
      base = r ? r.geometry : emptyGeometry();
    } else {
      base = normalizeToUnit(clean(rawGeometry(s)));
    }
    remember(baseCache, baseSig, base);
  }
  const out = applyFlip(base, s.flip);
  if (out === base) return out;
  remember(unitCache, sig, out);
  return out;
}

function emptyGeometry(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([], 3));
  return g;
}

/* ───────────────────────── transforms ───────────────────────── */

/** M = T(pos.x, pos.y + h/2, pos.z) · R(YXZ) · T(0, -h/2, 0) · S(size): unit geometry to world. */
export function worldMatrix(s: Shape): THREE.Matrix4 {
  const h = s.size.y;
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(s.rot.x * DEG, s.rot.y * DEG, s.rot.z * DEG, 'YXZ'));
  return new THREE.Matrix4()
    .makeTranslation(s.pos.x, s.pos.y + h / 2, s.pos.z)
    .multiply(new THREE.Matrix4().makeRotationFromQuaternion(q))
    .multiply(new THREE.Matrix4().makeTranslation(0, -h / 2, 0))
    .multiply(new THREE.Matrix4().makeScale(s.size.x, s.size.y, s.size.z));
}

const UNIT_CORNERS: THREE.Vector3[] = [];
for (const x of [-0.5, 0.5]) for (const y of [0, 1]) for (const z of [-0.5, 0.5]) UNIT_CORNERS.push(new THREE.Vector3(x, y, z));

/** World axis-aligned box of a shape (from the corners of its unit box). */
export function bounds(s: Shape): THREE.Box3 {
  const m = worldMatrix(s);
  const box = new THREE.Box3();
  for (const c of UNIT_CORNERS) box.expandByPoint(c.clone().applyMatrix4(m));
  return box;
}

export function unionBounds(list: Shape[]): THREE.Box3 {
  const box = new THREE.Box3();
  for (const s of list) box.union(bounds(s));
  return box;
}

/* ───────────────────────── CSG: group and ungroup ───────────────────────── */

export interface BakeResult {
  /** Normalised to the unit box. */
  geometry: THREE.BufferGeometry;
  base: { min: Vec3; max: Vec3 };
  hole: boolean;
  /** Colour per material index used by geometry.groups (groups exist only when there are 2+ colours). */
  colors: string[];
}

const toV3 = (v: THREE.Vector3): Vec3 => ({ x: v.x, y: v.y, z: v.z });

function leafColors(s: Shape): string[] {
  if (s.kind === 'group' && s.multicolor && s.params.colors?.length) return s.params.colors;
  return [s.color];
}

function bakeCached(g: Shape): BakeResult | null {
  const sig = geoSig({ ...g, flip: noFlip });
  if (bakeCache.has(sig)) return bakeCache.get(sig) ?? null;
  const r = bakeGroup(g.children ?? []);
  remember(bakeCache, sig, r, 200);
  return r;
}

export type GroupBaker = (children: Shape[]) => BakeResult | null;
let mainBaker: GroupBaker | null = null;

/**
 * Plug in the main group engine (Manifold), or null to go back to three-bvh-csg. Cached group
 * geometry is dropped so groups are rebuilt by the new engine.
 */
export function setGroupBaker(fn: GroupBaker | null): void {
  mainBaker = fn;
  bakeCache.clear();
  unitCache.clear();
  baseCache.clear();
}

/**
 * Union all solids, then subtract all holes. Returns null when nothing is left. Uses Manifold when
 * it is plugged in, and three-bvh-csg when it is not (or when Manifold fails on this group).
 * Throws only if the fallback fails too (the caller shows a friendly message).
 */
export function bakeGroup(children: Shape[]): BakeResult | null {
  if (mainBaker) {
    try {
      return mainBaker(children);
    } catch (err) {
      console.warn('Manifold could not join this group, so three-bvh-csg was used instead.', err);
    }
  }
  return bakeGroupBvh(children);
}

/** three-bvh-csg version of bakeGroup (the fallback engine). Throws if the CSG library fails. */
export function bakeGroupBvh(children: Shape[]): BakeResult | null {
  if (children.length === 0) return null;
  const solids = children.filter((c) => !c.hole);
  const holes = children.filter((c) => c.hole);
  const allHoles = solids.length === 0;
  const parts = allHoles ? holes : solids;

  const colorList: string[] = [];
  for (const p of parts) for (const c of leafColors(p)) if (!colorList.includes(c)) colorList.push(c);
  const multi = !allHoles && colorList.length > 1;

  const mats = new Map<string, THREE.MeshBasicMaterial>();
  const matFor = (c: string) => {
    let m = mats.get(c);
    if (!m) mats.set(c, (m = new THREE.MeshBasicMaterial()));
    return m;
  };
  const holeMat = new THREE.MeshBasicMaterial();

  const brushOf = (c: Shape, isHole: boolean): Brush => {
    const geo = unitGeometry(c).clone();
    geo.applyMatrix4(worldMatrix(c));
    if (isHole && !allHoles) {
      // nudge holes a hair bigger so faces that touch the solid do not leave coplanar slivers
      geo.computeBoundingBox();
      const ctr = geo.boundingBox!.getCenter(new THREE.Vector3());
      geo.translate(-ctr.x, -ctr.y, -ctr.z);
      geo.scale(1.0005, 1.0005, 1.0005);
      geo.translate(ctr.x, ctr.y, ctr.z);
    }
    let material: THREE.Material | THREE.Material[];
    if (isHole && !allHoles) material = holeMat;
    else if (c.kind === 'group' && c.multicolor && c.params.colors?.length) material = c.params.colors.map(matFor);
    else material = matFor(c.color);
    const b = new Brush(geo, material);
    b.updateMatrixWorld();
    return b;
  };

  const ev = new Evaluator();
  ev.attributes = ['position', 'normal'];
  ev.useGroups = multi;

  // Only parts whose volumes really overlap need a CSG union. Parts that merely touch (text resting
  // on a plate) or sit apart stay separate closed shells inside the group: slicers join them, and it
  // avoids CSG on touching coplanar faces, which is very slow. Each hole is cut only from the
  // clusters it actually reaches.
  const boxes = parts.map((p) => bounds(p));
  const holeBoxes = holes.map((h) => bounds(h));
  const overlaps = (a: THREE.Box3, b: THREE.Box3) => {
    const i = a.clone().intersect(b);
    return !i.isEmpty() && Math.min(i.max.x - i.min.x, i.max.y - i.min.y, i.max.z - i.min.z) > 0.01;
  };
  /** One part resting on top of the other (touching in height, overlapping in footprint). */
  const stacked = (a: THREE.Box3, b: THREE.Box3) => {
    const i = a.clone().expandByScalar(0.01).intersect(b.clone().expandByScalar(0.01));
    return !i.isEmpty() && i.max.x - i.min.x > 0.03 && i.max.z - i.min.z > 0.03 && i.max.y - i.min.y <= 0.03;
  };
  const triCount = (s: Shape) => unitGeometry(s).getAttribute('position').count / 3;
  const root = parts.map((_, i) => i);
  const find = (i: number): number => (root[i] === i ? i : (root[i] = find(root[i]!)));
  for (let i = 0; i < parts.length; i++) {
    for (let j = i + 1; j < parts.length; j++) {
      const bi = boxes[i]!, bj = boxes[j]!;
      if (overlaps(bi, bj)) root[find(i)] = find(j);
      else if (stacked(bi, bj) && triCount(parts[i]!) * triCount(parts[j]!) <= 20000) {
        // Small shapes resting on each other join exactly. Detailed ones (like text on a plate) stay
        // separate shells in the group: CSG on two touching flat faces with thousands of triangles
        // takes seconds, and slicers join touching shells anyway.
        root[find(i)] = find(j);
      }
    }
  }
  const clusters = new Map<number, number[]>();
  parts.forEach((_, i) => (clusters.get(find(i)) ?? clusters.set(find(i), []).get(find(i))!).push(i));

  const colourOf = (m: THREE.Material | undefined) => {
    for (const [c, mm] of mats) if (mm === m) return Math.max(0, colorList.indexOf(c));
    return 0; // faces cut by a hole take the first solid colour
  };
  const pos: number[] = [];
  const nor: number[] = [];
  const triColour: number[] = [];
  for (const members of clusters.values()) {
    const solidBrush = (k: number) => brushOf(parts[k]!, false);
    let acc: Brush = solidBrush(members[0]!);
    for (const k of members.slice(1)) acc = ev.evaluate(acc, solidBrush(k), ADDITION);
    if (!allHoles) {
      const cbox = members.reduce((b, k) => b.union(boxes[k]!), new THREE.Box3());
      holes.forEach((h, i) => {
        if (overlaps(cbox, holeBoxes[i]!)) acc = ev.evaluate(acc, brushOf(h, true), SUBTRACTION);
      });
    }
    const rg = acc.geometry;
    const rp = rg.getAttribute('position') as THREE.BufferAttribute | undefined;
    const rn = rg.getAttribute('normal') as THREE.BufferAttribute | undefined;
    if (!rp || !rn) continue;
    const drawn = rg.drawRange.count === Infinity ? rp.count : rg.drawRange.count;
    const count = Math.floor(Math.min(rp.count, drawn) / 3) * 3;
    const resMats = Array.isArray(acc.material) ? acc.material : [acc.material];
    const groups = rg.groups.length ? rg.groups : [{ start: 0, count, materialIndex: 0 }];
    for (const grp of groups) {
      const ci = colourOf(resMats[grp.materialIndex ?? 0]);
      const end = Math.min(count, grp.start + (Number.isFinite(grp.count) ? grp.count : count));
      for (let i = grp.start; i + 2 < end; i += 3) {
        if (degenerate(rp, i)) continue;
        for (let k = 0; k < 3; k++) {
          pos.push(rp.getX(i + k), rp.getY(i + k), rp.getZ(i + k));
          nor.push(rn.getX(i + k), rn.getY(i + k), rn.getZ(i + k));
        }
        triColour.push(ci);
      }
    }
  }
  const out = buildColoured(pos, nor, triColour, multi);
  if (!out) return null;

  out.computeBoundingBox();
  const bb = out.boundingBox!;
  if (!isFinite(bb.min.x)) return null;
  const base = { min: toV3(bb.min), max: toV3(bb.max) };
  normalizeToUnit(out);
  return { geometry: out, base, hole: allHoles, colors: allHoles ? [children[0]!.color] : colorList };
}

/** Triangles (with a colour index each) into one geometry; with colours, sorted into one group per colour. */
function buildColoured(pos: number[], nor: number[], triColour: number[], keepGroups: boolean): THREE.BufferGeometry | null {
  const tris = triColour.length;
  if (tris === 0) return null;
  const order = [...Array(tris).keys()];
  if (keepGroups) order.sort((a, b) => triColour[a]! - triColour[b]! || a - b);
  const P = new Float32Array(tris * 9);
  const N = new Float32Array(tris * 9);
  order.forEach((t, o) => {
    for (let k = 0; k < 9; k++) {
      P[o * 9 + k] = pos[t * 9 + k]!;
      N[o * 9 + k] = nor[t * 9 + k]!;
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  if (keepGroups) {
    let start = 0;
    for (let o = 1; o <= tris; o++) {
      if (o === tris || triColour[order[o]!] !== triColour[order[start]!]) {
        g.addGroup(start * 3, (o - start) * 3, triColour[order[start]!]!);
        start = o;
      }
    }
  }
  return g;
}

/** Group shapes (already in world coordinates) into one CSG shape. Returns null if nothing remains. */
export function makeGroup(children: Shape[]): Shape | null {
  const r = bakeGroup(children);
  if (!r) return null;
  const ex = r.base.max.x - r.base.min.x;
  const ez = r.base.max.z - r.base.min.z;
  return {
    id: newId(),
    kind: 'group',
    pos: { x: round((r.base.min.x + r.base.max.x) / 2), y: round(r.base.min.y), z: round((r.base.min.z + r.base.max.z) / 2) },
    size: { x: round(Math.max(ex, 0.01)), y: round(Math.max(r.base.max.y - r.base.min.y, 0.01)), z: round(Math.max(ez, 0.01)) },
    rot: { x: 0, y: 0, z: 0 },
    color: r.colors[0] ?? children[0]!.color,
    hole: r.hole,
    params: r.colors.length > 1 && !r.hole ? { colors: r.colors } : {},
    flip: { x: false, y: false, z: false },
    children: structuredClone(children),
    base: r.base,
    multicolor: r.colors.length > 1 && !r.hole,
  };
}

/**
 * Turn a group back into its children, carrying over any move / resize / rotation done since it was
 * grouped. Children are mapped by G · B⁻¹ · M (B maps the unit box onto the original group box), then
 * decomposed back into pos / size / rot. A group that was squashed after being rotated shears its
 * children; that case is only approximated.
 */
export function ungroup(g: Shape): Shape[] {
  if (!g.children || !g.base) return [];
  const ext = { x: g.base.max.x - g.base.min.x, y: g.base.max.y - g.base.min.y, z: g.base.max.z - g.base.min.z };
  const B = new THREE.Matrix4()
    .makeTranslation((g.base.min.x + g.base.max.x) / 2, g.base.min.y, (g.base.min.z + g.base.max.z) / 2)
    .multiply(new THREE.Matrix4().makeScale(Math.max(ext.x, 1e-6), Math.max(ext.y, 1e-6), Math.max(ext.z, 1e-6)));
  // a flipped group shows its geometry mirrored inside the unit box; fold that into the matrix
  const Fm = new THREE.Matrix4()
    .makeTranslation(0, 0.5, 0)
    .multiply(new THREE.Matrix4().makeScale(g.flip.x ? -1 : 1, g.flip.y ? -1 : 1, g.flip.z ? -1 : 1))
    .multiply(new THREE.Matrix4().makeTranslation(0, -0.5, 0));
  const lift = worldMatrix(g).multiply(Fm).multiply(B.invert());
  return g.children.map((c) => {
    const m = lift.clone().multiply(worldMatrix(c));
    const t = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const sc = new THREE.Vector3();
    m.decompose(t, q, sc);
    const size = { x: Math.abs(sc.x), y: Math.abs(sc.y), z: Math.abs(sc.z) };
    const e = new THREE.Euler().setFromQuaternion(q, 'YXZ');
    // the shape centre is the image of the unit-box point (0, 0.5, 0)
    const centre = new THREE.Vector3(0, 0.5, 0).applyMatrix4(m);
    const kid = structuredClone(c);
    if (sc.x < 0) kid.flip.x = !kid.flip.x; // a mirrored child: decompose reports the mirror as a negative X scale
    return {
      ...kid,
      pos: { x: round(centre.x, 2), y: round(centre.y - size.y / 2, 2), z: round(centre.z, 2) },
      size: { x: round(size.x, 2), y: round(size.y, 2), z: round(size.z, 2) },
      rot: { x: round(e.x / DEG, 2), y: round(e.y / DEG, 2), z: round(e.z / DEG, 2) },
    };
  });
}

/** All shapes with groups opened up (children are in world coordinates). Used by lessons. */
export function flatten(shapes: Shape[]): Shape[] {
  const out: Shape[] = [];
  const walk = (list: Shape[]) => {
    for (const s of list) {
      out.push(s);
      if (s.children) walk(s.children);
    }
  };
  walk(shapes);
  return out;
}

/** World-space triangles of a shape as a fresh non-indexed geometry (for export). */
export function worldGeometry(s: Shape): THREE.BufferGeometry {
  const g = unitGeometry(s).clone();
  g.applyMatrix4(worldMatrix(s));
  return g;
}
