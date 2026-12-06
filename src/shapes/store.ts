/** Saving designs in this browser, undo history and the copy/paste clipboard. */
import { toast } from './dialogs';
import type { DocMeta, Shape, ShapeDoc, ShapeKind, ShapeParams, Vec3 } from './types';

export const kv = {
  get<T>(k: string, fallback: T): T {
    try {
      const v = localStorage.getItem(k);
      return v ? (JSON.parse(v) as T) : fallback;
    } catch {
      return fallback;
    }
  },
  set(k: string, v: unknown): boolean {
    try {
      localStorage.setItem(k, JSON.stringify(v));
      return true;
    } catch {
      return false; // blocked or full: the design stays open in this tab
    }
  },
  del(k: string): void {
    try {
      localStorage.removeItem(k);
    } catch {
      /* ignore */
    }
  },
};

const KEY_INDEX = 'boardemy3d-shapes:index';
const KEY_LAST = 'boardemy3d-shapes:last';
const docKey = (id: string) => `boardemy3d-shapes:doc:${id}`;
export const KEY_SNAP = 'boardemy3d-shapes:snap';
export const KEY_CLIP = 'boardemy3d-shapes:clip';
export const KEY_DONE = 'boardemy3d-home:done';
/** Circuit lessons finished (ids). */
export const KEY_CIRCUIT_DONE = 'boardemy3d-home:circuit-done';
/** Size of the last PCB made in the PCB lesson, in mm: the enclosure lesson sizes the box from it. */
export const KEY_BOARD = 'boardemy3d-home:board-mm';

export const makeId = () => Math.random().toString(36).slice(2, 10);

const thumbKey = (id: string) => `boardemy3d-shapes:thumb:${id}`;

/* ───────── validation of anything read back from storage ───────── */

const KINDS: ShapeKind[] = ['box', 'cylinder', 'sphere', 'roof', 'cone', 'pyramid', 'wedge', 'torus', 'tube', 'halfsphere', 'star', 'heart', 'text', 'group'];
const fin = (v: unknown, d: number, lo = -1e5, hi = 1e5) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const vec = (v: unknown, d: number, lo?: number, hi?: number): Vec3 => {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  return { x: fin(o.x, d, lo, hi), y: fin(o.y, d, lo, hi), z: fin(o.z, d, lo, hi) };
};

export function sanitiseShape(raw: unknown, depth = 0): Shape | null {
  if (!raw || typeof raw !== 'object' || depth > 8) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.kind !== 'string' || !KINDS.includes(r.kind as ShapeKind)) return null;
  const kind = r.kind as ShapeKind;
  const pr = (r.params && typeof r.params === 'object' ? r.params : {}) as Record<string, unknown>;
  const params: ShapeParams = {};
  if (typeof pr.sides === 'number') params.sides = fin(pr.sides, 32, 3, 64);
  if (typeof pr.text === 'string') params.text = pr.text.slice(0, 24);
  if (typeof pr.wall === 'number') params.wall = fin(pr.wall, 0.3, 0.05, 0.9);
  if (typeof pr.thickness === 'number') params.thickness = fin(pr.thickness, 0.25, 0.08, 0.6);
  if (typeof pr.points === 'number') params.points = fin(pr.points, 5, 3, 12);
  if (Array.isArray(pr.colors)) params.colors = pr.colors.filter((c): c is string => typeof c === 'string').slice(0, 32);
  const fl = (r.flip && typeof r.flip === 'object' ? r.flip : {}) as Record<string, unknown>;
  const size = vec(r.size, 20, 0.1, 1000);
  const shape: Shape = {
    id: typeof r.id === 'string' && r.id ? r.id : makeId(),
    kind,
    pos: vec(r.pos, 0, -1000, 1000),
    size: { x: Math.max(0.1, size.x), y: Math.max(0.1, size.y), z: Math.max(0.1, size.z) },
    rot: vec(r.rot, 0, -3600, 3600),
    color: typeof r.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(r.color) ? r.color : '#e8453c',
    hole: r.hole === true,
    params,
    flip: { x: fl.x === true, y: fl.y === true, z: fl.z === true },
  };
  if (r.multicolor === true) shape.multicolor = true;
  if (r.assembly === true && kind === 'group') shape.assembly = true;
  if (kind === 'group') {
    const kids = Array.isArray(r.children) ? r.children.map((c) => sanitiseShape(c, depth + 1)).filter((c): c is Shape => c !== null) : [];
    if (!kids.length) return null;
    shape.children = kids;
    const bs = (r.base && typeof r.base === 'object' ? r.base : {}) as Record<string, unknown>;
    shape.base = { min: vec(bs.min, 0, -1e4, 1e4), max: vec(bs.max, 1, -1e4, 1e4) };
  }
  return shape;
}

export function sanitiseDoc(raw: unknown): ShapeDoc | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (!Array.isArray(r.shapes)) return null;
  const now = Date.now();
  return {
    id: typeof r.id === 'string' && r.id ? r.id : makeId(),
    name: typeof r.name === 'string' && r.name.trim() ? r.name.slice(0, 60) : 'My design',
    shapes: r.shapes.map((s) => sanitiseShape(s)).filter((s): s is Shape => s !== null),
    created: fin(r.created, now, 0, 1e15),
    updated: fin(r.updated, now, 0, 1e15),
  };
}

export function listDocs(): DocMeta[] {
  const raw = kv.get<unknown>(KEY_INDEX, []);
  if (!Array.isArray(raw)) return [];
  const out: DocMeta[] = [];
  for (const m of raw as Partial<DocMeta>[]) {
    if (m && typeof m.id === 'string' && typeof m.name === 'string') out.push({ id: m.id, name: m.name, updated: fin(m.updated, 0, 0, 1e15) });
  }
  return out.sort((a, b) => b.updated - a.updated).map((m) => ({ ...m, thumb: kv.get<string | undefined>(thumbKey(m.id), undefined) }));
}

export function loadDoc(id: string): ShapeDoc | null {
  return sanitiseDoc(kv.get<unknown>(docKey(id), null));
}

export function lastDocId(): string | null {
  return kv.get<string | null>(KEY_LAST, null);
}

/** Save a design. A thumb of '' (or an empty design) removes the thumbnail. Returns false if storage refused it. */
export function saveDoc(doc: ShapeDoc, thumb?: string): boolean {
  if (!kv.set(docKey(doc.id), doc)) {
    toast('Your browser storage is full – delete an old design to keep saving.');
    return false;
  }
  if (doc.shapes.length === 0 || thumb === '') kv.del(thumbKey(doc.id));
  else if (thumb) kv.set(thumbKey(doc.id), thumb);
  const index = listDocs()
    .filter((m) => m.id !== doc.id)
    .map((m) => ({ id: m.id, name: m.name, updated: m.updated }));
  index.push({ id: doc.id, name: doc.name, updated: doc.updated });
  if (!kv.set(KEY_INDEX, index)) {
    toast('Your browser storage is full – delete an old design to keep saving.');
    return false;
  }
  kv.set(KEY_LAST, doc.id);
  return true;
}

export function deleteDoc(id: string): void {
  kv.del(docKey(id));
  kv.del(thumbKey(id));
  kv.set(KEY_INDEX, listDocs().filter((m) => m.id !== id).map((m) => ({ id: m.id, name: m.name, updated: m.updated })));
  if (lastDocId() === id) kv.del(KEY_LAST);
}

export function newDoc(name = 'My first design'): ShapeDoc {
  const now = Date.now();
  return { id: makeId(), name, shapes: [], created: now, updated: now };
}

/** Undo / redo as whole-document snapshots (documents are small JSON). */
export class History {
  private past: string[] = [];
  private future: string[] = [];
  private readonly cap = 100;

  /** Remember `doc` as it was BEFORE a change. */
  push(doc: ShapeDoc): void {
    this.past.push(JSON.stringify(doc));
    if (this.past.length > this.cap) this.past.shift();
    this.future = [];
  }
  undo(cur: ShapeDoc): ShapeDoc | null {
    const prev = this.past.pop();
    if (prev === undefined) return null;
    this.future.push(JSON.stringify(cur));
    return JSON.parse(prev) as ShapeDoc;
  }
  redo(cur: ShapeDoc): ShapeDoc | null {
    const next = this.future.pop();
    if (next === undefined) return null;
    this.past.push(JSON.stringify(cur));
    return JSON.parse(next) as ShapeDoc;
  }
  get canUndo(): boolean {
    return this.past.length > 0;
  }
  get canRedo(): boolean {
    return this.future.length > 0;
  }
  clear(): void {
    this.past = [];
    this.future = [];
  }
}

export const clipboard = {
  write(shapes: Shape[]): void {
    kv.set(KEY_CLIP, shapes);
  },
  read(): Shape[] {
    const raw = kv.get<unknown>(KEY_CLIP, []);
    return Array.isArray(raw) ? raw.map((x) => sanitiseShape(x)).filter((x): x is Shape => x !== null) : [];
  },
};
