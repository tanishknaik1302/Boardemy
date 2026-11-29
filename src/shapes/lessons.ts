/** Guided lessons. Each step is checked automatically against the current design. */
import { bounds, flatten } from './geometry';
import { KEY_BOARD, kv } from './store';
import { TUTORIALS } from './tutorials';
import { DEFAULT_COLOR, type Lesson, type Shape, type ShapeDoc } from './types';

const all = (doc: ShapeDoc) => flatten(doc.shapes);
const byKind = (doc: ShapeDoc, kind: Shape['kind']) => all(doc).filter((s) => s.kind === kind);
const top = (s: Shape) => s.pos.y + s.size.y;
const overlapXZ = (a: Shape, b: Shape) => {
  const x = bounds(a);
  const y = bounds(b);
  return x.min.x < y.max.x && x.max.x > y.min.x && x.min.z < y.max.z && x.max.z > y.min.z;
};
const overlapY = (a: Shape, b: Shape) => a.pos.y < top(b) && top(a) > b.pos.y;
const groups = (doc: ShapeDoc) => doc.shapes.filter((s) => s.kind === 'group');
const inside = (g: Shape) => (g.children ? flatten(g.children) : []);

export const LESSONS: Lesson[] = [
  {
    id: 'first-shape',
    title: 'Your first shape',
    blurb: 'Drop a box, give it a colour and stretch it tall.',
    steps: [
      { text: 'Add a box to the workplane.', hint: 'In the Shapes list, click the red Box. It lands in the middle of the grid.', done: (d) => byKind(d, 'box').length > 0 },
      { text: 'Change the box to a new colour.', hint: 'Click the box, then pick any colour circle that is not red in the panel on the top right.', done: (d) => byKind(d, 'box').some((b) => b.color.toLowerCase() !== DEFAULT_COLOR) },
      { text: 'Make the box at least 40 mm tall.', hint: 'Drag the white square on top of the box upwards, or type 40 into the H box in the panel.', done: (d) => byKind(d, 'box').some((b) => b.size.y >= 40) },
    ],
  },
  {
    id: 'house',
    title: 'Build a house',
    blurb: 'A box for the walls, a roof on top, then join them together.',
    steps: [
      { text: 'Add a box and make it at least 28 mm wide and 28 mm deep.', hint: 'Add a Box, then drag a corner square outwards, or type 30 into W and D.', done: (d) => byKind(d, 'box').some((b) => b.size.x >= 28 && b.size.z >= 28) },
      { text: 'Add a roof.', hint: 'Click the Roof in the Shapes list. Drag it onto the top of your box.', done: (d) => byKind(d, 'roof').length > 0 },
      {
        text: 'Sit the roof right on top of the box.',
        hint: 'Drop the roof onto the box and it stacks by itself. Or set the roof Elevation to the height of the box.',
        done: (d) => byKind(d, 'roof').some((r) => byKind(d, 'box').some((b) => Math.abs(r.pos.y - top(b)) <= 1.5 && overlapXZ(r, b))),
      },
      {
        text: 'Select both and press Group.',
        hint: 'Drag a rectangle around both shapes (or hold Shift and click each), then press the Group button at the top.',
        done: (d) => groups(d).some((g) => inside(g).some((c) => c.kind === 'box') && inside(g).some((c) => c.kind === 'roof')),
      },
    ],
  },
  {
    id: 'hole',
    title: 'Make a hole',
    blurb: 'Holes cut shapes away. Drill a round hole through a box.',
    steps: [
      { text: 'Add a box.', hint: 'Click the Box in the Shapes list.', done: (d) => byKind(d, 'box').length > 0 },
      { text: 'Add a cylinder and turn it into a hole.', hint: 'Click the Cylinder, then switch on Hole in the panel on the top right. It turns grey and see-through.', done: (d) => byKind(d, 'cylinder').some((c) => c.hole) },
      {
        text: 'Move the hole so it pokes through the box.',
        hint: 'Drag the grey cylinder onto the box. Make it taller than the box so it goes all the way through.',
        done: (d) => byKind(d, 'cylinder').some((c) => c.hole && byKind(d, 'box').some((b) => overlapXZ(c, b) && overlapY(c, b))),
      },
      {
        text: 'Select both and press Group to cut the hole.',
        hint: 'Drag a rectangle around both, then press Group at the top. The hole is cut out for real.',
        done: (d) => groups(d).some((g) => inside(g).some((c) => c.hole) && inside(g).some((c) => !c.hole)),
      },
    ],
  },
  {
    id: 'snowman',
    title: 'Snowman',
    blurb: 'Stack three spheres, big at the bottom and small on top.',
    steps: [
      { text: 'Add three spheres.', hint: 'Click the Sphere in the Shapes list three times. Drag them apart so you can see each one.', done: (d) => byKind(d, 'sphere').length >= 3 },
      {
        text: 'Stack them one on top of the other.',
        hint: 'Drag a sphere onto another one and it lands on top. Line up the middles by typing the same X and Z.',
        done: (d) => stacked(byKind(d, 'sphere')),
      },
      {
        text: 'Make them smaller as they go up.',
        hint: 'Drag the corner squares of each sphere: the bottom one biggest, the top one smallest.',
        done: (d) => {
          const chain = stackOrder(byKind(d, 'sphere'));
          return !!chain && chain.every((s, i) => i === 0 || s.size.x < chain[i - 1]!.size.x);
        },
      },
    ],
  },
  {
    id: 'keychain',
    title: 'Name keychain',
    blurb: 'Write your name, back it with a plate and punch a hole for the ring.',
    steps: [
      { text: 'Add a text shape and change the words to your name.', hint: 'Click Text in the Shapes list, then type your name in the Text box in the panel on the top right.', done: (d) => byKind(d, 'text').some((t) => (t.params.text ?? 'Hi').trim() !== 'Hi' && (t.params.text ?? '').trim() !== '') },
      {
        text: 'Add a flat box under the name as a plate.',
        hint: 'Add a Box, make it wide and thin, and place it so the letters sit on its top.',
        done: (d) => byKind(d, 'text').some((t) => byKind(d, 'box').some((b) => Math.abs(top(b) - t.pos.y) <= 1.5 && overlapXZ(t, b))),
      },
      { text: 'Add a cylinder hole for the keyring.', hint: 'Add a Cylinder and switch on Hole. Make it small and put it at one end of the plate.', done: (d) => byKind(d, 'cylinder').some((c) => c.hole) },
      {
        text: 'Group the name, the plate and the hole together.',
        hint: 'Drag a rectangle around everything, then press Group at the top.',
        done: (d) => groups(d).some((g) => { const k = inside(g); return k.some((c) => c.kind === 'text') && k.some((c) => c.kind === 'box') && k.some((c) => c.hole); }),
      },
    ],
  },
  {
    id: 'enclosure',
    title: 'Print a box for your circuit',
    blurb: 'Capstone: a case that fits your PCB, with a hole for the USB cable.',
    steps: [
      {
        get text() {
          const b = board();
          return `Add a box at least ${Math.ceil(b.w + 6)} × ${Math.ceil(b.h + 6)} mm and 20 mm tall: room for your ${b.w.toFixed(0)} × ${b.h.toFixed(0)} mm board plus the walls.`;
        },
        hint: 'Add a Box and type the sizes into W, D and H. Your board size comes from the "Make it a PCB" lesson (an Arduino Uno is 69 × 53 mm).',
        done: (d) => byKind(d, 'box').some((s) => !s.hole && fitsAround(s)),
      },
      {
        text: 'Hollow it out: add a box hole inside, big enough for the board, leaving walls and a floor at least 1.5 mm thick.',
        hint: 'Add a Box hole. Make it 3 mm smaller than the box in W and D, lift it 2 mm (the floor) and make it poke out of the top, so the box stays open.',
        done: (d) => byKind(d, 'box').some((s) => !s.hole && byKind(d, 'box').some((h) => h.hole && hollows(s, h))),
      },
      {
        text: 'Add a round hole through one wall for the USB cable.',
        hint: 'Add a Cylinder, switch on Hole, turn it 90° so it lies on its side, and push it through a wall near the floor. About 12 mm across fits a USB plug.',
        done: (d) => byKind(d, 'box').some((s) => !s.hole && byKind(d, 'cylinder').some((c) => c.hole && throughWall(s, c))),
      },
      {
        text: 'Select everything and press Group to cut the holes. Then press Print it!',
        hint: 'Drag a rectangle around the box and both holes, press Group, then Print it on the top right to save the 3D-printer file.',
        done: (d) => groups(d).some((g) => { const k = inside(g); return k.some((c) => c.kind === 'box' && !c.hole) && k.filter((c) => c.hole).length >= 2; }),
      },
    ],
  },
];

/** The board the case is for: from the PCB lesson, or an Arduino Uno. */
function board(): { w: number; h: number } {
  const b = kv.get<{ w: number; h: number } | null>(KEY_BOARD, null);
  return b && b.w > 0 && b.h > 0 ? b : { w: 68.6, h: 53.3 };
}
/** Big enough for the board (either way round) plus 3 mm walls, and at least 20 mm tall. */
function fitsAround(s: Shape): boolean {
  const b = board();
  const ok = (w: number, d: number) => w >= b.w + 6 - 0.5 && d >= b.h + 6 - 0.5;
  return (ok(s.size.x, s.size.z) || ok(s.size.z, s.size.x)) && s.size.y >= 19.5;
}
/** The hole sits inside the box with walls and a floor of 1.5 mm or more, is open at the top and fits the board. */
function hollows(s: Shape, h: Shape): boolean {
  const a = bounds(s);
  const c = bounds(h);
  const wall = 1.5 - 0.05;
  const b = board();
  const w = c.max.x - c.min.x;
  const dd = c.max.z - c.min.z;
  const fits = (w >= b.w - 0.5 && dd >= b.h - 0.5) || (w >= b.h - 0.5 && dd >= b.w - 0.5);
  return c.min.x >= a.min.x + wall && c.max.x <= a.max.x - wall && c.min.z >= a.min.z + wall && c.max.z <= a.max.z - wall && c.min.y >= a.min.y + wall && c.max.y >= a.max.y && fits;
}
/** A hole that overlaps the box and pokes out through one of its side walls. */
function throughWall(s: Shape, h: Shape): boolean {
  const a = bounds(s);
  const c = bounds(h);
  const overlaps = c.min.x < a.max.x && c.max.x > a.min.x && c.min.z < a.max.z && c.max.z > a.min.z && c.min.y < a.max.y && c.max.y > a.min.y;
  const pokes = c.min.x < a.min.x || c.max.x > a.max.x || c.min.z < a.min.z || c.max.z > a.max.z;
  return overlaps && pokes && c.min.y < a.max.y - 2;
}

/** Spheres sorted from the bottom up, or null if they are not one tidy stack. */
function stackOrder(spheres: Shape[]): Shape[] | null {
  if (spheres.length < 3) return null;
  const sorted = [...spheres].sort((a, b) => a.pos.y - b.pos.y);
  for (let i = 1; i < sorted.length; i++) {
    const below = sorted[i - 1]!;
    const s = sorted[i]!;
    const lo = top(below) - 0.4 * s.size.y; // sinking in a little is fine
    const hi = top(below) + 2;
    if (s.pos.y < lo || s.pos.y > hi) return null;
    if (Math.hypot(s.pos.x - below.pos.x, s.pos.z - below.pos.z) > 4) return null;
  }
  return sorted;
}
const stacked = (spheres: Shape[]) => stackOrder(spheres) !== null;

export interface LessonState {
  stepIndex: number;
  doneFlags: boolean[];
  finished: boolean;
}

export class LessonRunner {
  current: Lesson | null = null;
  onChange?: (state: LessonState) => void;
  onDone?: (lesson: Lesson) => void;
  private finishedFired = false;

  start(id: string): void {
    this.current = LESSONS.find((l) => l.id === id) ?? TUTORIALS.find((t) => t.id === id) ?? null;
    this.finishedFired = false;
  }

  stop(): void {
    this.current = null;
    this.finishedFired = false;
  }

  evaluate(doc: ShapeDoc): LessonState {
    const lesson = this.current;
    if (!lesson) return { stepIndex: 0, doneFlags: [], finished: false };
    const doneFlags = lesson.steps.map((s) => {
      try {
        return s.done(doc);
      } catch {
        return false;
      }
    });
    const first = doneFlags.indexOf(false);
    const state: LessonState = { stepIndex: first === -1 ? lesson.steps.length : first, doneFlags, finished: first === -1 };
    this.onChange?.(state);
    if (state.finished && !this.finishedFired) {
      this.finishedFired = true;
      this.onDone?.(lesson);
    }
    return state;
  }
}
