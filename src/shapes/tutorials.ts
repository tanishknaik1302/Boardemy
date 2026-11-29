/**
 * Tutorials: bigger, in-between builds (a step up from the lessons). Each one is a lesson with:
 *   - steps that tick off by themselves, like the lessons;
 *   - `stages`: the design as it should look after each step, so "Show me this step" can build it,
 *     and the last stage is the finished design shown as the tutorial's picture.
 */
import { bounds, flatten, makeGroup } from './geometry';
import type { Lesson, Shape, ShapeDoc, ShapeKind } from './types';

export interface Tutorial extends Lesson {
  level: string;
  minutes: number;
  skills: string[];
  /** The design after each step (stages[i] = after step i). */
  stages: () => Shape[][];
}

/* ───────────────────────── helpers ───────────────────────── */

const all = (doc: ShapeDoc) => flatten(doc.shapes);
const of = (doc: ShapeDoc, kind: ShapeKind, hole = false) => all(doc).filter((s) => s.kind === kind && s.hole === hole);
const groups = (doc: ShapeDoc) => doc.shapes.filter((s) => s.kind === 'group');
const inside = (g: Shape) => (g.children ? flatten(g.children) : []);
const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;
const turned90 = (s: Shape) => [s.rot.x, s.rot.z].some((r) => near(((Math.abs(r) % 180) + 180) % 180, 90, 12));
/** World box of a shape, as plain numbers. */
function box(s: Shape) {
  const b = bounds(s);
  return { x0: b.min.x, x1: b.max.x, y0: b.min.y, y1: b.max.y, z0: b.min.z, z1: b.max.z, cx: (b.min.x + b.max.x) / 2, cy: (b.min.y + b.max.y) / 2, cz: (b.min.z + b.max.z) / 2 };
}
type Box = ReturnType<typeof box>;
const overlaps = (a: Box, b: Box) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0 && a.z0 < b.z1 && a.z1 > b.z0;
/** Sticks out of `b` on at least one side, in x or z. */
const pokesOut = (a: Box, b: Box, by = 0.5) => a.x0 < b.x0 - by || a.x1 > b.x1 + by || a.z0 < b.z0 - by || a.z1 > b.z1 + by;

let seq = 0;
function shape(kind: ShapeKind, o: Partial<Shape>): Shape {
  return {
    id: `t${++seq}`, kind, pos: { x: 0, y: 0, z: 0 }, size: { x: 20, y: 20, z: 20 }, rot: { x: 0, y: 0, z: 0 },
    color: '#e8453c', hole: false, params: {}, flip: { x: false, y: false, z: false }, ...o,
  };
}
const clone = (list: Shape[]) => structuredClone(list);

/* ───────────────────────── rocket ───────────────────────── */

/** The rocket's body: the tallest cylinder that is not a hole. */
const body = (d: ShapeDoc) => of(d, 'cylinder').filter((c) => c.size.x >= 14 && c.size.y >= 35).sort((a, b) => b.size.y - a.size.y)[0];

function noseOn(d: ShapeDoc, b: Shape): Shape | undefined {
  const bb = box(b);
  return of(d, 'cone').find((c) => {
    const cb = box(c);
    return near(cb.y0, bb.y1, 1.5) && near(cb.cx, bb.cx, 2.5) && near(cb.cz, bb.cz, 2.5) && near(c.size.x, b.size.x, 4);
  });
}

/** Wedges standing against the side of the body, near its bottom. */
function finsOn(d: ShapeDoc, b: Shape): Shape[] {
  const bb = box(b);
  const r = b.size.x / 2;
  return of(d, 'wedge').filter((w) => {
    const wb = box(w);
    const nearestX = Math.max(wb.x0 - bb.cx, 0, bb.cx - wb.x1);
    const nearestZ = Math.max(wb.z0 - bb.cz, 0, bb.cz - wb.z1);
    const centreDist = Math.hypot(wb.cx - bb.cx, wb.cz - bb.cz);
    return Math.hypot(nearestX, nearestZ) <= r + 1.5 && centreDist >= r && wb.y0 <= bb.y0 + 6 && wb.y1 <= bb.y1 && wb.y1 - wb.y0 >= 8;
  });
}
/** How many fins point in clearly different directions (at least 60° apart). */
function spreadCount(fins: Shape[], b: Shape): number {
  const bb = box(b);
  const angles: number[] = [];
  for (const f of fins) {
    const fb = box(f);
    const a = (Math.atan2(fb.cz - bb.cz, fb.cx - bb.cx) * 180) / Math.PI;
    if (angles.every((x) => Math.abs((((a - x) % 360) + 540) % 360 - 180) >= 60)) angles.push(a);
  }
  return angles.length;
}
function portholeOn(d: ShapeDoc, b: Shape): Shape | undefined {
  const bb = box(b);
  return of(d, 'torus').find((t) => {
    const tb = box(t);
    return turned90(t) && overlaps(tb, bb) && Math.hypot(tb.cx - bb.cx, tb.cz - bb.cz) >= b.size.x / 2 - 2.5 && tb.cy > bb.y0 + (bb.y1 - bb.y0) / 2;
  });
}

const WHITE = '#f2f2f2';
const RED = '#e8453c';
const BLUE = '#3c8de0';
const YELLOW = '#f7d23e';

function rocketStages(): Shape[][] {
  const b = shape('cylinder', { id: 'r-body', size: { x: 20, y: 50, z: 20 }, color: WHITE });
  const nose = shape('cone', { id: 'r-nose', size: { x: 20, y: 22, z: 20 }, pos: { x: 0, y: 50, z: 0 }, color: WHITE });
  const fin = (id: string, o: Partial<Shape>) => shape('wedge', { id, size: { x: 14, y: 18, z: 3 }, color: WHITE, ...o });
  const f1 = fin('r-fin1', { pos: { x: 17, y: 0, z: 0 } });
  const f2 = fin('r-fin2', { pos: { x: -17, y: 0, z: 0 }, flip: { x: true, y: false, z: false } });
  const f3 = fin('r-fin3', { pos: { x: 0, y: 0, z: -17 }, rot: { x: 0, y: 90, z: 0 } });
  const f4 = fin('r-fin4', { pos: { x: 0, y: 0, z: 17 }, rot: { x: 0, y: -90, z: 0 } });
  const port = shape('torus', { id: 'r-port', size: { x: 10, y: 2.5, z: 10 }, rot: { x: 90, y: 0, z: 0 }, pos: { x: 0, y: 34, z: 10 }, color: WHITE, params: { thickness: 0.3 } });
  const s1 = [b];
  const s2 = [...s1, nose];
  const s3 = [...s2, f1];
  const s4 = [...s3, f2, f3, f4];
  const s5 = [...s4, port];
  const paint: Record<string, string> = { 'r-nose': RED, 'r-fin1': RED, 'r-fin2': RED, 'r-fin3': RED, 'r-fin4': RED, 'r-port': BLUE };
  const s6 = s5.map((s) => ({ ...s, color: paint[s.id] ?? s.color }));
  const g = makeGroup(clone(s6));
  return [s1, s2, s3, s4, s5, s6, g ? [{ ...g, id: 'r-group' }] : s6].map(clone);
}

const ROCKET: Tutorial = {
  id: 'tut-rocket',
  title: 'Rocket ship',
  blurb: 'A tall body, a pointy nose, four fins all the way round and a round window. Then paint it and join it into one rocket.',
  level: 'In between',
  minutes: 15,
  skills: ['Stacking and centring', 'Duplicate and Flip', 'Turning shapes', 'Multicolour groups'],
  stages: rocketStages,
  steps: [
    {
      text: 'Add a cylinder for the body: about 20 mm wide and at least 40 mm tall.',
      hint: 'Click Cylinder. In the panel set W and D to 20 and H to 50.',
      done: (d) => !!body(d),
    },
    {
      text: 'Put a cone on top as the nose, the same width as the body.',
      hint: 'Add a Cone, make W and D 20 (like the body) and H about 22. Set its Lift to the body height (50) so it sits right on top. Use Line up → Middle (left-right and back-front) with both picked to centre it.',
      done: (d) => {
        const b = body(d);
        return !!b && !!noseOn(d, b);
      },
    },
    {
      text: 'Add a fin: a wedge standing against the side of the body, at the bottom.',
      hint: 'Add a Wedge and make it W 14, H 18, D 3 (thin). Its upright edge goes against the body: drag it (or nudge it with the arrow keys) until it touches the side of the cylinder, resting on the grid.',
      done: (d) => {
        const b = body(d);
        return !!b && finsOn(d, b).length >= 1;
      },
    },
    {
      text: 'Give the rocket at least 3 fins, pointing in different directions.',
      hint: 'Pick the fin and press Duplicate. Flip the copy left-right and move it to the other side. For front and back fins, turn a copy 90° (Turn Y) and slide it against the body.',
      done: (d) => {
        const b = body(d);
        return !!b && spreadCount(finsOn(d, b), b) >= 3;
      },
    },
    {
      text: 'Add a round window: a ring (torus) standing up on the side of the body, in the top half.',
      hint: 'Add a Ring: W 10, D 10, H 2.5, Turn X 90 so it stands up, Lift 34. Shift+click the body and Line up left-right → Middle, then pick only the ring and nudge it with the arrow keys until it sits half in the front of the body.',
      done: (d) => {
        const b = body(d);
        return !!b && !!portholeOn(d, b);
      },
    },
    {
      text: 'Paint it: use at least 3 different colours on the rocket.',
      hint: 'Pick a part and click a colour circle. Try a white body, a red nose and fins, and a blue window.',
      done: (d) => new Set(all(d).filter((s) => !s.hole && s.kind !== 'group').map((s) => s.color.toLowerCase())).size >= 3,
    },
    {
      text: 'Select the whole rocket and press Group, keeping each part’s colour.',
      hint: 'Drag a rectangle around everything and press Group. "Keep each part its own colour" stays on, so it prints in colour on a multi-colour printer.',
      done: (d) => groups(d).some((g) => {
        const k = inside(g);
        return k.some((c) => c.kind === 'cylinder') && k.some((c) => c.kind === 'cone') && k.filter((c) => c.kind === 'wedge').length >= 3 && k.some((c) => c.kind === 'torus');
      }),
    },
  ],
};

/* ───────────────────────── birdhouse ───────────────────────── */

/** The house: the biggest solid box. */
const house = (d: ShapeDoc) => of(d, 'box').filter((b) => b.size.x >= 45 && b.size.z >= 45 && b.size.y >= 50).sort((a, b) => b.size.x * b.size.z - a.size.x * a.size.z)[0];

function hollowedBy(d: ShapeDoc, h: Shape): Shape | undefined {
  const a = box(h);
  return of(d, 'box', true).find((x) => {
    const c = box(x);
    const wall = 2 - 0.05;
    return c.x0 >= a.x0 + wall && c.x1 <= a.x1 - wall && c.z0 >= a.z0 + wall && c.z1 <= a.z1 - wall && c.y0 >= a.y0 + wall && c.y1 >= a.y1 - 0.5;
  });
}
function roofOn(d: ShapeDoc, h: Shape): Shape | undefined {
  const a = box(h);
  return of(d, 'roof').find((r) => {
    const c = box(r);
    return near(c.y0, a.y1, 1.5) && c.x1 - c.x0 >= a.x1 - a.x0 - 0.5 && c.z1 - c.z0 >= a.z1 - a.z0 - 0.5 && near(c.cx, a.cx, 4) && near(c.cz, a.cz, 4);
  });
}
/** A round hole 20–40 mm across, turned to go through a wall, in the upper part of the house. */
function entrance(d: ShapeDoc, h: Shape): Shape | undefined {
  const a = box(h);
  return of(d, 'cylinder', true).find((c) => {
    const b = box(c);
    const across = Math.min(c.size.x, c.size.z);
    return across >= 18 && across <= 42 && turned90(c) && overlaps(b, a) && pokesOut(b, a, -0.1) && b.cy > a.y0 + (a.y1 - a.y0) * 0.4; // reaching the outside face is enough
  });
}
function perch(d: ShapeDoc, h: Shape, door: Shape | undefined): Shape | undefined {
  const a = box(h);
  return of(d, 'cylinder').find((c) => {
    if (c === h) return false;
    const b = box(c);
    const across = Math.min(c.size.x, c.size.z);
    const along = Math.max(b.x1 - b.x0, b.z1 - b.z0);
    return across <= 12 && turned90(c) && along >= b.y1 - b.y0 && overlaps(b, a) && pokesOut(b, a, 4) && (!door || b.y1 <= box(door).y0 + 1);
  });
}
function hangingRing(d: ShapeDoc, roof: Shape): Shape | undefined {
  const r = box(roof);
  return of(d, 'torus').find((t) => {
    const b = box(t);
    return turned90(t) && b.y0 < r.y1 && b.y0 > r.y0 + (r.y1 - r.y0) / 2 && b.y1 > r.y1 && near(b.cx, r.cx, 5) && near(b.cz, r.cz, 8);
  });
}

const WOOD = '#8b5a36';

function birdhouseStages(): Shape[][] {
  const h = shape('box', { id: 'b-house', size: { x: 60, y: 70, z: 60 }, color: WOOD });
  const hollow = shape('box', { id: 'b-hollow', hole: true, color: '#9aa4ad', size: { x: 54, y: 68, z: 54 }, pos: { x: 0, y: 3, z: 0 } });
  const roof = shape('roof', { id: 'b-roof', size: { x: 72, y: 30, z: 72 }, pos: { x: 0, y: 70, z: 0 }, color: RED });
  const door = shape('cylinder', { id: 'b-door', hole: true, color: '#9aa4ad', size: { x: 30, y: 12, z: 30 }, rot: { x: 90, y: 0, z: 0 }, pos: { x: 0, y: 36, z: 30 } });
  const stick = shape('cylinder', { id: 'b-perch', size: { x: 6, y: 24, z: 6 }, rot: { x: 90, y: 0, z: 0 }, pos: { x: 0, y: 7, z: 30 }, color: YELLOW });
  const ring = shape('torus', { id: 'b-ring', size: { x: 16, y: 3, z: 16 }, rot: { x: 0, y: 0, z: 90 }, pos: { x: 0, y: 96, z: 0 }, color: YELLOW, params: { thickness: 0.3 } });
  const s1 = [h];
  const s2 = [...s1, hollow];
  const s3 = [...s2, roof];
  const s4 = [...s3, door];
  const s5 = [...s4, stick];
  const s6 = [...s5, ring];
  const g = makeGroup(clone(s6));
  return [s1, s2, s3, s4, s5, s6, g ? [{ ...g, id: 'b-group' }] : s6].map(clone);
}

const BIRDHOUSE: Tutorial = {
  id: 'tut-birdhouse',
  title: 'Birdhouse',
  blurb: 'A hollow wooden house with a roof, a round door, a perch to land on and a ring to hang it from a branch.',
  level: 'In between',
  minutes: 20,
  skills: ['Hollowing with a box hole', 'Wall thickness', 'Holes through a wall', 'Turning and stacking'],
  stages: birdhouseStages,
  steps: [
    {
      text: 'Add a box for the house: at least 50 mm wide and deep, and 60 mm or more tall.',
      hint: 'Click Box and set W 60, H 70, D 60. Brown looks like wood.',
      done: (d) => !!house(d),
    },
    {
      text: 'Hollow it out: a box hole inside, leaving walls and a floor at least 2 mm thick, open at the top.',
      hint: 'Add a Box hole and make it 6 mm smaller than the house in W and D (54 × 54). Lift it 3 mm for the floor and make it as tall as the house, so it reaches the top. Line both up in the middle.',
      done: (d) => {
        const h = house(d);
        return !!h && !!hollowedBy(d, h);
      },
    },
    {
      text: 'Put a roof on top that covers the whole house.',
      hint: 'Add a Roof, make it a little bigger than the house (W 72, D 72, H 30) and set its Lift to the house height (70). Centre it with Line up → Middle.',
      done: (d) => {
        const h = house(d);
        return !!h && !!roofOn(d, h);
      },
    },
    {
      text: 'Cut the door: a round hole about 30 mm across, through the front wall, in the top half.',
      hint: 'Add a Round hole: W 30, D 30, H 12, Turn X 90 so it lies on its side, Lift 30. Hold Shift and click the house too, then Line up left-right → Middle. Now pick only the hole and nudge it with the arrow keys (Shift+arrow = 10 mm) until it pokes out of the front wall.',
      done: (d) => {
        const h = house(d);
        return !!h && !!entrance(d, h);
      },
    },
    {
      text: 'Add a perch under the door: a thin cylinder lying down, sticking out of the front.',
      hint: 'Add a Cylinder: W 6, D 6, H 24, Turn X 90, Lift 7. Shift+click the house too and Line up left-right → Middle, then pick only the perch and nudge it with the arrow keys until it sticks out of the front, just below the door.',
      done: (d) => {
        const h = house(d);
        return !!h && !!perch(d, h, entrance(d, h));
      },
    },
    {
      text: 'Add a ring on the top of the roof to hang it up.',
      hint: 'Add a Ring: W 16, D 16, H 3, Turn Z 90 so it stands up along the ridge, Lift 96. Hold Shift and click the roof too, then Line up left-right → Middle and back-front → Middle.',
      done: (d) => {
        const h = house(d);
        const r = h && roofOn(d, h);
        return !!r && !!hangingRing(d, r);
      },
    },
    {
      text: 'Select everything and press Group to cut the holes and join it into one birdhouse.',
      hint: 'Drag a rectangle around all of it and press Group. The grey holes cut the house for real.',
      done: (d) => groups(d).some((g) => {
        const k = inside(g);
        return k.some((c) => c.kind === 'box' && !c.hole) && k.some((c) => c.kind === 'roof') && k.filter((c) => c.hole).length >= 2 && k.some((c) => c.kind === 'torus');
      }),
    },
  ],
};

export const TUTORIALS: Tutorial[] = [ROCKET, BIRDHOUSE];
export const isTutorial = (l: Lesson | null | undefined): l is Tutorial => !!l && 'stages' in l;
