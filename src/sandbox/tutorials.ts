/**
 * Extra tutorials that live only in SANDBOX: Snowman, Robot, Table and Mug. They have the same shape as the
 * BOARDEMY ones in src/shapes/tutorials.ts (steps that tick themselves + `stages` for "Show me this step"),
 * so the existing lesson card shows them with no changes.
 */
import { bounds, flatten, makeGroup } from '../shapes/geometry';
import type { Tutorial } from '../shapes/tutorials';
import { assemble } from './examples';
import type { Shape, ShapeDoc, ShapeKind } from '../shapes/types';

/* ───────── helpers ───────── */
const all = (d: ShapeDoc) => flatten(d.shapes);
const of = (d: ShapeDoc, kinds: ShapeKind | ShapeKind[], hole = false) => {
  const ks = Array.isArray(kinds) ? kinds : [kinds];
  return all(d).filter((s) => ks.includes(s.kind) && s.hole === hole);
};
const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;
const turned90 = (s: Shape) => [s.rot.x, s.rot.z].some((r) => near(((Math.abs(r) % 180) + 180) % 180, 90, 12));
function box(s: Shape) {
  const b = bounds(s);
  return { x0: b.min.x, x1: b.max.x, y0: b.min.y, y1: b.max.y, z0: b.min.z, z1: b.max.z, cx: (b.min.x + b.max.x) / 2, cy: (b.min.y + b.max.y) / 2, cz: (b.min.z + b.max.z) / 2 };
}
type Box = ReturnType<typeof box>;
/** Overlapping or touching (within `pad` mm). */
const touches = (a: Box, b: Box, pad = 1) =>
  a.x0 < b.x1 + pad && a.x1 > b.x0 - pad && a.y0 < b.y1 + pad && a.y1 > b.y0 - pad && a.z0 < b.z1 + pad && a.z1 > b.z0 - pad;
/** `a` sits on top of `b`: its bottom is at b's top (or sunk a little into it) and it is roughly centred. */
function sitsOn(a: Shape, b: Shape, sink = 0.35, offCentre = 4) {
  const ab = box(a);
  const bb = box(b);
  return ab.y0 <= bb.y1 + 1.5 && ab.y0 >= bb.y1 - (bb.y1 - bb.y0) * sink && near(ab.cx, bb.cx, offCentre) && near(ab.cz, bb.cz, offCentre);
}
const onFloor = (s: Shape) => box(s).y0 <= 1.5;
const onlyOneGroup = (d: ShapeDoc) => d.shapes.length === 1 && d.shapes[0]?.kind === 'group';

let seq = 0;
function shape(kind: ShapeKind, o: Partial<Shape>): Shape {
  return {
    id: `sbt${++seq}`, kind, pos: { x: 0, y: 0, z: 0 }, size: { x: 20, y: 20, z: 20 }, rot: { x: 0, y: 0, z: 0 },
    color: '#e8453c', hole: false, params: kind === 'cylinder' || kind === 'cone' ? { sides: 32 } : {}, flip: { x: false, y: false, z: false }, ...o,
  };
}
const clone = (list: Shape[]) => structuredClone(list);
const grouped = (id: string, list: Shape[]) => {
  const g = makeGroup(clone(list));
  return g ? [{ ...g, id }] : list;
};
const WHITE = '#f2f2f2';
const BLACK = '#2b2f33';
const ORANGE = '#f39c34';
const GREY = '#8b939b';
const BLUE = '#3c8de0';
const BROWN = '#8b5a36';
const RED = '#e8453c';
const TEAL = '#2fb5a5';

/* ───────── snowman ───────── */
function snow(d: ShapeDoc) {
  const balls = of(d, 'sphere');
  const base = balls.filter((s) => s.size.x >= 30 && onFloor(s)).sort((a, b) => b.size.x - a.size.x)[0];
  const mid = base && balls.find((s) => s !== base && s.size.x < base.size.x && sitsOn(s, base));
  const head = mid && balls.find((s) => s !== mid && s !== base && s.size.x < mid.size.x && sitsOn(s, mid));
  return { base, mid, head };
}
const SNOWMAN: Tutorial = {
  id: 'sbt-snowman',
  title: 'Snowman',
  blurb: 'Three snowballs stacked up, a carrot nose and a top hat.',
  level: 'Easy',
  minutes: 8,
  skills: ['Stacking', 'Lift', 'Turning shapes'],
  steps: [
    { text: 'Add a big ball: a sphere at least 30 mm wide, sitting on the workplane.', hint: 'Click Sphere, then set W, D and H to 40 in the shape settings.', done: (d) => !!snow(d).base },
    { text: 'Put a smaller ball on top of it for the middle.', hint: 'Add a 30 mm sphere and set Lift to about 34, so it sinks a little into the big one. Keep x and y the same as the big ball.', done: (d) => !!snow(d).mid },
    { text: 'Add an even smaller ball on top for the head.', hint: 'A 22 mm sphere with Lift about 58 sits nicely on the middle ball.', done: (d) => !!snow(d).head },
    {
      text: 'Give it a carrot nose: a cone turned to point forwards, poking into the head.',
      hint: 'Add a Cone about 4 × 4 × 10, paint it orange, set Turn X to 90 and slide it to the front of the head.',
      done: (d) => {
        const h = snow(d).head;
        return !!h && of(d, 'cone').some((c) => turned90(c) && touches(box(c), box(h), 0.5));
      },
    },
    {
      text: 'Add a hat: a cylinder sitting on top of the head.',
      hint: 'A black cylinder about 14 wide and 14 tall, lifted to the top of the head. A wide, thin one underneath makes the brim.',
      done: (d) => {
        const h = snow(d).head;
        return !!h && of(d, 'cylinder').some((c) => sitsOn(c, h, 0.3, 5));
      },
    },
  ],
  stages() {
    const base = shape('sphere', { id: 'sn-base', size: { x: 40, y: 40, z: 40 }, color: WHITE });
    const mid = shape('sphere', { id: 'sn-mid', size: { x: 30, y: 30, z: 30 }, pos: { x: 0, y: 34, z: 0 }, color: WHITE });
    const head = shape('sphere', { id: 'sn-head', size: { x: 22, y: 22, z: 22 }, pos: { x: 0, y: 58, z: 0 }, color: WHITE });
    const nose = shape('cone', { id: 'sn-nose', size: { x: 4, y: 10, z: 4 }, pos: { x: 0, y: 64, z: 14 }, rot: { x: 90, y: 0, z: 0 }, color: ORANGE });
    const brim = shape('cylinder', { id: 'sn-brim', size: { x: 22, y: 2, z: 22 }, pos: { x: 0, y: 77, z: 0 }, color: BLACK });
    const hat = shape('cylinder', { id: 'sn-hat', size: { x: 14, y: 14, z: 14 }, pos: { x: 0, y: 78, z: 0 }, color: BLACK });
    const s1 = [base];
    const s2 = [...s1, mid];
    const s3 = [...s2, head];
    const s4 = [...s3, nose];
    const s5 = [...s4, brim, hat];
    return [s1, s2, s3, s4, s5].map(clone);
  },
};

/* ───────── robot ───────── */
function bot(d: ShapeDoc) {
  const boxes = of(d, 'box');
  const body = boxes.filter((s) => s.size.y >= 25 && onFloor(s)).sort((a, b) => b.size.y - a.size.y)[0];
  const head = body && boxes.find((s) => s !== body && s.size.x < body.size.x && sitsOn(s, body, 0.1, 5));
  return { body, head };
}
const ROBOT: Tutorial = {
  id: 'sbt-robot',
  title: 'Robot',
  blurb: 'A boxy robot with a head, two eyes, two arms and an antenna.',
  level: 'Easy',
  minutes: 10,
  skills: ['Lift', 'Placing on the front', 'Duplicate'],
  steps: [
    { text: 'Add a box for the body, at least 25 mm tall.', hint: 'Click Box and set H to 30.', done: (d) => !!bot(d).body },
    { text: 'Put a smaller box on top for the head.', hint: 'A box about 20 × 18 × 18, lifted to the top of the body (Lift = body height).', done: (d) => !!bot(d).head },
    {
      text: 'Give it two eyes: little spheres or cylinders on the front of the head.',
      hint: 'Add a small sphere, slide it to the front of the head, then Duplicate it and move the copy sideways.',
      done: (d) => {
        const h = bot(d).head;
        if (!h) return false;
        const hb = box(h);
        return of(d, ['sphere', 'cylinder']).filter((e) => touches(box(e), hb, 0.5) && box(e).cz >= hb.cz + (hb.z1 - hb.z0) * 0.25).length >= 2;
      },
    },
    {
      text: 'Add two arms: boxes or cylinders touching the left and right sides of the body.',
      hint: 'A tall thin box next to the body, then Duplicate it and move it to the other side.',
      done: (d) => {
        const { body, head } = bot(d);
        if (!body) return false;
        const bb = box(body);
        const arms = of(d, ['box', 'cylinder']).filter((s) => s !== body && s !== head && touches(box(s), bb));
        return arms.some((a) => box(a).cx < bb.x0 + 1) && arms.some((a) => box(a).cx > bb.x1 - 1);
      },
    },
    {
      text: 'Add an antenna on top of the head.',
      hint: 'A thin cylinder (3 × 3 × 10) on top of the head, with a small sphere on the end.',
      done: (d) => {
        const h = bot(d).head;
        if (!h) return false;
        const hb = box(h);
        return of(d, ['cylinder', 'cone']).some((a) => {
          const ab = box(a);
          return ab.y0 >= hb.y1 - 3 && ab.cx > hb.x0 && ab.cx < hb.x1 && ab.cz > hb.z0 && ab.cz < hb.z1;
        });
      },
    },
  ],
  stages() {
    const body = shape('box', { id: 'rb-body', size: { x: 30, y: 30, z: 20 }, color: GREY });
    const head = shape('box', { id: 'rb-head', size: { x: 20, y: 18, z: 18 }, pos: { x: 0, y: 30, z: 0 }, color: GREY });
    const eye = (id: string, x: number) => shape('sphere', { id, size: { x: 5, y: 5, z: 5 }, pos: { x, y: 39, z: 9 }, color: BLUE });
    const arm = (id: string, x: number) => shape('box', { id, size: { x: 6, y: 24, z: 8 }, pos: { x, y: 4, z: 0 }, color: RED });
    const ant = shape('cylinder', { id: 'rb-ant', size: { x: 3, y: 10, z: 3 }, pos: { x: 0, y: 48, z: 0 }, color: BLACK });
    const tip = shape('sphere', { id: 'rb-tip', size: { x: 6, y: 6, z: 6 }, pos: { x: 0, y: 57, z: 0 }, color: RED });
    const s1 = [body];
    const s2 = [...s1, head];
    const s3 = [...s2, eye('rb-eye1', -5), eye('rb-eye2', 5)];
    const s4 = [...s3, arm('rb-arm1', -18), arm('rb-arm2', 18)];
    const s5 = [...s4, ant, tip];
    return [s1, s2, s3, s4, s5].map(clone);
  },
};

/* ───────── table ───────── */
const top = (d: ShapeDoc) => of(d, 'box').filter((s) => s.size.x >= 40 && s.size.z >= 40 && s.size.y <= 8).sort((a, b) => b.size.x * b.size.z - a.size.x * a.size.z)[0];
function legs(d: ShapeDoc, t: Shape): Shape[] {
  const tb = box(t);
  return of(d, ['box', 'cylinder']).filter((l) => {
    if (l === t) return false;
    const lb = box(l);
    return lb.y0 <= 1.5 && near(lb.y1, tb.y0, 2.5) && lb.cx > tb.x0 && lb.cx < tb.x1 && lb.cz > tb.z0 && lb.cz < tb.z1;
  });
}
function corners(d: ShapeDoc, t: Shape): number {
  const tb = box(t);
  const q = new Set(legs(d, t).map((l) => `${box(l).cx < tb.cx ? 'L' : 'R'}${box(l).cz < tb.cz ? 'B' : 'F'}`));
  return q.size;
}
const TABLE: Tutorial = {
  id: 'sbt-table',
  title: 'Little table',
  blurb: 'A flat table top lifted up on four legs, then grouped into one piece of furniture.',
  level: 'Easy',
  minutes: 10,
  skills: ['Lift', 'Duplicate', 'Group'],
  steps: [
    { text: 'Add the table top: a flat box at least 40 mm wide and deep, and no more than 8 mm thick.', hint: 'Click Box and set W 60, D 40, H 4.', done: (d) => !!top(d) },
    { text: 'Lift the top up so it is at least 25 mm above the workplane.', hint: 'Set Lift to 30 in the shape settings.', done: (d) => { const t = top(d); return !!t && box(t).y0 >= 25; } },
    { text: 'Add a leg: a cylinder or box that goes from the workplane right up to the table top.', hint: 'A cylinder 5 × 5 wide and as tall as the Lift of the top (30), placed under one corner.', done: (d) => { const t = top(d); return !!t && box(t).y0 >= 25 && legs(d, t).length >= 1; } },
    { text: 'Add three more legs, one under each corner.', hint: 'Duplicate the leg (Ctrl+D) and move each copy to another corner.', done: (d) => { const t = top(d); return !!t && box(t).y0 >= 25 && corners(d, t) >= 4; } },
    { text: 'Pick everything and Group it into one table.', hint: 'Press Ctrl+A to pick all the shapes, then Group.', done: (d) => onlyOneGroup(d) && !!top(d) },
  ],
  stages() {
    const t0 = shape('box', { id: 'tb-top', size: { x: 60, y: 4, z: 40 }, color: BROWN });
    const t1 = { ...t0, pos: { x: 0, y: 30, z: 0 } };
    const leg = (id: string, x: number, z: number) => shape('cylinder', { id, size: { x: 5, y: 30, z: 5 }, pos: { x, y: 0, z }, color: BROWN });
    const l1 = leg('tb-l1', -25, -15);
    const s1 = [t0];
    const s2 = [t1];
    const s3 = [t1, l1];
    const s4 = [...s3, leg('tb-l2', 25, -15), leg('tb-l3', -25, 15), leg('tb-l4', 25, 15)];
    return [s1, s2, s3, s4, grouped('tb-group', s4)].map(clone);
  },
};

/* ───────── mug ───────── */
const mugBody = (d: ShapeDoc) => of(d, 'cylinder').filter((c) => c.size.x >= 25 && c.size.y >= 30).sort((a, b) => b.size.x - a.size.x)[0];
function mugHole(d: ShapeDoc, b: Shape) {
  const bb = box(b);
  return of(d, 'cylinder', true).find((h) => {
    const hb = box(h);
    return h.size.x < b.size.x && h.size.x >= b.size.x - 12 && near(hb.cx, bb.cx, 2) && near(hb.cz, bb.cz, 2);
  });
}
const MUG: Tutorial = {
  id: 'sbt-mug',
  title: 'Mug',
  blurb: 'Scoop out a cylinder with a round hole, keep its floor, and add a handle on the side.',
  level: 'In between',
  minutes: 12,
  skills: ['Holes', 'Lift', 'Turning shapes', 'Group'],
  steps: [
    { text: 'Add a cylinder for the mug: at least 25 mm wide and 30 mm tall.', hint: 'Click Cylinder and set W and D to 30, H to 34.', done: (d) => !!mugBody(d) },
    {
      text: 'Add a round hole in the middle, a little narrower than the mug.',
      hint: 'From Holes, click Round hole and give it W and D of 24, in the same spot as the mug.',
      done: (d) => { const b = mugBody(d); return !!b && !!mugHole(d, b); },
    },
    {
      text: 'Lift the hole a few millimetres so the mug keeps a floor, and make sure it pokes out of the top.',
      hint: 'Set the hole\'s Lift to 3 and its H to 34 or more.',
      done: (d) => {
        const b = mugBody(d);
        const h = b && mugHole(d, b);
        return !!b && !!h && box(h).y0 >= box(b).y0 + 2 && box(h).y1 >= box(b).y1 - 0.5;
      },
    },
    {
      text: 'Add a handle: a ring turned on its side, touching the side of the mug.',
      hint: 'Click Ring, set Turn X to 90, then slide it to the side of the mug so half of it sticks out.',
      done: (d) => {
        const b = mugBody(d);
        if (!b) return false;
        const bb = box(b);
        return of(d, 'torus').some((t) => turned90(t) && touches(box(t), bb, 0.5) && Math.hypot(box(t).cx - bb.cx, box(t).cz - bb.cz) >= b.size.x * 0.4);
      },
    },
    {
      text: 'Pick everything and Group it, so the hole scoops out the inside.',
      hint: 'Ctrl+A, then Group. Holes cut away whatever they overlap.',
      done: (d) => d.shapes.some((g) => g.kind === 'group' && flatten(g.children ?? []).some((s) => s.hole)),
    },
  ],
  stages() {
    const body = shape('cylinder', { id: 'mg-body', size: { x: 30, y: 34, z: 30 }, color: TEAL });
    const hole0 = shape('cylinder', { id: 'mg-hole', size: { x: 24, y: 34, z: 24 }, hole: true, color: '#9aa4ad' });
    const hole1 = { ...hole0, pos: { x: 0, y: 3, z: 0 }, size: { x: 24, y: 34, z: 24 } };
    const handle = shape('torus', { id: 'mg-handle', size: { x: 20, y: 4, z: 20 }, rot: { x: 90, y: 0, z: 0 }, pos: { x: 15, y: 7, z: 0 }, color: TEAL, params: { thickness: 0.25 } });
    const s1 = [body];
    const s2 = [body, hole0];
    const s3 = [body, hole1];
    const s4 = [body, hole1, handle];
    return [s1, s2, s3, s4, grouped('mg-group', s4)].map(clone);
  },
};

/* ───────── car on a racetrack (then Simulate) ───────── */
const isWheel = (s: Shape) => (s.kind === 'cylinder' || s.kind === 'torus' || s.kind === 'tube') && !s.hole && turned90(s);
/** The chassis: a flat solid box, longer than it is thick, lifted off the ground for the wheels. */
const chassis = (d: ShapeDoc) => of(d, 'box').filter((b) => b.size.y <= 12 && Math.max(b.size.x, b.size.z) >= 50 && Math.min(b.size.x, b.size.z) >= 25 && box(b).y0 >= 3).sort((a, b) => b.size.x * b.size.z - a.size.x * a.size.z)[0];
/** Wheels touching the chassis. */
const wheelsOn = (d: ShapeDoc, c: Shape) => of(d, ['cylinder', 'torus', 'tube']).filter((w) => isWheel(w) && touches(box(w), box(c), 1.5));
/** Wheels in all four corners: front and back, left and right of the chassis centre. */
function fourCorners(ws: Shape[], c: Shape) {
  const cb = box(c);
  const q = new Set(ws.map((w) => {
    const wb = box(w);
    return `${wb.cx > cb.cx ? 'R' : 'L'}${wb.cz > cb.cz ? 'F' : 'B'}`;
  }));
  return q.size === 4;
}

const CAR: Tutorial = {
  id: 'sb-car',
  title: 'Car on a racetrack',
  blurb: 'Build a car from a flat chassis and four wheels, then press Simulate: drive it with W A S D, jump it over a ramp, and watch it from the top, front and side.',
  level: 'In between',
  minutes: 15,
  skills: ['Turning shapes 90°', 'Placing parts at the corners', 'Assembly', 'Simulation and 2D views'],
  steps: [
    {
      text: 'Add the chassis: a flat box about 80 mm long, 40 mm wide and 6 mm thick, lifted 9 mm off the grid.',
      hint: 'Add a Box and set W 80, D 40, H 6 and Lift 9. The gap underneath is where the wheels go.',
      done: (d) => !!chassis(d),
    },
    {
      text: 'Add a wheel: a cylinder 24 mm across, turned 90° so it stands on its edge, touching the side of the chassis.',
      hint: 'Add a Cylinder, set W 24, D 24, H 8, then Turn X 90. Move it so its flat side touches the side of the chassis, near a corner.',
      done: (d) => {
        const c = chassis(d);
        return !!c && wheelsOn(d, c).length >= 1;
      },
    },
    {
      text: 'Give it four wheels, one at each corner: front and back, on both sides.',
      hint: 'Pick the wheel and press Duplicate three times, then move each copy to a corner. Use the arrow keys to nudge (Shift+arrow = 10 mm).',
      done: (d) => {
        const c = chassis(d);
        return !!c && fourCorners(wheelsOn(d, c), c);
      },
    },
    {
      text: 'Make the wheels touch the ground and all be the same size.',
      hint: 'Each wheel needs Lift 0 and the same W and D (24). Then the car stands flat on all four.',
      done: (d) => {
        const c = chassis(d);
        const ws = c ? wheelsOn(d, c) : [];
        return ws.length >= 4 && ws.every((w) => box(w).y0 <= 1.5 && near(w.size.x, ws[0]!.size.x, 1));
      },
    },
    {
      text: 'Add a cabin on top of the chassis.',
      hint: 'Add a Box (W 36, D 32, H 16) and set its Lift to the top of the chassis (15).',
      done: (d) => {
        const c = chassis(d);
        return !!c && of(d, ['box', 'roof', 'halfsphere', 'wedge']).some((b) => b !== c && box(b).y0 >= box(c).y1 - 1 && box(b).y0 <= box(c).y1 + 1.5 && touches(box(b), box(c), 1));
      },
    },
    {
      text: 'Select the whole car and press Assemble, so its parts move together. Then press ▶ Simulate and drive it!',
      hint: 'Drag a box round the whole car and press Assemble (next to Group). Group would melt it into one solid where the wheels cannot turn; Assemble keeps the wheels turning. In Simulate drive with W A S D, add a Ramp, and press 4 views to see it from the top, front and side.',
      done: (d) => d.shapes.some((g) => g.kind === 'group' && g.assembly === true && fourCorners((g.children ?? []).filter(isWheel), (g.children ?? []).find((c) => c.kind === 'box' && c.size.y <= 12) ?? g)),
    },
  ],
  stages: () => {
    const base = shape('box', { id: 'car-chassis', size: { x: 80, y: 6, z: 40 }, pos: { x: 0, y: 9, z: 0 }, color: RED });
    const wheel = (id: string, x: number, z: number) => shape('cylinder', { id, size: { x: 24, y: 8, z: 24 }, rot: { x: 90, y: 0, z: 0 }, pos: { x, y: 8, z }, color: BLACK });
    const w1 = wheel('car-w1', 26, 24);
    const ws = [w1, wheel('car-w2', -26, 24), wheel('car-w3', 26, -24), wheel('car-w4', -26, -24)];
    const cabin = shape('box', { id: 'car-cabin', size: { x: 36, y: 16, z: 32 }, pos: { x: -6, y: 15, z: 0 }, color: BLUE });
    const s1 = [base];
    const s2 = [base, w1];
    const s3 = [base, ...ws];
    const s4 = s3;
    const s5 = [...s3, cabin];
    const car = assemble(clone(s5));
    return [s1, s2, s3, s4, s5, car ? [{ ...car, id: 'car-assembly' }] : s5].map(clone);
  },
};

/* ───────── practice models for Simulate ───────── */
const YELLOW = '#f7d23e';
const GREEN = '#5bba47';
const PINK = '#ee6fa8';
/** A wheel: `d` across, `w` wide, turned to roll along X, standing on the floor at (x, z). */
const wheelAt = (id: string, x: number, z: number, d: number, w: number, color = BLACK) =>
  shape('cylinder', { id, size: { x: d, y: w, z: d }, rot: { x: 90, y: 0, z: 0 }, pos: { x, y: d / 2 - w / 2, z }, color });
const assembled = (id: string, list: Shape[]) => {
  const g = assemble(clone(list));
  return g ? [{ ...g, id }] : list;
};
/** Top-level assemblies whose parts include at least `n` wheels. */
const assemblyWith = (d: ShapeDoc, n: number, also: (k: Shape[]) => boolean = () => true) =>
  d.shapes.some((g) => g.kind === 'group' && g.assembly === true && (g.children ?? []).filter(isWheel).length >= n && also(g.children ?? []));
/** Loose parts: shapes that are not inside any group. */
const looseOf = (d: ShapeDoc, kinds: ShapeKind[]) => d.shapes.filter((s) => kinds.includes(s.kind) && !s.hole);
/** Which side of a body a part is on, across its long axis (+1 / −1). */
function sideOf(part: Shape, body: Shape) {
  const pb = box(part);
  const bb = box(body);
  const alongX = bb.x1 - bb.x0 >= bb.z1 - bb.z0;
  return alongX ? Math.sign(pb.cz - bb.cz) : Math.sign(pb.cx - bb.cx);
}

/* rover: six wheels, a mast with an antenna */
const roverChassis = (d: ShapeDoc) => of(d, 'box').filter((b) => b.size.y <= 12 && Math.max(b.size.x, b.size.z) >= 95 && Math.min(b.size.x, b.size.z) >= 35 && box(b).y0 >= 3).sort((a, b) => b.size.x * b.size.z - a.size.x * a.size.z)[0];
const mastOn = (d: ShapeDoc, c: Shape) => of(d, 'cylinder').find((m) => !turned90(m) && m.size.y >= 30 && sitsOn(m, c, 0.35, 999) && touches(box(m), box(c), 1));
const ROVER: Tutorial = {
  id: 'sb-rover',
  title: 'Practice: six-wheel rover',
  blurb: 'Build a Mars-rover style machine with six wheels and an antenna mast, assemble it, then drive it over bumps in Simulate.',
  level: 'Practice · Simulate',
  minutes: 15,
  skills: ['Even spacing with Duplicate', 'Assembly', 'Driving over obstacles'],
  steps: [
    {
      text: 'Add a long flat chassis: a box about 110 mm long, 50 mm wide and 8 mm thick, lifted 10 mm off the grid.',
      hint: 'Add a Box and set W 110, D 50, H 8 and Lift 10.',
      done: (d) => !!roverChassis(d),
    },
    {
      text: 'Give it six wheels, three down each side, touching the chassis.',
      hint: 'Make one wheel (Cylinder W 26, D 26, H 10, Turn X 90) against a side of the chassis, then Duplicate it. Space them evenly: front, middle and back on each side.',
      done: (d) => {
        const c = roverChassis(d);
        if (!c) return false;
        const ws = wheelsOn(d, c);
        return ws.filter((w) => sideOf(w, c) > 0).length >= 3 && ws.filter((w) => sideOf(w, c) < 0).length >= 3;
      },
    },
    {
      text: 'Put all six wheels on the ground, all the same size.',
      hint: 'Each wheel needs Lift 0 and the same W and D (26).',
      done: (d) => {
        const c = roverChassis(d);
        const ws = c ? wheelsOn(d, c) : [];
        return ws.length >= 6 && ws.every((w) => box(w).y0 <= 1.5 && near(w.size.x, ws[0]!.size.x, 1));
      },
    },
    {
      text: 'Add a mast: a thin cylinder standing up on the chassis, at least 30 mm tall.',
      hint: 'Add a Cylinder (W 6, D 6, H 40) and set its Lift to the top of the chassis (18).',
      done: (d) => {
        const c = roverChassis(d);
        return !!c && !!mastOn(d, c);
      },
    },
    {
      text: 'Put an antenna dish on top of the mast.',
      hint: 'Add a Cone (or a Dome) about 20 mm across and set its Lift to the top of the mast (58).',
      done: (d) => {
        const c = roverChassis(d);
        const m = c && mastOn(d, c);
        return !!m && of(d, ['cone', 'halfsphere', 'sphere']).some((t) => sitsOn(t, m, 0.4, 6));
      },
    },
    {
      text: 'Select the whole rover and press Assemble. Then Simulate: add a Bump and drive over it!',
      hint: 'Drag a box round everything and press Assemble. In Simulate, press + Bump and drive with W.',
      done: (d) => assemblyWith(d, 6),
    },
  ],
  stages: () => {
    const c = shape('box', { id: 'rv-chassis', size: { x: 110, y: 8, z: 50 }, pos: { x: 0, y: 10, z: 0 }, color: WHITE });
    const ws = [-40, 0, 40].flatMap((x, i) => [wheelAt(`rv-w${i}a`, x, 31, 26, 10, GREY), wheelAt(`rv-w${i}b`, x, -31, 26, 10, GREY)]);
    const mast = shape('cylinder', { id: 'rv-mast', size: { x: 6, y: 40, z: 6 }, pos: { x: -32, y: 18, z: 0 }, color: GREY });
    const dish = shape('cone', { id: 'rv-dish', size: { x: 20, y: 10, z: 20 }, pos: { x: -32, y: 58, z: 0 }, color: ORANGE });
    const s1 = [c];
    const s2 = [c, ...ws];
    const s4 = [...s2, mast];
    const s5 = [...s4, dish];
    return [s1, s2, s2, s4, s5, assembled('rv-assembly', s5)].map(clone);
  },
};

/* bulldozer: four wheels, a blade, and loose blocks to push */
const dozerBody = (d: ShapeDoc) => of(d, 'box').filter((b) => Math.max(b.size.x, b.size.z) >= 45 && b.size.y >= 15 && box(b).y0 >= 4).sort((a, b) => b.size.x * b.size.y * b.size.z - a.size.x * a.size.y * a.size.z)[0];
function bladeOn(d: ShapeDoc, b: Shape) {
  return of(d, 'box').find((p) => {
    if (p === b) return false;
    const thin = Math.min(p.size.x, p.size.z);
    const wide = Math.max(p.size.x, p.size.z);
    return thin <= 8 && wide >= 35 && p.size.y >= 15 && box(p).y0 <= 4 && touches(box(p), box(b), 1);
  });
}
const DOZER: Tutorial = {
  id: 'sb-dozer',
  title: 'Practice: bulldozer',
  blurb: 'Build a bulldozer with a front blade, assemble it, then make a pile of loose blocks and push them over in Simulate.',
  level: 'Practice · Simulate',
  minutes: 15,
  skills: ['Assembly vs loose parts', 'Pushing with physics', 'Stacking'],
  steps: [
    {
      text: 'Add the body: a box about 60 mm long, 44 mm wide and 22 mm tall, lifted 8 mm off the grid.',
      hint: 'Add a Box and set W 60, D 44, H 22 and Lift 8.',
      done: (d) => !!dozerBody(d),
    },
    {
      text: 'Add four wheels, one at each corner, touching the body.',
      hint: 'A wheel is a Cylinder W 18, D 18, H 8, Turn X 90, Lift 0. Duplicate it and move a copy to each corner, against the body’s sides.',
      done: (d) => {
        const b = dozerBody(d);
        return !!b && fourCorners(wheelsOn(d, b), b);
      },
    },
    {
      text: 'Add the blade: a thin, wide box standing at the front of the body, reaching down near the floor.',
      hint: 'Add a Box W 5, D 60, H 22, Lift 1, and push it against the front of the body.',
      done: (d) => {
        const b = dozerBody(d);
        return !!b && !!bladeOn(d, b);
      },
    },
    {
      text: 'Select the bulldozer (body, blade and wheels) and press Assemble.',
      hint: 'Drag a box round just the bulldozer and press Assemble. The blocks in the next step must stay loose.',
      done: (d) => assemblyWith(d, 4, (k) => k.some((p) => p.kind === 'box' && Math.min(p.size.x, p.size.z) <= 8 && p.size.y >= 15)),
    },
    {
      text: 'Make a pile of at least four loose blocks in front of it. Then Simulate and push them over!',
      hint: 'Add Boxes of 20 × 20 × 20 a little way in front of the blade and stack a few. Don’t group them. In Simulate drive into them with W.',
      done: (d) => looseOf(d, ['box']).filter((s) => Math.max(s.size.x, s.size.y, s.size.z) <= 35).length >= 4,
    },
  ],
  stages: () => {
    const body = shape('box', { id: 'dz-body', size: { x: 60, y: 22, z: 44 }, pos: { x: 0, y: 8, z: 0 }, color: YELLOW });
    const ws = [wheelAt('dz-w1', 18, 27, 18, 8), wheelAt('dz-w2', -18, 27, 18, 8), wheelAt('dz-w3', 18, -27, 18, 8), wheelAt('dz-w4', -18, -27, 18, 8)];
    const blade = shape('box', { id: 'dz-blade', size: { x: 5, y: 22, z: 60 }, pos: { x: 32.5, y: 1, z: 0 }, color: GREY });
    const blocks = [
      ...[-24, 0, 24].map((z, i) => shape('box', { id: `dz-b${i}`, size: { x: 20, y: 20, z: 20 }, pos: { x: 100, y: 0, z }, color: [RED, BLUE, GREEN][i]! })),
      ...[-12, 12].map((z, i) => shape('box', { id: `dz-c${i}`, size: { x: 20, y: 20, z: 20 }, pos: { x: 100, y: 20, z }, color: [ORANGE, PINK][i]! })),
    ];
    const s1 = [body];
    const s2 = [body, ...ws];
    const s3 = [...s2, blade];
    const s4 = assembled('dz-assembly', s3);
    return [s1, s2, s3, s4, [...s4, ...blocks]].map(clone);
  },
};

/* domino run: even spacing so each one hits the next */
const isDomino = (s: Shape) => s.kind === 'box' && !s.hole && Math.min(s.size.x, s.size.z) <= 8 && s.size.y >= 25 && s.size.y >= 3 * Math.min(s.size.x, s.size.z) && box(s).y0 <= 1.5;
/** The dominoes in a row (sorted along it), or null if they are not roughly in a straight line. */
function dominoRow(d: ShapeDoc): Shape[] | null {
  const ds = all(d).filter(isDomino);
  if (ds.length < 2) return null;
  const bs = ds.map(box);
  const spreadX = Math.max(...bs.map((b) => b.cx)) - Math.min(...bs.map((b) => b.cx));
  const spreadZ = Math.max(...bs.map((b) => b.cz)) - Math.min(...bs.map((b) => b.cz));
  const alongX = spreadX >= spreadZ;
  if ((alongX ? spreadZ : spreadX) > 15) return null;
  return [...ds].sort((a, b) => (alongX ? box(a).cx - box(b).cx : box(a).cz - box(b).cz));
}
function evenlySpaced(row: Shape[]) {
  for (let i = 1; i < row.length; i++) {
    const a = box(row[i - 1]!);
    const b = box(row[i]!);
    const gap = Math.hypot(b.cx - a.cx, b.cz - a.cz);
    const h = row[i - 1]!.size.y;
    // close enough to hit the next one when it falls, far enough not to touch
    if (gap < Math.min(row[i]!.size.x, row[i]!.size.z) + 2 || gap > h * 0.85) return false;
  }
  return true;
}
const DOMINOES: Tutorial = {
  id: 'sb-dominoes',
  title: 'Practice: domino run',
  blurb: 'Stand a row of dominoes up with the right spacing, keep them loose, then tip the first one in Simulate and watch the chain.',
  level: 'Practice · Simulate',
  minutes: 10,
  skills: ['Duplicate and spacing', 'Loose parts', 'Chain reactions'],
  steps: [
    {
      text: 'Add a domino: a thin, tall box standing on the grid (about 5 mm thick, 38 mm tall and 20 mm wide).',
      hint: 'Add a Box and set W 5, H 38, D 20. Its thin side faces the way the row will run.',
      done: (d) => all(d).some(isDomino),
    },
    {
      text: 'Make a straight row of at least 8 dominoes.',
      hint: 'Pick the domino and press Duplicate, then move the copy along the row with the arrow keys. Keep them in one line.',
      done: (d) => (dominoRow(d)?.length ?? 0) >= 8,
    },
    {
      text: 'Space them evenly: closer than the domino is tall, but not touching.',
      hint: 'About 20 mm apart works for 38 mm tall dominoes. If they are too far apart, one falls without reaching the next.',
      done: (d) => {
        const row = dominoRow(d);
        return !!row && row.length >= 8 && evenlySpaced(row);
      },
    },
    {
      text: 'Keep every domino loose (not grouped). Then press Simulate, click the first one and press +X!',
      hint: 'If you grouped them, pick the group and press Ungroup. Grouped or assembled dominoes would move as one block.',
      done: (d) => d.shapes.filter(isDomino).length >= 8,
    },
  ],
  stages: () => {
    const row = Array.from({ length: 10 }, (_, i) => shape('box', { id: `dm-${i}`, size: { x: 5, y: 38, z: 20 }, pos: { x: i * 22, y: 0, z: 0 }, color: i % 2 ? WHITE : RED }));
    const tooFar = row.map((s, i) => ({ ...s, pos: { ...s.pos, x: i * 40 } }));
    return [[row[0]!], tooFar, row, row].map(clone);
  },
};

/* ball run: a ramp, a ball at the top and targets at the bottom */
const rampOf = (d: ShapeDoc) => of(d, 'wedge').filter((w) => w.size.y >= 40 && box(w).y0 <= 1.5).sort((a, b) => b.size.y - a.size.y)[0];
function ballOnRamp(d: ShapeDoc, r: Shape) {
  const rb = box(r);
  return of(d, 'sphere').find((s) => s.size.x >= 14 && s.size.x <= 45 && touches(box(s), rb, 2) && box(s).y0 >= rb.y0 + (rb.y1 - rb.y0) * 0.45);
}
const BALLRUN: Tutorial = {
  id: 'sb-ballrun',
  title: 'Practice: ball run',
  blurb: 'Build a ramp, put a ball at the top and stand targets at the bottom. In Simulate, gravity does the rest.',
  level: 'Practice · Simulate',
  minutes: 10,
  skills: ['Slopes and gravity', 'Loose parts', 'Trying Moon gravity and slow motion'],
  steps: [
    {
      text: 'Add a ramp: a wedge at least 40 mm tall, standing on the grid.',
      hint: 'Add a Wedge and set W 180, H 60, D 60. The tall end is on the left.',
      done: (d) => !!rampOf(d),
    },
    {
      text: 'Put a ball near the top of the ramp, resting on the slope.',
      hint: 'Add a Sphere about 22 mm across. Move it over the tall end of the ramp and lift it so it just sits on the slope (Lift about 58 near the top).',
      done: (d) => {
        const r = rampOf(d);
        return !!r && !!ballOnRamp(d, r);
      },
    },
    {
      text: 'Stand at least three loose targets on the floor past the low end of the ramp. Then Simulate!',
      hint: 'Add thin boxes (W 5, H 34, D 26) a little past the low end. In Simulate try Moon gravity and Slow ×¼ too.',
      done: (d) => {
        const r = rampOf(d);
        if (!r) return false;
        const rb = box(r);
        return looseOf(d, ['box', 'cylinder']).filter((t) => {
          const tb = box(t);
          const out = tb.x0 > rb.x1 || tb.x1 < rb.x0 || tb.z0 > rb.z1 || tb.z1 < rb.z0;
          const dist = Math.max(tb.x0 - rb.x1, rb.x0 - tb.x1, tb.z0 - rb.z1, rb.z0 - tb.z1);
          return tb.y0 <= 1.5 && out && dist <= 120;
        }).length >= 3;
      },
    },
  ],
  stages: () => {
    const ramp = shape('wedge', { id: 'br-ramp', size: { x: 180, y: 60, z: 60 }, pos: { x: 0, y: 0, z: 0 }, color: ORANGE });
    const ball = shape('sphere', { id: 'br-ball', size: { x: 22, y: 22, z: 22 }, pos: { x: -74, y: 58, z: 0 }, color: BLUE });
    const targets = [0, 1, 2].map((i) => shape('box', { id: `br-t${i}`, size: { x: 5, y: 34, z: 26 }, pos: { x: 118 + i * 20, y: 0, z: 0 }, color: i % 2 ? WHITE : GREEN }));
    return [[ramp], [ramp, ball], [ramp, ball, ...targets]].map(clone);
  },
};

export const SANDBOX_TUTORIALS: Tutorial[] = [CAR, ROVER, DOZER, DOMINOES, BALLRUN, SNOWMAN, ROBOT, TABLE, MUG];
