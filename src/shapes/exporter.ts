/**
 * Print export. Turns the solids of a design into files a 3D-printer slicer opens:
 *   - STL  (binary, millimetres) works in every slicer, shape only.
 *   - 3MF  (zip of XML, millimetres) keeps each part's colour and name.
 * Coordinates are converted from the editor's Y-up to the Z-up that printers use, and the model can
 * be laid flat in the middle of a chosen printer bed. Holes are never printed: they only cut when
 * grouped with a solid. Inside the claude.ai artifact only some file types may be saved, so the
 * files travel in a small store-only ZIP written here (with a how-to-print note); elsewhere the
 * browser downloads the .stl / .3mf directly.
 *
 * The solids come from Manifold (printSolidManifold), which is watertight by construction. Only when
 * Manifold is not available do they come from the on-screen three.js geometry, and then conform()
 * repairs the T-junctions that three-bvh-csg and extruded text leave behind.
 */
import * as THREE from 'three';
import { printSolidManifold } from './csg-manifold';
import { manifoldInUse } from './engine';
import { worldGeometry } from './geometry';
import { KIND_LABEL, type Shape } from './types';

/* ───────────────────────── printers ───────────────────────── */

export interface Bed { id: string; label: string; x: number; y: number; z: number }

/** Build volumes in mm (width × depth × height). */
export const BEDS: Bed[] = [
  { id: 'small', label: 'Small printer, 180 × 180 mm (like Bambu Lab A1 mini)', x: 180, y: 180, z: 180 },
  { id: 'standard', label: 'Standard printer, 220 × 220 mm (like Creality Ender-3)', x: 220, y: 220, z: 250 },
  { id: 'prusa', label: 'Prusa MK4, 250 × 210 mm', x: 250, y: 210, z: 220 },
  { id: 'large', label: 'Large printer, 256 × 256 mm (like Bambu Lab P1S, X1C, A1)', x: 256, y: 256, z: 256 },
];

/* ───────────────────────── mesh collection ───────────────────────── */

/** One printable part: Z-up triangle soup (9 numbers per triangle) plus a colour per triangle. */
export interface PrintPart {
  name: string;
  positions: Float32Array;
  /** Colour of each triangle, as '#rrggbb'. */
  colors: string[];
}

const TO_Z_UP = new THREE.Matrix4().makeRotationX(Math.PI / 2); // editor Y-up → printer Z-up

function partOf(s: Shape, index: number): PrintPart {
  const name = `${KIND_LABEL[s.kind]} ${index + 1}`;
  if (manifoldInUse()) {
    try {
      const solid = printSolidManifold(s);
      if (solid) {
        zUp(solid.positions);
        return { name, positions: solid.positions, colors: solid.colors };
      }
      return { name, positions: new Float32Array(0), colors: [] }; // a hole cut everything away
    } catch (err) {
      console.warn('Manifold could not make this print solid; using the on-screen mesh instead.', err);
    }
  }
  return fallbackPartOf(s, name);
}

/** Y-up → Z-up in place: (x, y, z) → (x, -z, y), the same as TO_Z_UP. */
function zUp(a: Float32Array): Float32Array {
  for (let i = 0; i + 2 < a.length; i += 3) {
    const y = a[i + 1]!, z = a[i + 2]!;
    a[i + 1] = -z;
    a[i + 2] = y;
  }
  return a;
}

/** Print part from the on-screen three.js geometry (fallback engine), repaired by conform(). */
function fallbackPartOf(s: Shape, name: string): PrintPart {
  let g = worldGeometry(s);
  if (g.index) g = g.toNonIndexed();
  g.applyMatrix4(TO_Z_UP);
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  const tris = Math.floor(p.count / 3);
  const positions = new Float32Array(tris * 9);
  for (let i = 0; i < tris * 3; i++) {
    positions[i * 3] = p.getX(i);
    positions[i * 3 + 1] = p.getY(i);
    positions[i * 3 + 2] = p.getZ(i);
  }
  // Multicolour groups keep one colour per CSG material group; everything else is one colour.
  const colors = new Array<string>(tris).fill(s.color);
  const palette = s.params.colors ?? [];
  if (s.kind === 'group' && s.multicolor && palette.length > 1) {
    for (const grp of g.groups) {
      const c = palette[grp.materialIndex ?? 0] ?? s.color;
      for (let v = grp.start; v < grp.start + grp.count; v += 3) colors[Math.floor(v / 3)] = c;
    }
  }
  g.dispose();
  const part = { name, positions, colors };

  return s.kind === 'group' || s.kind === 'text' ? conform(part) : part; // CSG output and extruded text carry T-junctions
}

/**
 * Removes T-junctions: wherever a vertex of the mesh lies on the middle of another triangle's
 * edge, that triangle is split (a fan around its centre), so every edge is shared by exactly two
 * triangles and slicers see a closed, watertight solid. Vertices are found with a spatial hash.
 */
export function conform(part: PrintPart, eps = 1e-4): PrintPart {
  const a = part.positions;
  const key = (x: number, y: number, z: number) => `${Math.round(x / eps)},${Math.round(y / eps)},${Math.round(z / eps)}`;
  const verts: [number, number, number][] = [];
  const ids = new Map<string, number>();
  const vid = (x: number, y: number, z: number) => {
    const k = key(x, y, z);
    let i = ids.get(k);
    if (i === undefined) {
      i = verts.length;
      ids.set(k, i);
      verts.push([x, y, z]);
    }
    return i;
  };
  const tris: [number, number, number][] = [];
  for (let o = 0; o + 8 < a.length; o += 9) tris.push([vid(a[o]!, a[o + 1]!, a[o + 2]!), vid(a[o + 3]!, a[o + 4]!, a[o + 5]!), vid(a[o + 6]!, a[o + 7]!, a[o + 8]!)]);

  const CELL = 2; // mm
  const cellOf = (v: number) => Math.floor(v / CELL);
  const grid = new Map<string, number[]>();
  verts.forEach((v, i) => {
    const k = `${cellOf(v[0])},${cellOf(v[1])},${cellOf(v[2])}`;
    (grid.get(k) ?? grid.set(k, []).get(k)!).push(i);
  });
  /** Vertices strictly inside segment u→w, ordered from u to w. */
  const onEdge = (u: number, w: number): number[] => {
    const A = verts[u]!, B = verts[w]!;
    const d = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
    const len2 = d[0]! ** 2 + d[1]! ** 2 + d[2]! ** 2;
    if (len2 < 1e-12) return [];
    const hits: { i: number; t: number }[] = [];
    const lo = [0, 1, 2].map((k) => cellOf(Math.min(A[k]!, B[k]!) - eps));
    const hi = [0, 1, 2].map((k) => cellOf(Math.max(A[k]!, B[k]!) + eps));
    for (let x = lo[0]!; x <= hi[0]!; x++)
      for (let y = lo[1]!; y <= hi[1]!; y++)
        for (let z = lo[2]!; z <= hi[2]!; z++)
          for (const i of grid.get(`${x},${y},${z}`) ?? []) {
            if (i === u || i === w) continue;
            const P = verts[i]!;
            const t = ((P[0] - A[0]) * d[0]! + (P[1] - A[1]) * d[1]! + (P[2] - A[2]) * d[2]!) / len2;
            if (t <= 1e-6 || t >= 1 - 1e-6) continue;
            const q = [A[0] + d[0]! * t - P[0], A[1] + d[1]! * t - P[1], A[2] + d[2]! * t - P[2]];
            if (q[0]! ** 2 + q[1]! ** 2 + q[2]! ** 2 < 1e-8) hits.push({ i, t });
          }
    return hits.sort((p, q) => p.t - q.t).map((h) => h.i);
  };

  const outP: number[] = [];
  const outC: string[] = [];
  const push = (i: number) => outP.push(...verts[i]!);
  tris.forEach(([p, q, r], t) => {
    const colour = part.colors[t] ?? part.colors[0] ?? '#e8453c';
    if (p === q || q === r || p === r) return; // collapsed by welding
    const ring = [p, ...onEdge(p, q), q, ...onEdge(q, r), r, ...onEdge(r, p)];
    if (ring.length === 3) {
      push(p); push(q); push(r);
      outC.push(colour);
      return;
    }
    // Fan around the triangle's centre: no thin slivers, and every edge point becomes a real vertex.
    const c = vid(...([0, 1, 2].map((k) => (verts[p]![k]! + verts[q]![k]! + verts[r]![k]!) / 3) as [number, number, number]));
    for (let k = 0; k < ring.length; k++) {
      push(ring[k]!); push(ring[(k + 1) % ring.length]!); push(c);
      outC.push(colour);
    }
  });
  return { name: part.name, positions: new Float32Array(outP), colors: outC };
}

/** Min/max corner of all parts, in printer coordinates (mm). */
function extent(parts: PrintPart[]): THREE.Box3 {
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  for (const part of parts) for (let i = 0; i < part.positions.length; i += 3) box.expandByPoint(v.set(part.positions[i]!, part.positions[i + 1]!, part.positions[i + 2]!));
  return box;
}

/**
 * The printable parts of a design. Holes are skipped. With `bed`, the whole model is moved so its
 * lowest point sits on the bed (z = 0) and its footprint is centred on the bed.
 */
export function printParts(shapes: Shape[], bed?: Bed): PrintPart[] {
  const parts = shapes.filter((s) => !s.hole).map(partOf).filter((p) => p.positions.length > 0);
  if (bed && parts.length) {
    const box = extent(parts);
    const dx = bed.x / 2 - (box.min.x + box.max.x) / 2;
    const dy = bed.y / 2 - (box.min.y + box.max.y) / 2;
    const dz = -box.min.z;
    for (const part of parts) {
      const a = part.positions;
      for (let i = 0; i + 2 < a.length; i += 3) {
        a[i] = a[i]! + dx;
        a[i + 1] = a[i + 1]! + dy;
        a[i + 2] = a[i + 2]! + dz;
      }
    }
  }
  return parts;
}

/* ───────────────────────── print checks ───────────────────────── */

export interface PrintCheck { level: 'ok' | 'warn' | 'bad'; text: string }
export interface PrintReport { size: THREE.Vector3; triangles: number; fits: boolean; checks: PrintCheck[] }

const mm = (n: number) => (Math.round(n * 10) / 10).toString();

/** Friendly checks a child can act on before printing. */
export function printReport(shapes: Shape[], bed: Bed): PrintReport {
  const solids = shapes.filter((s) => !s.hole);
  const holes = shapes.filter((s) => s.hole);
  const checks: PrintCheck[] = [];
  if (!solids.length) {
    return { size: new THREE.Vector3(), triangles: 0, fits: false, checks: [{ level: 'bad', text: 'There is nothing to print yet. Add a solid shape (holes are only for cutting).' }] };
  }
  const parts = solids.map(partOf).filter((p) => p.positions.length > 0);
  const box = extent(parts);
  const size = box.getSize(new THREE.Vector3());
  const triangles = parts.reduce((n, p) => n + p.positions.length / 9, 0);

  const fitsStraight = size.x <= bed.x && size.y <= bed.y && size.z <= bed.z;
  const fitsTurned = size.y <= bed.x && size.x <= bed.y && size.z <= bed.z;
  const fits = fitsStraight || fitsTurned;
  if (fitsStraight) checks.push({ level: 'ok', text: `It fits on the printer bed (${mm(size.x)} × ${mm(size.y)} × ${mm(size.z)} mm).` });
  else if (fitsTurned) checks.push({ level: 'warn', text: 'It only fits if you turn it a quarter turn in the slicer.' });
  else checks.push({ level: 'bad', text: `It is too big for this printer (${mm(size.x)} × ${mm(size.y)} × ${mm(size.z)} mm). Make it smaller, or pick a bigger printer.` });

  if (Math.max(size.x, size.y, size.z) < 5) checks.push({ level: 'warn', text: 'It is very small (under 5 mm). Make it bigger so the printer can show the details.' });

  if (holes.length) checks.push({ level: 'warn', text: `${holes.length === 1 ? '1 hole is' : `${holes.length} holes are`} not grouped, so ${holes.length === 1 ? 'it cuts' : 'they cut'} nothing. Pick the hole and a solid, then press Group.` });

  // A part that floats (its bottom is above the lowest point and it touches no other part) prints in mid-air.
  const boxes = parts.map((p) => extent([p]));
  const touching = (i: number) => boxes.some((b, j) => j !== i && b.clone().expandByScalar(0.3).intersectsBox(boxes[i]!));
  const floating = boxes.filter((b, i) => b.min.z > box.min.z + 0.3 && !touching(i)).length;
  if (floating) checks.push({ level: 'bad', text: `${floating === 1 ? '1 shape floats' : `${floating} shapes float`} in the air. Printers build from the bottom up, so rest ${floating === 1 ? 'it' : 'them'} on the grid or on another shape (press D to drop).` });

  const thin = solids.filter((s) => Math.min(s.size.x, s.size.y, s.size.z) < 1).length;
  if (thin) checks.push({ level: 'warn', text: `${thin === 1 ? '1 shape is' : `${thin} shapes are`} thinner than 1 mm and may not print. Make ${thin === 1 ? 'it' : 'them'} at least 1 mm thick.` });

  const pieces = parts.length;
  if (pieces > 1 && !floating) checks.push({ level: 'ok', text: `${pieces} separate parts. Group them if they should print as one piece.` });
  return { size, triangles, fits, checks };
}

/* ───────────────────────── STL ───────────────────────── */

function faceNormal(a: Float32Array, o: number): [number, number, number] {
  const ux = a[o + 3]! - a[o]!, uy = a[o + 4]! - a[o + 1]!, uz = a[o + 5]! - a[o + 2]!;
  const vx = a[o + 6]! - a[o]!, vy = a[o + 7]! - a[o + 1]!, vz = a[o + 8]! - a[o + 2]!;
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const l = Math.hypot(nx, ny, nz) || 1;
  return [nx / l, ny / l, nz / l];
}

/** Binary STL: 80-byte header, triangle count, then 50 bytes per triangle. */
export function stlBinary(parts: PrintPart[]): Uint8Array {
  const tris = parts.reduce((n, a) => n + a.positions.length / 9, 0);
  const buf = new ArrayBuffer(84 + tris * 50);
  const dv = new DataView(buf);
  const header = 'BOARDEMY 3D design, millimetres';
  for (let i = 0; i < header.length; i++) dv.setUint8(i, header.charCodeAt(i));
  dv.setUint32(80, tris, true);
  let at = 84;
  for (const { positions: a } of parts) {
    for (let o = 0; o + 8 < a.length; o += 9) {
      for (const v of faceNormal(a, o)) { dv.setFloat32(at, v, true); at += 4; }
      for (let k = 0; k < 9; k++) { dv.setFloat32(at, a[o + k]!, true); at += 4; }
      dv.setUint16(at, 0, true);
      at += 2;
    }
  }
  return new Uint8Array(buf);
}

/** ASCII STL, used when the page cannot save files and the text has to be copied instead. */
export function stlAscii(parts: PrintPart[], name = 'design'): string {
  const lines = [`solid ${name.replace(/[^\w-]+/g, '_') || 'design'}`];
  for (const { positions: a } of parts) {
    for (let o = 0; o + 8 < a.length; o += 9) {
      const n = faceNormal(a, o);
      lines.push(`facet normal ${n[0].toFixed(5)} ${n[1].toFixed(5)} ${n[2].toFixed(5)}`, 'outer loop');
      for (let k = 0; k < 3; k++) lines.push(`vertex ${a[o + k * 3]!.toFixed(4)} ${a[o + k * 3 + 1]!.toFixed(4)} ${a[o + k * 3 + 2]!.toFixed(4)}`);
      lines.push('endloop', 'endfacet');
    }
  }
  lines.push('endsolid');
  return lines.join('\n');
}

/* ───────────────────────── 3MF ───────────────────────── */

const xmlEsc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]!);
const num = (n: number) => (Math.round(n * 1e4) / 1e4).toString();

/**
 * 3MF package (core spec 2015/02): one mesh object per part, shared vertices welded so slicers see
 * closed solids, and a base-materials table so every part (and every colour of a multicolour group)
 * keeps its colour.
 */
export function threeMf(parts: PrintPart[], title: string): Uint8Array {
  const colours = [...new Set(parts.flatMap((p) => p.colors))];
  const colourIndex = new Map(colours.map((c, i) => [c, i]));
  const out: string[] = [];
  out.push('<?xml version="1.0" encoding="UTF-8"?>');
  out.push('<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">');
  out.push(`<metadata name="Title">${xmlEsc(title)}</metadata><metadata name="Application">BOARDEMY</metadata>`);
  out.push('<resources><basematerials id="1">');
  for (const c of colours) out.push(`<base name="${c}" displaycolor="${c.toUpperCase()}FF"/>`);
  out.push('</basematerials>');
  parts.forEach((part, i) => {
    const id = i + 2;
    const verts: string[] = [];
    const lookup = new Map<string, number>();
    const tris: string[] = [];
    const a = part.positions;
    const own = colourIndex.get(part.colors[0] ?? '#e8453c') ?? 0;
    for (let o = 0, t = 0; o + 8 < a.length; o += 9, t++) {
      const idx: number[] = [];
      for (let k = 0; k < 3; k++) {
        const x = num(a[o + k * 3]!), y = num(a[o + k * 3 + 1]!), z = num(a[o + k * 3 + 2]!);
        const key = `${x},${y},${z}`;
        let v = lookup.get(key);
        if (v === undefined) {
          v = verts.length;
          lookup.set(key, v);
          verts.push(`<vertex x="${x}" y="${y}" z="${z}"/>`);
        }
        idx.push(v);
      }
      if (idx[0] === idx[1] || idx[1] === idx[2] || idx[0] === idx[2]) continue; // collapsed by welding
      const c = colourIndex.get(part.colors[t] ?? '') ?? own;
      tris.push(`<triangle v1="${idx[0]}" v2="${idx[1]}" v3="${idx[2]}"${c !== own ? ` pid="1" p1="${c}"` : ''}/>`);
    }
    out.push(`<object id="${id}" type="model" name="${xmlEsc(part.name)}" pid="1" pindex="${own}"><mesh><vertices>${verts.join('')}</vertices><triangles>${tris.join('')}</triangles></mesh></object>`);
  });
  out.push('</resources><build>');
  parts.forEach((_, i) => out.push(`<item objectid="${i + 2}"/>`));
  out.push('</build></model>');
  const enc = new TextEncoder();
  return makeZip([
    { name: '[Content_Types].xml', data: enc.encode('<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>') },
    { name: '_rels/.rels', data: enc.encode('<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>') },
    { name: '3D/3dmodel.model', data: enc.encode(out.join('')) },
  ]);
}

/* ───────────────────────── store-only ZIP ───────────────────────── */

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export interface ZipEntry { name: string; data: Uint8Array }

/** A ZIP with every entry stored uncompressed (method 0): valid for unzip tools and for 3MF. */
export function makeZip(entries: ZipEntry[]): Uint8Array {
  const enc = new TextEncoder();
  const d = new Date();
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const date = ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const e of entries) {
    const name = enc.encode(e.name);
    const crc = crc32(e.data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // UTF-8 names
    local.setUint16(8, 0, true); // stored
    local.setUint16(10, time, true);
    local.setUint16(12, date, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, e.data.length, true);
    local.setUint32(22, e.data.length, true);
    local.setUint16(26, name.length, true);
    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true);
    cen.setUint16(4, 20, true);
    cen.setUint16(6, 20, true);
    cen.setUint16(8, 0x0800, true);
    cen.setUint16(12, time, true);
    cen.setUint16(14, date, true);
    cen.setUint32(16, crc, true);
    cen.setUint32(20, e.data.length, true);
    cen.setUint32(24, e.data.length, true);
    cen.setUint16(28, name.length, true);
    cen.setUint32(42, offset, true); // where this entry's local header starts
    chunks.push(new Uint8Array(local.buffer), name, e.data);
    central.push(new Uint8Array(cen.buffer), name);
    offset += 30 + name.length + e.data.length;
  }
  const centralSize = central.reduce((n, c) => n + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);
  const all = [...chunks, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const c of all) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

/* ───────────────────────── saving ───────────────────────── */

export type PrintFormat = '3mf' | 'stl' | 'both';
export interface PrintOptions { format: PrintFormat; bed: Bed; placeOnBed: boolean }
export type ExportResult = 'zip' | 'file' | 'declined' | 'fallback' | 'empty';

interface DownloadHandle { save(opts: { filename: string; data: Blob }): Promise<unknown> }
interface ClaudeHost { use?: (name: string) => Promise<DownloadHandle | null | undefined> }

export const safeName = (n: string) => n.trim().replace(/[^\w\- ]+/g, '').replace(/\s+/g, '-').slice(0, 40) || 'my-design';

function howToPrint(base: string, opts: PrintOptions, files: string[]): string {
  return [
    `How to 3D print "${base}"`,
    '',
    `Files: ${files.join(', ')}. Units: millimetres.${opts.placeOnBed ? ` Placed flat in the middle of a ${opts.bed.x} x ${opts.bed.y} mm bed.` : ''}`,
    '',
    '1. Open a free slicer: Bambu Studio, PrusaSlicer, OrcaSlicer or UltiMaker Cura.',
    '2. Pick your printer and the filament (PLA is the easiest to start with).',
    '3. Drag the .3mf file in (it keeps the colours), or the .stl file (shape only).',
    '4. If it asks "Load as a single object with multiple parts?", say Yes.',
    '5. Press Slice. Look at the layer preview: parts hanging in the air need supports.',
    '6. Send it to the printer, or save the G-code to the SD card and print it from there.',
    '',
    'Good first settings: 0.2 mm layers, 15% infill, supports only where the slicer says',
    'something overhangs, and a brim if the bottom of the model is small.',
    'Ask a grown-up to help the first time: the nozzle and the bed get very hot.',
  ].join('\r\n');
}

/** Builds the files for the chosen options and hands them to the browser or the artifact host. */
export async function exportForPrint(shapes: Shape[], docName: string, opts: PrintOptions): Promise<ExportResult> {
  if (!shapes.some((s) => !s.hole)) return 'empty';
  const base = safeName(docName);
  const parts = printParts(shapes, opts.placeOnBed ? opts.bed : undefined);
  const files: ZipEntry[] = [];
  if (opts.format !== 'stl') files.push({ name: `${base}.3mf`, data: threeMf(parts, docName) });
  if (opts.format !== '3mf') files.push({ name: `${base}.stl`, data: stlBinary(parts) });

  const host = (window as unknown as { claude?: ClaudeHost }).claude;
  if (host) {
    // claude.ai artifact: only some file types may be saved, so the print files travel in a ZIP.
    if (!host.use) return 'fallback';
    try {
      const dl = await host.use('downloads');
      if (!dl) return 'fallback';
      const readme = { name: 'How to print.txt', data: new TextEncoder().encode(howToPrint(base, opts, files.map((f) => f.name))) };
      const zip = makeZip([...files, readme]);
      await dl.save({ filename: `${base}-print.zip`, data: new Blob([zip as BlobPart], { type: 'application/zip' }) });
      return 'zip';
    } catch (err) {
      const code = (err as { code?: string } | null)?.code ?? String(err);
      return /declin/i.test(code) ? 'declined' : 'fallback';
    }
  }
  // Opened from disk or the local server: a normal download.
  try {
    const one = files.length === 1 ? files[0]! : null;
    const blob = one
      ? new Blob([one.data as BlobPart], { type: one.name.endsWith('.3mf') ? 'model/3mf' : 'model/stl' })
      : new Blob([makeZip(files) as BlobPart], { type: 'application/zip' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = one ? one.name : `${base}-print.zip`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return 'file';
  } catch {
    return 'fallback';
  }
}
