/** Measures a mesh the way a slicer cares about: is it closed, and how big is it. */
import * as THREE from 'three';
import type { Vec3 } from '../shapes/types';

export interface MeshReport {
  triangles: number;
  /** Edges used by only one triangle: holes in the surface. */
  openEdges: number;
  /** Edges used by three or more triangles, or twice in the same direction: tangled surface. */
  badEdges: number;
  /** Volume in mm³ (signed sum of tetrahedra; correct only for a closed, outward-facing mesh). */
  volume: number;
  watertight: boolean;
  /** Line segments (x,y,z pairs, mm) of every open or tangled edge, for drawing them. */
  problemEdges: Float32Array;
}

/**
 * `geometry` is a unit-box mesh (as stored for a group); `base` scales it back to millimetres.
 * Without `base`, the geometry is taken as already in millimetres.
 */
export function meshReport(geometry: THREE.BufferGeometry, base?: { min: Vec3; max: Vec3 }): MeshReport {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  const sx = base ? base.max.x - base.min.x : 1, sy = base ? base.max.y - base.min.y : 1, sz = base ? base.max.z - base.min.z : 1;
  const ids = new Map<string, number>();
  const vid = (x: number, y: number, z: number) => {
    const k = `${Math.round(x * 1e4)},${Math.round(y * 1e4)},${Math.round(z * 1e4)}`;
    let i = ids.get(k);
    if (i === undefined) ids.set(k, (i = ids.size));
    return i;
  };
  const und = new Map<string, number>();
  const dir = new Map<string, number>();
  const where = new Map<string, number[]>();
  let vol = 0;
  const tris = Math.floor(p.count / 3);
  for (let t = 0; t < tris; t++) {
    const P = [0, 1, 2].map((k) => [p.getX(t * 3 + k) * sx, p.getY(t * 3 + k) * sy, p.getZ(t * 3 + k) * sz] as const);
    const v = P.map((q) => vid(q[0], q[1], q[2]));
    const [a, b, c] = P as unknown as [readonly number[], readonly number[], readonly number[]];
    vol += a[0]! * (b[1]! * c[2]! - b[2]! * c[1]!) - a[1]! * (b[0]! * c[2]! - b[2]! * c[0]!) + a[2]! * (b[0]! * c[1]! - b[1]! * c[0]!);
    for (const [i, j] of [[0, 1], [1, 2], [2, 0]] as const) {
      const u = v[i]!, w = v[j]!;
      if (u === w) continue;
      const k = u < w ? `${u}-${w}` : `${w}-${u}`;
      und.set(k, (und.get(k) ?? 0) + 1);
      dir.set(`${u}>${w}`, (dir.get(`${u}>${w}`) ?? 0) + 1);
      if (!where.has(k)) where.set(k, [...P[i]!, ...P[j]!]);
    }
  }
  const segs: number[] = [];
  let openEdges = 0;
  let badEdges = 0;
  for (const [k, c] of und) {
    const [u, w] = k.split('-');
    const twisted = (dir.get(`${u}>${w}`) ?? 0) > 1 || (dir.get(`${w}>${u}`) ?? 0) > 1;
    if (c === 1) openEdges++;
    else if (c > 2 || twisted) badEdges++;
    else continue;
    segs.push(...where.get(k)!);
  }
  return { triangles: tris, openEdges, badEdges, volume: vol / 6, watertight: openEdges === 0 && badEdges === 0, problemEdges: new Float32Array(segs) };
}
