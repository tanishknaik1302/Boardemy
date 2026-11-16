/**
 * The 3D Designs geometry rebuilt on Manifold (manifold-3d, Apache 2.0, github.com/elalish/manifold).
 *
 * Same job as geometry.ts + three-bvh-csg, done the Manifold way:
 *   - every shape kind is built with Manifold's own solids (cube, cylinder, sphere) or from a 2D
 *     outline (CrossSection) that is extruded or revolved, so each one is a closed solid from the start;
 *   - shapes are fitted into the same unit box (x, z in -0.5..0.5, y in 0..1) and placed with the same
 *     worldMatrix, so a design looks identical in both engines;
 *   - a group is a Manifold union of its solids minus its holes, and Manifold guarantees the result
 *     is watertight. Colours ride along as "original IDs" and come back per triangle.
 *
 * Manifold runs as WebAssembly. The .wasm bytes are bundled into the page, so call initManifold()
 * once (it is async) before anything else here.
 */
import * as THREE from 'three';
import ManifoldModule from 'manifold-3d/manifold';
import type { CrossSection, Manifold, ManifoldToplevel, Mat4, Vec2 } from 'manifold-3d/manifold';
import wasmBytes from 'manifold-3d/manifold.wasm';
import { getFont, textOf, worldMatrix, type BakeResult } from './geometry';
import type { Shape, Vec3 } from './types';

let wasm: ManifoldToplevel | null = null;
let loading: Promise<ManifoldToplevel> | null = null;

/** True once the WebAssembly is loaded and every function here can be called. */
export const manifoldReady = () => wasm !== null;

/** Loads the WebAssembly once (later calls share the same promise). */
export function initManifold(): Promise<ManifoldToplevel> {
  if (wasm) return Promise.resolve(wasm);
  loading ??= load().catch((err) => {
    loading = null; // allow a retry
    throw err;
  });
  return loading;
}

async function load(): Promise<ManifoldToplevel> {
  // If the WebAssembly cannot start, the loader would wait for ever: fail instead (also after 20 s),
  // so the app falls back to three-bvh-csg rather than leaving "Getting the shape tools ready…" up.
  let fail: (err: unknown) => void = () => {};
  const failed = new Promise<never>((_, reject) => (fail = reject));
  const timer = setTimeout(() => fail(new Error('Manifold took too long to start')), 20000);
  try {
    const mod = await Promise.race([
      ManifoldModule({
        // hand the bundled bytes to the loader instead of letting it fetch manifold.wasm
        instantiateWasm(imports: WebAssembly.Imports, done: (inst: WebAssembly.Instance, module: WebAssembly.Module) => void) {
          WebAssembly.instantiate(wasmBytes as Uint8Array<ArrayBuffer>, imports).then((r) => done(r.instance, r.module), fail);
          return {};
        },
      } as never),
      failed,
    ]);
    mod.setup();
    wasm = mod;
    return mod;
  } finally {
    clearTimeout(timer);
  }
}

function W(): ManifoldToplevel {
  if (!wasm) throw new Error('Call initManifold() first.');
  return wasm;
}

/* ───────────────────────── unit solids ───────────────────────── */

const clampInt = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(n)));

/** 2D outline of a THREE.Shape (with its holes) as Manifold polygons. */
function polygonsOf(shapes: THREE.Shape[], segments: number): Vec2[][] {
  const out: Vec2[][] = [];
  for (const s of shapes) {
    const { shape, holes } = s.extractPoints(segments);
    out.push(shape.map((p) => [p.x, p.y]));
    for (const h of holes) out.push(h.map((p) => [p.x, p.y]));
  }
  return out;
}

/**
 * Raw solid for a shape kind, before fitting into the unit box. Outlines are drawn in the XY plane
 * and extruded along Z; `upright` says whether that Z should become the world's up (Y).
 */
function rawSolid(s: Shape): { m: Manifold; upright: boolean } {
  const tmp: { delete(): void }[] = [];
  try {
    return rawSolidWith(s, <T extends { delete(): void }>(x: T) => (tmp.push(x), x));
  } finally {
    tmp.forEach((t) => t.delete());
  }
}

/** `t` marks an intermediate object that rawSolid deletes once the final solid exists. */
function rawSolidWith(s: Shape, t: <T extends { delete(): void }>(x: T) => T): { m: Manifold; upright: boolean } {
  const M = W();
  const p = s.params;
  const fromOutline = (polys: Vec2[][]) => t(new M.CrossSection(polys, 'EvenOdd')).extrude(1);
  switch (s.kind) {
    case 'box':
      return { m: M.Manifold.cube([1, 1, 1], true), upright: true };
    case 'cylinder':
      return { m: M.Manifold.cylinder(1, 0.5, 0.5, clampInt(p.sides ?? 32, 3, 64), true), upright: true };
    case 'cone':
      return { m: M.Manifold.cylinder(1, 0.5, 0, clampInt(p.sides ?? 32, 3, 64), true), upright: true };
    case 'pyramid':
      return { m: t(M.Manifold.cylinder(1, Math.SQRT1_2, 0, 4, true)).rotate([0, 0, 45]), upright: true };
    case 'sphere':
      return { m: M.Manifold.sphere(0.5, 32), upright: true };
    case 'halfsphere':
      return { m: t(M.Manifold.sphere(0.5, 32)).trimByPlane([0, 0, 1], 0), upright: true };
    case 'torus': {
      const th = Math.min(0.6, Math.max(0.08, p.thickness ?? 0.25));
      return { m: t(t(M.CrossSection.circle(th / 2, 16)).translate([0.5 - th / 2, 0])).revolve(48), upright: true };
    }
    case 'tube': {
      const wall = Math.min(0.9, Math.max(0.05, p.wall ?? 0.3));
      const ri = 0.5 * (1 - wall);
      return { m: t(new M.CrossSection([[[ri, 0], [0.5, 0], [0.5, 1], [ri, 1]]])).revolve(40), upright: true };
    }
    case 'roof':
      // triangle stands up and runs back-to-front: its outline is the front face, not the floor plan
      return { m: fromOutline([[[0, 0], [1, 0], [0.5, 1]]]), upright: false };
    case 'wedge':
      return { m: fromOutline([[[0, 0], [1, 0], [0, 1]]]), upright: false };
    case 'star': {
      const n = clampInt(p.points ?? 5, 3, 12);
      const pts: Vec2[] = [];
      for (let i = 0; i < n * 2; i++) {
        const r = i % 2 === 0 ? 0.5 : 0.225;
        const a = Math.PI / 2 + (i / (n * 2)) * Math.PI * 2;
        pts.push([Math.cos(a) * r, Math.sin(a) * r]);
      }
      return { m: fromOutline([pts]), upright: true };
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
      return { m: fromOutline(polygonsOf([sh], 14)), upright: true };
    }
    case 'text': {
      const glyphs = getFont().generateShapes(textOf(p.text), 1);
      return { m: fromOutline(polygonsOf(glyphs, 6)), upright: true };
    }
    default:
      return { m: M.Manifold.cube([1, 1, 1], true), upright: true };
  }
}

/** Fit a solid into the unit box: x, z centred in -0.5..0.5, y from 0 to 1. */
function fitUnit(m: Manifold): Manifold {
  const { min, max } = m.boundingBox();
  const e = [0, 1, 2].map((k) => Math.max(1e-6, max[k]! - min[k]!));
  const moved = m.translate([-(min[0] + max[0]) / 2, -min[1], -(min[2] + max[2]) / 2]);
  const out = moved.scale([1 / e[0]!, 1 / e[1]!, 1 / e[2]!]);
  moved.delete();
  return out;
}

const unitCache = new Map<string, Manifold>();

/** A shape kind as a Manifold solid in the unit box (Y up). Cached; never delete the result. */
function unitSolid(s: Shape): Manifold {
  const p = s.params;
  const key = `${s.kind}|${p.sides ?? ''}|${p.points ?? ''}|${p.wall ?? ''}|${p.thickness ?? ''}|${s.kind === 'text' ? textOf(p.text) : ''}`;
  const hit = unitCache.get(key);
  if (hit) return hit;
  const { m, upright } = rawSolid(s);
  // Manifold builds with Z up; the editor uses Y up. Upright outlines turn their Z into Y.
  const turned = upright ? m.rotate([-90, 0, 0]) : m;
  const unit = fitUnit(turned);
  if (turned !== m) turned.delete();
  m.delete();
  unitCache.set(key, unit);
  return unit;
}

const toMat4 = (m: THREE.Matrix4) => Array.from(m.elements) as Mat4; // both are column-major

/** The flip of a shape, as a mirror inside the unit box (y mirrors about 0.5). */
function flipMatrix(f: Shape['flip']): THREE.Matrix4 {
  return new THREE.Matrix4()
    .makeTranslation(0, 0.5, 0)
    .multiply(new THREE.Matrix4().makeScale(f.x ? -1 : 1, f.y ? -1 : 1, f.z ? -1 : 1))
    .multiply(new THREE.Matrix4().makeTranslation(0, -0.5, 0));
}

/* ───────────────────────── groups ───────────────────────── */

/** Colour of every original ID handed out so far. */
const colourOfId = new Map<number, string>();
/** IDs that belong to holes: faces they cut take the colour of the solid. */
const holeIds = new Set<number>();
function tag(m: Manifold, s: Shape): Manifold {
  const t = m.asOriginal();
  m.delete();
  colourOfId.set(t.originalID(), s.color);
  if (s.hole) holeIds.add(t.originalID());
  return t;
}

/**
 * A shape as a Manifold solid in world space (mm). Caller deletes the result.
 * Groups are rebuilt from their children, then moved from where they were grouped to where they are now.
 */
function worldSolid(s: Shape): Manifold {
  if (s.kind === 'group' && s.children?.length && s.base) {
    const inner = combine(s.children);
    const b = s.base;
    const ext = [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z].map((v) => Math.max(v, 1e-6));
    const unitToBase = new THREE.Matrix4()
      .makeTranslation((b.min.x + b.max.x) / 2, b.min.y, (b.min.z + b.max.z) / 2)
      .multiply(new THREE.Matrix4().makeScale(ext[0]!, ext[1]!, ext[2]!));
    const m = worldMatrix(s).multiply(flipMatrix(s.flip)).multiply(unitToBase.invert());
    const out = inner.transform(toMat4(m));
    inner.delete();
    // one colour for the whole group (or a hole group): give it a fresh ID with that colour
    return s.multicolor && !s.hole ? out : tag(out, s);
  }
  return tag(unitSolid(s).transform(toMat4(worldMatrix(s).multiply(flipMatrix(s.flip)))), s);
}

/** Union of the solids minus the holes (or the union of the holes when there are no solids). */
function combine(children: Shape[]): Manifold {
  const M = W();
  const solids = children.filter((c) => !c.hole);
  const holes = children.filter((c) => c.hole);
  const parts = (solids.length ? solids : holes).map(worldSolid);
  const body = parts.length === 1 ? parts[0]! : M.Manifold.union(parts);
  if (parts.length > 1) parts.forEach((p) => p.delete());
  if (!solids.length || !holes.length) return body;
  const cutters = holes.map(worldSolid);
  const result = M.Manifold.difference([body, ...cutters]);
  body.delete();
  cutters.forEach((c) => c.delete());
  return result;
}

const toV3 = (v: THREE.Vector3): Vec3 => ({ x: v.x, y: v.y, z: v.z });

/**
 * Manifold version of bakeGroup: the same result shape, so the editor and the exporter can use
 * either engine. Returns null when nothing is left.
 */
export function bakeGroupManifold(children: Shape[]): (BakeResult & { status: string; volume: number }) | null {
  if (!children.length) return null;
  const allHoles = children.every((c) => c.hole);
  colourOfId.clear();
  holeIds.clear();
  const solid = combine(children);
  try {
    if (solid.isEmpty()) return null;
    const mesh = solid.getMesh();
    const status = solid.status();
    const volume = solid.volume();
    // Every triangle gets the colour of the shape it came from; faces cut by a hole come back with
    // the hole's ID, so they take the first solid colour.
    const colorList: string[] = [];
    const firstSolid = children.find((c) => !c.hole)?.color ?? children[0]!.color;
    const runColour = [...mesh.runOriginalID].map((id) => {
      const c = holeIds.has(id) && !allHoles ? firstSolid : (colourOfId.get(id) ?? firstSolid);
      if (!colorList.includes(c)) colorList.push(c);
      return colorList.indexOf(c);
    });
    const tris = mesh.triVerts.length / 3;
    const pos = new Float32Array(tris * 9);
    const triColour: number[] = new Array(tris);
    const np = mesh.numProp;
    for (let t = 0; t < tris; t++) {
      for (let k = 0; k < 3; k++) {
        const v = mesh.triVerts[t * 3 + k]!;
        pos[t * 9 + k * 3] = mesh.vertProperties[v * np]!;
        pos[t * 9 + k * 3 + 1] = mesh.vertProperties[v * np + 1]!;
        pos[t * 9 + k * 3 + 2] = mesh.vertProperties[v * np + 2]!;
      }
    }
    for (let r = 0; r + 1 < mesh.runIndex.length; r++) {
      for (let i = mesh.runIndex[r]! / 3; i < mesh.runIndex[r + 1]! / 3; i++) triColour[i] = runColour[r]!;
    }
    const multi = !allHoles && colorList.length > 1;
    const geo = buildSorted(pos, triColour, multi);
    geo.computeBoundingBox();
    const bb = geo.boundingBox!;
    const base = { min: toV3(bb.min), max: toV3(bb.max) };
    const e = [bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z].map((v) => (v > 1e-6 ? 1 / v : 1));
    geo.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2);
    geo.scale(e[0]!, e[1]!, e[2]!);
    geo.computeVertexNormals();
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    return { geometry: geo, base, hole: allHoles, colors: multi ? colorList : [colorList[0] ?? firstSolid], status, volume };
  } finally {
    solid.delete();
  }
}

/** Non-indexed geometry, triangles sorted into one draw group per colour. */
function buildSorted(pos: Float32Array, triColour: number[], groups: boolean): THREE.BufferGeometry {
  const tris = triColour.length;
  const order = [...Array(tris).keys()];
  if (groups) order.sort((a, b) => triColour[a]! - triColour[b]! || a - b);
  const P = new Float32Array(tris * 9);
  order.forEach((t, o) => P.set(pos.subarray(t * 9, t * 9 + 9), o * 9));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  if (groups) {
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

/**
 * A top-level shape (a group, text or a plain shape) as the watertight solid a 3D printer gets:
 * world-space triangles in millimetres (editor Y-up, 9 numbers per triangle) with a colour each.
 * Manifold guarantees every edge is shared by exactly two triangles, so no repair is needed.
 * Returns null when nothing is left (a hole cut everything away).
 */
export function printSolidManifold(s: Shape): { positions: Float32Array; colors: string[]; status: string } | null {
  colourOfId.clear();
  holeIds.clear();
  const m = worldSolid(s);
  try {
    if (m.isEmpty()) return null;
    const mesh = m.getMesh();
    // faces cut by a hole take the group's first colour (as on screen)
    const fallback = s.params.colors?.[0] ?? s.color;
    const tris = mesh.triVerts.length / 3;
    const np = mesh.numProp;
    const positions = new Float32Array(tris * 9);
    for (let i = 0; i < tris * 3; i++) {
      const v = mesh.triVerts[i]!;
      positions[i * 3] = mesh.vertProperties[v * np]!;
      positions[i * 3 + 1] = mesh.vertProperties[v * np + 1]!;
      positions[i * 3 + 2] = mesh.vertProperties[v * np + 2]!;
    }
    const colors = new Array<string>(tris).fill(s.color);
    for (let r = 0; r + 1 < mesh.runIndex.length; r++) {
      const id = mesh.runOriginalID[r]!;
      const c = holeIds.has(id) ? fallback : (colourOfId.get(id) ?? fallback);
      for (let i = mesh.runIndex[r]! / 3; i < mesh.runIndex[r + 1]! / 3; i++) colors[i] = c;
    }
    return { positions, colors, status: m.status() };
  } finally {
    m.delete();
  }
}

/** One shape (not grouped) as a watertight Manifold mesh in world space, for the comparison. */
export function shapeSolidManifold(s: Shape): { geometry: THREE.BufferGeometry; volume: number; status: string } {
  const m = worldSolid(s);
  try {
    const mesh = m.getMesh();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(mesh.vertProperties.slice(), mesh.numProp));
    geo.setIndex(new THREE.BufferAttribute(mesh.triVerts.slice(), 1));
    const flat = geo.toNonIndexed();
    flat.computeVertexNormals();
    return { geometry: flat, volume: m.volume(), status: m.status() };
  } finally {
    m.delete();
  }
}

export type { CrossSection };
