/**
 * Extra tutorials that live only in SANDBOX: Snowman, Robot, Table and Mug. They have the same shape as the
 * BOARDEMY ones in src/shapes/tutorials.ts (steps that tick themselves + `stages` for "Show me this step"),
 * so the existing lesson card shows them with no changes.
 */
import { bounds, flatten, makeGroup } from '../shapes/geometry';
import type { Tutorial } from '../shapes/tutorials';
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

export const SANDBOX_TUTORIALS: Tutorial[] = [SNOWMAN, ROBOT, TABLE, MUG];
