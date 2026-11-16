/** Test designs used to compare the two CSG engines. Each one is a list of shapes to group. */
import type { Shape, ShapeKind } from '../shapes/types';

let n = 0;
const s = (kind: ShapeKind, o: Partial<Shape> = {}): Shape => ({
  id: `c${n++}`, kind, pos: { x: 0, y: 0, z: 0 }, size: { x: 20, y: 20, z: 20 }, rot: { x: 0, y: 0, z: 0 },
  color: '#e8453c', hole: false, params: {}, flip: { x: false, y: false, z: false }, ...o,
});

export interface TestDesign { id: string; title: string; note: string; children: Shape[] }

export const DESIGNS: TestDesign[] = [
  {
    id: 'hole', title: 'Box with a hole', note: 'A round hole straight through a box (lesson 3).',
    children: [s('box', { size: { x: 30, y: 20, z: 30 } }), s('cylinder', { hole: true, size: { x: 12, y: 30, z: 12 }, pos: { x: 0, y: -5, z: 0 } })],
  },
  {
    id: 'house', title: 'House', note: 'A blue box with a red roof resting exactly on top (lesson 2). Two colours.',
    children: [s('box', { color: '#3c8de0', size: { x: 30, y: 20, z: 30 } }), s('roof', { pos: { x: 0, y: 20, z: 0 }, size: { x: 30, y: 16, z: 30 } })],
  },
  {
    id: 'snowman', title: 'Snowman', note: 'Three white spheres sunk into each other, with an orange cone nose.',
    children: [
      s('sphere', { color: '#f2f2f2', size: { x: 30, y: 30, z: 30 } }),
      s('sphere', { color: '#f2f2f2', size: { x: 22, y: 22, z: 22 }, pos: { x: 0, y: 25, z: 0 } }),
      s('sphere', { color: '#f2f2f2', size: { x: 15, y: 15, z: 15 }, pos: { x: 0, y: 43, z: 0 } }),
      s('cone', { color: '#f39c34', size: { x: 4, y: 9, z: 4 }, rot: { x: 90, y: 0, z: 0 }, pos: { x: 0, y: 48, z: 9 } }),
    ],
  },
  {
    id: 'keychain', title: 'Name keychain', note: 'Raised letters on a plate with a hole for the ring (lesson 5).',
    children: [
      s('box', { color: '#8e5cc8', size: { x: 76, y: 4, z: 22 } }),
      s('text', { color: '#f7d23e', params: { text: 'MAKER' }, size: { x: 60, y: 4, z: 14 }, pos: { x: 5, y: 4, z: 0 } }),
      s('cylinder', { hole: true, size: { x: 6, y: 10, z: 6 }, pos: { x: -32, y: -2, z: 0 } }),
    ],
  },
  {
    id: 'star', title: 'Star with holes', note: 'A star cut by three round holes and a box hole.',
    children: [
      s('star', { color: '#f7d23e', size: { x: 50, y: 8, z: 50 } }),
      s('cylinder', { hole: true, size: { x: 8, y: 20, z: 8 }, pos: { x: 0, y: -5, z: -12 } }),
      s('cylinder', { hole: true, size: { x: 6, y: 20, z: 6 }, pos: { x: -10, y: -5, z: 6 } }),
      s('cylinder', { hole: true, size: { x: 6, y: 20, z: 6 }, pos: { x: 10, y: -5, z: 6 } }),
      s('box', { hole: true, size: { x: 4, y: 4, z: 60 }, pos: { x: 0, y: 6, z: 0 } }),
    ],
  },
  {
    id: 'heart', title: 'Heart and ring', note: 'A heart with a ring overlapping it and a tilted box cut out.',
    children: [
      s('heart', { color: '#ee6fa8', size: { x: 40, y: 8, z: 38 } }),
      s('torus', { color: '#2fb5a5', size: { x: 22, y: 6, z: 22 }, pos: { x: 0, y: 4, z: -14 } }),
      s('box', { hole: true, size: { x: 10, y: 20, z: 10 }, rot: { x: 0, y: 45, z: 20 }, pos: { x: 8, y: 0, z: 6 } }),
    ],
  },
  {
    id: 'tube', title: 'Pencil cup', note: 'A tube on a dome base with a sphere sunk into the side.',
    children: [
      s('tube', { color: '#5bba47', size: { x: 30, y: 40, z: 30 }, params: { wall: 0.2 }, pos: { x: 0, y: 3, z: 0 } }),
      s('cylinder', { color: '#5bba47', size: { x: 30, y: 4, z: 30 } }),
      s('sphere', { color: '#f39c34', size: { x: 14, y: 14, z: 14 }, pos: { x: 15, y: 20, z: 0 } }),
    ],
  },
];
