/**
 * Example designs for SANDBOX, made to be simulated. Machines are assemblies (made with Assemble): their
 * parts move together and their wheels turn. Loose parts (blocks, dominoes, a ball) are separate, so
 * they can be knocked over, pushed and stacked.
 */
import { makeGroup } from '../shapes/geometry';
import type { Shape, ShapeKind } from '../shapes/types';

export interface Example {
  id: string;
  title: string;
  blurb: string;
  /** What to try once it is open (shown as a toast and on the card). */
  tryThis: string;
  shapes: () => Shape[];
}

let seq = 0;
function shape(kind: ShapeKind, o: Partial<Shape>): Shape {
  return {
    id: `ex${++seq}`, kind, pos: { x: 0, y: 0, z: 0 }, size: { x: 20, y: 20, z: 20 }, rot: { x: 0, y: 0, z: 0 },
    color: '#e8453c', hole: false, params: kind === 'cylinder' || kind === 'cone' ? { sides: 32 } : {}, flip: { x: false, y: false, z: false }, ...o,
  };
}
/** Join parts into an assembly: one machine whose parts move together, wheels still turning. */
export function assemble(parts: Shape[]): Shape | null {
  const g = makeGroup(structuredClone(parts));
  return g ? { ...g, assembly: true } : null;
}
/** A wheel: a cylinder `d` across and `w` wide, turned so it rolls along X, with its centre at (x, d/2, z). */
const wheel = (x: number, z: number, d: number, w: number, color = '#2b2f33') =>
  shape('cylinder', { size: { x: d, y: w, z: d }, rot: { x: 90, y: 0, z: 0 }, pos: { x, y: d / 2 - w / 2, z }, color });
const cube = (x: number, y: number, z: number, color: string, s = 20) => shape('box', { size: { x: s, y: s, z: s }, pos: { x, y, z }, color });
const only = <T,>(x: T | null): T[] => (x ? [x] : []);

const RED = '#e8453c';
const BLUE = '#3c8de0';
const YELLOW = '#f7d23e';
const GREEN = '#5bba47';
const ORANGE = '#f39c34';
const GREY = '#8b939b';
const PINK = '#ee6fa8';
const TEAL = '#2fb5a5';
const WHITE = '#f2f2f2';

export const EXAMPLES: Example[] = [
  {
    id: 'car',
    title: 'Car',
    blurb: 'A chassis, a cabin and four wheels, joined with Assemble so it drives as one car.',
    tryThis: 'Press Simulate and drive with W A S D. Add a Ramp and jump it!',
    shapes: () =>
      only(
        assemble([
          shape('box', { size: { x: 80, y: 6, z: 40 }, pos: { x: 0, y: 9, z: 0 }, color: RED }),
          shape('box', { size: { x: 36, y: 16, z: 32 }, pos: { x: -6, y: 15, z: 0 }, color: BLUE }),
          wheel(26, 24, 24, 8),
          wheel(-26, 24, 24, 8),
          wheel(26, -24, 24, 8),
          wheel(-26, -24, 24, 8),
        ]),
      ),
  },
  {
    id: 'rover',
    title: 'Six-wheel rover',
    blurb: 'A Mars-rover style machine: six wheels, a solar panel and a mast with an antenna.',
    tryThis: 'Press Simulate, add a Bump and drive over it: six wheels keep it steady.',
    shapes: () =>
      only(
        assemble([
          shape('box', { size: { x: 110, y: 8, z: 50 }, pos: { x: 0, y: 10, z: 0 }, color: WHITE }),
          shape('box', { size: { x: 60, y: 3, z: 44 }, pos: { x: 14, y: 18, z: 0 }, color: BLUE }),
          shape('cylinder', { size: { x: 6, y: 40, z: 6 }, pos: { x: -32, y: 18, z: 0 }, color: GREY }),
          shape('cone', { size: { x: 20, y: 10, z: 20 }, pos: { x: -32, y: 58, z: 0 }, color: ORANGE }),
          ...[-40, 0, 40].flatMap((x) => [wheel(x, 31, 26, 10, GREY), wheel(x, -31, 26, 10, GREY)]),
        ]),
      ),
  },
  {
    id: 'bulldozer',
    title: 'Bulldozer and blocks',
    blurb: 'A bulldozer with a front blade, and a pile of loose blocks to push around.',
    tryThis: 'Press Simulate and drive into the blocks with W. The blocks are loose parts, so they tumble.',
    shapes: () => [
      ...only(
        assemble([
          shape('box', { size: { x: 60, y: 22, z: 44 }, pos: { x: 0, y: 8, z: 0 }, color: YELLOW }),
          shape('box', { size: { x: 24, y: 18, z: 30 }, pos: { x: -14, y: 30, z: 0 }, color: GREY }),
          shape('box', { size: { x: 5, y: 22, z: 60 }, pos: { x: 36, y: 1, z: 0 }, color: GREY }),
          shape('box', { size: { x: 8, y: 6, z: 12 }, pos: { x: 32, y: 14, z: 0 }, color: GREY }),
          wheel(18, 27, 18, 8),
          wheel(-18, 27, 18, 8),
          wheel(18, -27, 18, 8),
          wheel(-18, -27, 18, 8),
        ]),
      ),
      ...[-24, 0, 24].map((z, i) => cube(110, 0, z, [RED, BLUE, GREEN][i]!)),
      ...[-12, 12].map((z, i) => cube(110, 20, z, [ORANGE, PINK][i]!)),
      cube(110, 40, 0, TEAL),
    ],
  },
  {
    id: 'dominoes',
    title: 'Dominoes',
    blurb: 'Ten loose dominoes standing in a row. Tip the first one and watch the chain.',
    tryThis: 'Press Simulate, click the first domino and press +X (or drag it).',
    shapes: () => Array.from({ length: 10 }, (_, i) => shape('box', { size: { x: 5, y: 38, z: 20 }, pos: { x: i * 22, y: 0, z: 0 }, color: i % 2 ? WHITE : RED })),
  },
  {
    id: 'tower',
    title: 'Block tower and ball',
    blurb: 'A tower of loose blocks and a heavy ball. Roll the ball into the tower.',
    tryThis: 'Press Simulate, click the ball and press +X a few times, or grab it and throw it.',
    shapes: () => {
      const out: Shape[] = [];
      const colours = [RED, ORANGE, YELLOW, GREEN, BLUE, PINK];
      for (let level = 0; level < 5; level++) {
        for (let i = 0; i < 3; i++) {
          const along = (i - 1) * 21;
          out.push(level % 2 ? cube(along, level * 20, 0, colours[(level + i) % 6]!) : cube(0, level * 20, along, colours[(level + i) % 6]!));
        }
      }
      out.push(shape('sphere', { size: { x: 36, y: 36, z: 36 }, pos: { x: -120, y: 0, z: 0 }, color: GREY }));
      return out;
    },
  },
  {
    id: 'ramp',
    title: 'Ball on a ramp',
    blurb: 'A ball at the top of a long ramp, with three dominoes waiting at the bottom.',
    tryThis: 'Press Simulate and watch it roll. Try Moon gravity, or slow motion.',
    shapes: () => [
      shape('wedge', { size: { x: 180, y: 60, z: 60 }, pos: { x: 0, y: 0, z: 0 }, color: ORANGE }),
      shape('sphere', { size: { x: 22, y: 22, z: 22 }, pos: { x: -74, y: 58, z: 0 }, color: BLUE }),
      ...[0, 1, 2].map((i) => shape('box', { size: { x: 5, y: 34, z: 26 }, pos: { x: 118 + i * 20, y: 0, z: 0 }, color: i % 2 ? WHITE : GREEN })),
    ],
  },
];
