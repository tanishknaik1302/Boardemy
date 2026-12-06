/**
 * The Blocks panel: Google Blockly with shape blocks (add a shape, change it, patterns, group / clear) plus
 * Blockly's own loops, logic, maths, variables and "My blocks" (functions). "Run blocks" walks the blocks
 * (no eval) and puts the shapes it made into the editor in one undo step. EXAMPLES are ready-made designs.
 */
import * as Blockly from 'blockly/core';
import 'blockly/blocks';
import * as En from 'blockly/msg/en';
import type { Editor } from '../shapes/editor';
import { h, toast } from '../shapes/dialogs';
import { newId } from '../shapes/geometry';
import { kv } from '../shapes/store';
import { HOLE_COLOR, KIND_LABEL, PALETTE, type Shape, type ShapeKind } from '../shapes/types';

Blockly.setLocale(En as unknown as Record<string, string>);

const KEY_BLOCKS = 'sandbox:blocks';
const KINDS: ShapeKind[] = ['box', 'cylinder', 'sphere', 'roof', 'cone', 'pyramid', 'wedge', 'torus', 'tube', 'halfsphere', 'star', 'heart'];
const COLOR_NAMES = ['Red', 'Orange', 'Yellow', 'Green', 'Teal', 'Blue', 'Purple', 'Pink', 'White', 'Grey', 'Black', 'Brown'];
type ColorName = 'red' | 'orange' | 'yellow' | 'green' | 'teal' | 'blue' | 'purple' | 'pink' | 'white' | 'grey' | 'black' | 'brown';
const C = Object.fromEntries(COLOR_NAMES.map((n, i) => [n.toLowerCase(), PALETTE[i] ?? '#e8453c'])) as Record<ColorName, string>;
const MAX_SHAPES = 400;
const MAX_STEPS = 50000;
const MAX_DEPTH = 60;

/* ───────── block definitions ───────── */
const kindField = (name = 'KIND') => ({ type: 'field_dropdown', name, options: KINDS.map((k) => [KIND_LABEL[k], k]) });
const colorField = (name = 'COLOR') => ({
  type: 'field_dropdown',
  name,
  options: [...PALETTE.map((c, i) => [COLOR_NAMES[i] ?? c, c]), ['Any colour (random)', 'random']],
});
const nums = (...names: string[]) => names.map((name) => ({ type: 'input_value', name, check: 'Number' }));
const END = { type: 'input_end_row' };
const stmt = (o: object, colour: string) => ({ inputsInline: true, previousStatement: null, nextStatement: null, colour, ...o });
const SHAPE_HUE = '#1a6ae0';
const CHANGE_HUE = '#0e8fb0';
const PATTERN_HUE = '#6f4bd8';

Blockly.common.defineBlocksWithJsonArray([
  stmt({
    type: 'sb_add',
    message0: 'add a %1 %2 hole %3 %4',
    args0: [kindField(), colorField(), { type: 'field_checkbox', name: 'HOLE', checked: false }, END],
    message1: 'size W %1 D %2 H %3 %4',
    args1: [...nums('W', 'D', 'H'), END],
    message2: 'at x %1 y %2 up %3',
    args2: nums('X', 'Y', 'UP'),
    tooltip: 'Put a shape on the workplane. Sizes and places are in millimetres. Tick "hole" to make it cut.',
  }, SHAPE_HUE),
  stmt({ type: 'sb_group', message0: 'group everything so far', tooltip: 'Join all the shapes made so far into one solid. Holes cut away what they touch.' }, SHAPE_HUE),
  stmt({ type: 'sb_clear', message0: 'clear everything', tooltip: 'Throw away the shapes made so far and start again.' }, SHAPE_HUE),

  stmt({
    type: 'sb_turn',
    message0: 'turn it %1 by %2 degrees',
    args0: [{ type: 'field_dropdown', name: 'AXIS', options: [['around (spin)', 'y'], ['forwards', 'x'], ['sideways', 'z']] }, ...nums('DEG')],
    tooltip: 'Turn the shape you added last.',
  }, CHANGE_HUE),
  stmt({ type: 'sb_move', message0: 'move it by x %1 y %2 up %3', args0: nums('X', 'Y', 'UP'), tooltip: 'Slide the last shape.' }, CHANGE_HUE),
  stmt({ type: 'sb_resize', message0: 'make it W %1 D %2 H %3', args0: nums('W', 'D', 'H'), tooltip: 'Give the last shape a new size.' }, CHANGE_HUE),
  stmt({ type: 'sb_paint', message0: 'paint it %1', args0: [colorField()], tooltip: 'Give the last shape a new colour.' }, CHANGE_HUE),
  stmt({ type: 'sb_hole', message0: 'make it a hole', tooltip: 'The last shape becomes a hole. Group to cut it out.' }, CHANGE_HUE),
  stmt({ type: 'sb_copy', message0: 'copy it and move the copy by x %1 y %2 up %3', args0: nums('X', 'Y', 'UP'), tooltip: 'Make a copy of the last shape. The copy becomes "it".' }, CHANGE_HUE),

  stmt({
    type: 'sb_ring',
    message0: 'ring of %1 %2 %3 %4',
    args0: [...nums('N'), kindField(), colorField(), END],
    message1: 'radius %1 size %2 up %3',
    args1: nums('R', 'S', 'UP'),
    tooltip: 'Shapes in a circle, all facing out.',
  }, PATTERN_HUE),
  stmt({
    type: 'sb_row',
    message0: 'row of %1 %2 %3 %4',
    args0: [...nums('N'), kindField(), colorField(), END],
    message1: 'size %1 gap %2 at y %3',
    args1: nums('S', 'G', 'Y'),
    tooltip: 'Shapes in a straight line from left to right, centred.',
  }, PATTERN_HUE),
  stmt({
    type: 'sb_grid',
    message0: 'grid %1 by %2 of %3 %4 %5',
    args0: [...nums('A', 'B'), kindField(), colorField(), END],
    message1: 'size %1 gap %2',
    args1: nums('S', 'G'),
    tooltip: 'A flat grid of shapes, centred on the workplane.',
  }, PATTERN_HUE),
  stmt({
    type: 'sb_stack',
    message0: 'stack of %1 %2 %3 %4',
    args0: [...nums('N'), kindField(), colorField(), END],
    message1: 'size %1 at x %2 y %3',
    args1: nums('S', 'X', 'Y'),
    tooltip: 'Shapes piled on top of each other.',
  }, PATTERN_HUE),
]);

const num = (n: number) => ({ shadow: { type: 'math_number', fields: { NUM: n } } });
const TOOLBOX = {
  kind: 'categoryToolbox',
  contents: [
    {
      kind: 'category', name: 'Shapes', colour: SHAPE_HUE, contents: [
        { kind: 'block', type: 'sb_add', inputs: { W: num(20), D: num(20), H: num(20), X: num(0), Y: num(0), UP: num(0) } },
        { kind: 'block', type: 'sb_group' },
        { kind: 'block', type: 'sb_clear' },
      ],
    },
    {
      kind: 'category', name: 'Change it', colour: CHANGE_HUE, contents: [
        { kind: 'block', type: 'sb_turn', inputs: { DEG: num(45) } },
        { kind: 'block', type: 'sb_move', inputs: { X: num(10), Y: num(0), UP: num(0) } },
        { kind: 'block', type: 'sb_resize', inputs: { W: num(20), D: num(20), H: num(20) } },
        { kind: 'block', type: 'sb_paint' },
        { kind: 'block', type: 'sb_hole' },
        { kind: 'block', type: 'sb_copy', inputs: { X: num(25), Y: num(0), UP: num(0) } },
      ],
    },
    {
      kind: 'category', name: 'Patterns', colour: PATTERN_HUE, contents: [
        { kind: 'block', type: 'sb_ring', inputs: { N: num(8), R: num(40), S: num(12), UP: num(0) } },
        { kind: 'block', type: 'sb_row', inputs: { N: num(5), S: num(10), G: num(4), Y: num(0) } },
        { kind: 'block', type: 'sb_grid', inputs: { A: num(4), B: num(4), S: num(10), G: num(2) } },
        { kind: 'block', type: 'sb_stack', inputs: { N: num(4), S: num(12), X: num(0), Y: num(0) } },
      ],
    },
    {
      kind: 'category', name: 'Loops', colour: '120', contents: [
        { kind: 'block', type: 'controls_repeat_ext', inputs: { TIMES: num(4) } },
        { kind: 'block', type: 'controls_for', fields: { VAR: { name: 'i' } }, inputs: { FROM: num(0), TO: num(7), BY: num(1) } },
        { kind: 'block', type: 'controls_whileUntil' },
        { kind: 'block', type: 'controls_flow_statements' },
      ],
    },
    {
      kind: 'category', name: 'Logic', colour: '30', contents: [
        { kind: 'block', type: 'controls_if' },
        { kind: 'block', type: 'controls_if', extraState: { hasElse: true } },
        { kind: 'block', type: 'logic_compare', inputs: { A: num(0), B: num(0) } },
        { kind: 'block', type: 'logic_operation' },
        { kind: 'block', type: 'logic_negate' },
        { kind: 'block', type: 'logic_boolean' },
        { kind: 'block', type: 'math_number_property', inputs: { NUMBER_TO_CHECK: num(0) } },
      ],
    },
    {
      kind: 'category', name: 'Maths', colour: '230', contents: [
        { kind: 'block', type: 'math_number', fields: { NUM: 10 } },
        { kind: 'block', type: 'math_arithmetic', inputs: { A: num(1), B: num(1) } },
        { kind: 'block', type: 'math_trig', inputs: { NUM: num(45) } },
        { kind: 'block', type: 'math_single', inputs: { NUM: num(9) } },
        { kind: 'block', type: 'math_round', inputs: { NUM: num(3.1) } },
        { kind: 'block', type: 'math_modulo', inputs: { DIVIDEND: num(7), DIVISOR: num(2) } },
        { kind: 'block', type: 'math_constrain', inputs: { VALUE: num(50), LOW: num(1), HIGH: num(100) } },
        { kind: 'block', type: 'math_random_int', inputs: { FROM: num(1), TO: num(10) } },
        { kind: 'block', type: 'math_constant' },
      ],
    },
    { kind: 'category', name: 'Variables', colour: '330', custom: 'VARIABLE' },
    { kind: 'category', name: 'My blocks', colour: '290', custom: 'PROCEDURE' },
  ],
};

/* ───────── example designs ───────── */
type J = Record<string, unknown>;
type In = number | J;
const inp = (v: In) => (typeof v === 'number' ? num(v) : { ...num(0), block: v });
const V = (name: string): J => ({ type: 'variables_get', fields: { VAR: { id: `v_${name}` } } });
const op = (OP: string, A: In, B: In): J => ({ type: 'math_arithmetic', fields: { OP }, inputs: { A: inp(A), B: inp(B) } });
const trig = (OP: string, x: In): J => ({ type: 'math_trig', fields: { OP }, inputs: { NUM: inp(x) } });
const rnd = (a: number, b: number): J => ({ type: 'math_random_int', inputs: { FROM: num(a), TO: num(b) } });
const ins = (o: Record<string, In>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, inp(v)]));
const add = (KIND: string, COLOR: string, [W, D, H]: [In, In, In], [X, Y, UP]: [In, In, In] = [0, 0, 0], HOLE = false): J => ({
  type: 'sb_add', fields: { KIND, COLOR, HOLE }, inputs: ins({ W, D, H, X, Y, UP }),
});
const turn = (AXIS: string, DEG: In): J => ({ type: 'sb_turn', fields: { AXIS }, inputs: ins({ DEG }) });
const ring = (N: number, KIND: string, COLOR: string, R: number, S: number, UP: number): J => ({ type: 'sb_ring', fields: { KIND, COLOR }, inputs: ins({ N, R, S, UP }) });
const forI = (name: string, from: In, to: In, ...body: J[]): J => ({
  type: 'controls_for', fields: { VAR: { id: `v_${name}` } }, inputs: { FROM: inp(from), TO: inp(to), BY: num(1), DO: { block: chain(...body) } },
});
const group: J = { type: 'sb_group' };
function chain(...blocks: J[]): J {
  const copy = blocks.map((b) => ({ ...b }));
  for (let i = 0; i < copy.length - 1; i++) copy[i]!.next = { block: copy[i + 1] };
  return copy[0]!;
}
const program = (vars: string[], ...tops: J[]) => ({
  variables: vars.map((name) => ({ name, id: `v_${name}` })),
  blocks: { languageVersion: 0, blocks: tops.map((t, i) => ({ ...t, x: 20, y: 20 + i * 260 })) },
});

export const EXAMPLES: { name: string; make: () => object }[] = [
  {
    name: 'Ring of 8 cubes',
    make: () => program(['i'], chain(
      forI('i', 0, 7,
        add('box', C.blue, [12, 12, 12], [op('MULTIPLY', 40, trig('COS', op('MULTIPLY', V('i'), 45))), op('MULTIPLY', 40, trig('SIN', op('MULTIPLY', V('i'), 45))), 0]),
        turn('y', op('MULTIPLY', V('i'), 45))),
      group)),
  },
  {
    name: 'Castle',
    make: () => program([], chain(
      add('box', C.grey, [60, 60, 24]),
      add('box', C.grey, [14, 12, 16], [0, -30, 0], true),
      group,
      add('cylinder', C.grey, [16, 16, 40], [-30, -30, 0]),
      add('cylinder', C.grey, [16, 16, 40], [30, -30, 0]),
      add('cylinder', C.grey, [16, 16, 40], [-30, 30, 0]),
      add('cylinder', C.grey, [16, 16, 40], [30, 30, 0]),
      add('cone', C.red, [19, 19, 14], [-30, -30, 40]),
      add('cone', C.red, [19, 19, 14], [30, -30, 40]),
      add('cone', C.red, [19, 19, 14], [-30, 30, 40]),
      add('cone', C.red, [19, 19, 14], [30, 30, 40]))),
  },
  {
    name: 'Snowman',
    make: () => program([], chain(
      add('sphere', C.white, [40, 40, 40]),
      add('sphere', C.white, [30, 30, 30], [0, 0, 34]),
      add('sphere', C.white, [22, 22, 22], [0, 0, 58]),
      add('sphere', C.black, [4, 4, 4], [-4, -9, 70]),
      add('sphere', C.black, [4, 4, 4], [4, -9, 70]),
      add('cone', C.orange, [4, 4, 10], [0, -16, 62]),
      turn('x', 90),
      add('cylinder', C.black, [22, 22, 3], [0, 0, 77]),
      add('cylinder', C.black, [14, 14, 14], [0, 0, 79]),
      add('sphere', C.red, [5, 5, 5], [0, -15, 44]),
      { type: 'sb_copy', inputs: ins({ X: 0, Y: 0, UP: -10 }) })),
  },
  {
    name: 'Spiral staircase',
    make: () => program(['i'], chain(
      add('cylinder', C.grey, [8, 8, 86]),
      forI('i', 0, 15,
        add('box', C.brown, [24, 9, 4], [op('MULTIPLY', 14, trig('COS', op('MULTIPLY', V('i'), 24))), op('MULTIPLY', 14, trig('SIN', op('MULTIPLY', V('i'), 24))), op('MULTIPLY', V('i'), 5)]),
        turn('y', op('MULTIPLY', V('i'), 24))))),
  },
  {
    name: 'Flower pot',
    make: () => program([], chain(
      add('cylinder', C.orange, [28, 28, 18]),
      add('cylinder', C.green, [4, 4, 32], [0, 0, 18]),
      ring(8, 'sphere', C.pink, 11, 12, 46),
      add('sphere', C.yellow, [12, 12, 12], [0, 0, 46]))),
  },
  {
    name: 'Pyramid steps',
    make: () => program(['i'], forI('i', 0, 5,
      add('box', C.yellow, [op('MINUS', 64, op('MULTIPLY', V('i'), 10)), op('MINUS', 64, op('MULTIPLY', V('i'), 10)), 6], [0, 0, op('MULTIPLY', V('i'), 6)]),
      { type: 'sb_paint', fields: { COLOR: 'random' } })),
  },
  {
    name: 'Random city',
    make: () => program([], chain(
      { type: 'sb_grid', fields: { KIND: 'box', COLOR: C.grey }, inputs: ins({ A: 1, B: 1, S: 120, G: 0 }) },
      { type: 'sb_resize', inputs: ins({ W: 120, D: 120, H: 2 }) },
      { type: 'controls_repeat_ext', inputs: { TIMES: num(16), DO: { block: chain(add('box', 'random', [rnd(8, 16), rnd(8, 16), rnd(10, 50)], [rnd(-50, 50), rnd(-50, 50), 2])) } } })),
  },
  {
    name: 'Checkerboard',
    make: () => program(['i', 'j'], forI('i', 0, 5, forI('j', 0, 5, {
      type: 'controls_if',
      extraState: { hasElse: true },
      inputs: {
        IF0: { block: { type: 'math_number_property', fields: { PROPERTY: 'EVEN' }, inputs: { NUMBER_TO_CHECK: inp(op('ADD', V('i'), V('j'))) } } },
        DO0: { block: add('box', C.white, [10, 10, 4], [op('MULTIPLY', op('MINUS', V('i'), 2.5), 10), op('MULTIPLY', op('MINUS', V('j'), 2.5), 10), 0]) },
        ELSE: { block: add('box', C.black, [10, 10, 4], [op('MULTIPLY', op('MINUS', V('i'), 2.5), 10), op('MULTIPLY', op('MINUS', V('j'), 2.5), 10), 0]) },
      },
    }))),
  },
  {
    // A push-pull stick: a V notch at the top end (puller) and a slot at the bottom end (pusher).
    name: 'Push-pull tool',
    // Pusher end: a 10 mm block flush under the 72 mm body, with a stepped groove running front to back.
    // Each step fits one USB plug (plug size + a little room): USB-A 12.4 x 4.7 at the opening,
    // USB-C 8.6 x 2.6 above it, micro-USB 7.2 x 2 deepest in.
    // Puller end: a flat-bottomed V (15.5 mm wide at the top, 4.7 mm at the bottom, 26 mm deep),
    // cut by a box plus two upside-down roofs, one each side.
    make: () => program([], chain(
      add('box', C.blue, [20, 10, 10]),
      add('box', C.blue, [20, 10, 72], [0, 0, 10]),
      add('box', C.blue, [12.4, 12, 5.7], [0, 0, -1], true),
      add('box', C.blue, [8.6, 12, 7.3], [0, 0, 0], true),
      add('box', C.blue, [7.2, 12, 9.3], [0, 0, 0], true),
      add('box', C.blue, [4.7, 12, 28], [0, 0, 56], true),
      add('roof', C.blue, [11.63, 12, 28], [-2.35, 0, 56], true),
      turn('z', 180),
      add('roof', C.blue, [11.63, 12, 28], [2.35, 0, 56], true),
      turn('z', 180),
      group)),
  },
  {
    name: 'Forest (my own block)',
    make: () => program(['x', 'y'],
      {
        type: 'procedures_defnoreturn',
        fields: { NAME: 'tree' },
        extraState: { params: [{ name: 'x', id: 'v_x' }, { name: 'y', id: 'v_y' }] },
        inputs: { STACK: { block: chain(add('cylinder', C.brown, [5, 5, 12], [V('x'), V('y'), 0]), add('cone', C.green, [18, 18, 26], [V('x'), V('y'), 12])) } },
      },
      {
        type: 'controls_repeat_ext',
        inputs: { TIMES: num(9), DO: { block: { type: 'procedures_callnoreturn', extraState: { name: 'tree', params: ['x', 'y'] }, inputs: { ARG0: inp(rnd(-50, 50)), ARG1: inp(rnd(-50, 50)) } } } },
      }),
  },
];

/* ───────── running the blocks ───────── */
interface Run { shapes: Shape[]; last: Shape | null; groupAt: number; steps: number; depth: number; ws: Blockly.Workspace; env: Map<string, number> }
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const fin = (v: number) => (Number.isFinite(v) ? v : 0);
const r2 = (v: number) => Math.round(v * 100) / 100;
const RAD = Math.PI / 180;
const randomColor = () => PALETTE[Math.floor(Math.random() * 8)] ?? '#e8453c';
const pickColor = (c: string) => (c === 'random' ? randomColor() : c);

class BlockError extends Error {
  constructor(msg: string, readonly block: Blockly.Block) {
    super(msg);
  }
}
class LoopSignal { constructor(readonly kind: 'BREAK' | 'CONTINUE') {} }
class ReturnSignal { constructor(readonly value: number) {} }

const isPrime = (n: number) => {
  if (n < 2 || !Number.isInteger(n)) return false;
  for (let d = 2; d * d <= n; d++) if (n % d === 0) return false;
  return true;
};

function value(b: Blockly.Block | null, run: Run): number {
  if (!b || !b.isEnabled()) return 0;
  const n = (name: string) => value(b.getInputTargetBlock(name), run);
  const f = (name: string) => String(b.getFieldValue(name));
  switch (b.type) {
    case 'math_number':
      return fin(Number(b.getFieldValue('NUM')));
    case 'variables_get':
      return run.env.get(f('VAR')) ?? 0;
    case 'math_arithmetic': {
      const a = n('A');
      const c = n('B');
      return fin({ ADD: a + c, MINUS: a - c, MULTIPLY: a * c, DIVIDE: a / c, POWER: a ** c }[f('OP')] ?? 0);
    }
    case 'math_trig': {
      const x = n('NUM');
      const r = { SIN: Math.sin(x * RAD), COS: Math.cos(x * RAD), TAN: Math.tan(x * RAD), ASIN: Math.asin(x) / RAD, ACOS: Math.acos(x) / RAD, ATAN: Math.atan(x) / RAD }[f('OP')];
      return fin(Math.round((r ?? 0) * 1e9) / 1e9);
    }
    case 'math_single': {
      const x = n('NUM');
      return fin({ ROOT: Math.sqrt(x), ABS: Math.abs(x), NEG: -x, LN: Math.log(x), LOG10: Math.log10(x), EXP: Math.exp(x), POW10: 10 ** x }[f('OP')] ?? 0);
    }
    case 'math_round': {
      const x = n('NUM');
      return { ROUND: Math.round(x), ROUNDUP: Math.ceil(x), ROUNDDOWN: Math.floor(x) }[f('OP')] ?? x;
    }
    case 'math_modulo':
      return fin(n('DIVIDEND') % n('DIVISOR'));
    case 'math_constrain':
      return clamp(n('VALUE'), n('LOW'), n('HIGH'));
    case 'math_random_int': {
      const lo = Math.ceil(Math.min(n('FROM'), n('TO')));
      const hi = Math.floor(Math.max(n('FROM'), n('TO')));
      return lo + Math.floor(Math.random() * (hi - lo + 1));
    }
    case 'math_constant':
      return ({ PI: Math.PI, E: Math.E, GOLDEN_RATIO: (1 + Math.sqrt(5)) / 2, SQRT2: Math.SQRT2, SQRT1_2: Math.SQRT1_2, INFINITY: 0 } as Record<string, number>)[f('CONSTANT')] ?? 0;
    case 'math_number_property': {
      const x = n('NUMBER_TO_CHECK');
      const p = f('PROPERTY');
      const ok =
        p === 'EVEN' ? x % 2 === 0 : p === 'ODD' ? Math.abs(x % 2) === 1 : p === 'PRIME' ? isPrime(x) : p === 'WHOLE' ? Number.isInteger(x)
          : p === 'POSITIVE' ? x > 0 : p === 'NEGATIVE' ? x < 0 : p === 'DIVISIBLE_BY' ? n('DIVISOR') !== 0 && x % n('DIVISOR') === 0 : false;
      return ok ? 1 : 0;
    }
    case 'logic_boolean':
      return f('BOOL') === 'TRUE' ? 1 : 0;
    case 'logic_negate':
      return n('BOOL') ? 0 : 1;
    case 'logic_operation':
      return f('OP') === 'AND' ? (n('A') && n('B') ? 1 : 0) : n('A') || n('B') ? 1 : 0;
    case 'logic_compare': {
      const a = n('A');
      const c = n('B');
      return ({ EQ: a === c, NEQ: a !== c, LT: a < c, LTE: a <= c, GT: a > c, GTE: a >= c } as Record<string, boolean>)[f('OP')] ? 1 : 0;
    }
    case 'procedures_callreturn':
      return call(b, run);
  }
  throw new BlockError(`The "${b.type}" block can't be used for numbers here.`, b);
}

/** Run a "My blocks" function: arguments go into its parameter variables, which are put back afterwards. */
function call(b: Blockly.Block, run: Run): number {
  const name = String(b.getFieldValue('NAME'));
  const def = run.ws.getTopBlocks(false).find((t) => t.type.startsWith('procedures_def') && t.getFieldValue('NAME') === name && t.isEnabled());
  if (!def) throw new BlockError(`There is no "${name}" block to run.`, b);
  if (++run.depth > MAX_DEPTH) throw new BlockError(`"${name}" keeps running itself. Stop it sooner.`, b);
  const ids: string[] = ((def as unknown as { getVarModels?: () => { getId(): string }[] }).getVarModels?.() ?? []).map((v) => v.getId());
  const args = ids.map((_, i) => value(b.getInputTargetBlock(`ARG${i}`), run));
  const saved = ids.map((id) => run.env.get(id));
  ids.forEach((id, i) => run.env.set(id, args[i] ?? 0));
  let out = 0;
  try {
    exec(def.getInputTargetBlock('STACK'), run);
    if (def.getInput('RETURN')) out = value(def.getInputTargetBlock('RETURN'), run);
  } catch (sig) {
    if (sig instanceof ReturnSignal) out = sig.value;
    else throw sig;
  } finally {
    ids.forEach((id, i) => (saved[i] === undefined ? run.env.delete(id) : run.env.set(id, saved[i]!)));
    run.depth--;
  }
  return out;
}

function make(b: Blockly.Block, run: Run, kind: ShapeKind, color: string, size: { x: number; y: number; z: number }, pos: { x: number; y: number; z: number }, hole = false): Shape {
  if (run.shapes.length >= MAX_SHAPES) throw new BlockError(`That is more than ${MAX_SHAPES} shapes. Try a smaller number.`, b);
  const s: Shape = {
    id: newId(),
    kind,
    pos: { x: r2(clamp(pos.x, -500, 500)), y: r2(clamp(pos.y, -200, 500)), z: r2(clamp(pos.z, -500, 500)) },
    size: { x: r2(clamp(size.x, 0.5, 400)), y: r2(clamp(size.y, 0.5, 400)), z: r2(clamp(size.z, 0.5, 400)) },
    rot: { x: 0, y: 0, z: 0 },
    color: hole ? HOLE_COLOR : pickColor(color),
    hole,
    params: kind === 'cylinder' || kind === 'cone' ? { sides: 32 } : {},
    flip: { x: false, y: false, z: false },
  };
  run.shapes.push(s);
  run.last = s;
  return s;
}

function exec(first: Blockly.Block | null, run: Run): void {
  for (let b = first; b; b = b.getNextBlock()) {
    if (!b.isEnabled()) continue;
    if (++run.steps > MAX_STEPS) throw new BlockError('That is a lot of steps! Try a smaller loop.', b);
    const blk = b;
    const n = (name: string) => value(blk.getInputTargetBlock(name), run);
    const f = (name: string) => String(blk.getFieldValue(name));
    const it = () => {
      if (!run.last) throw new BlockError('Add a shape first, then change it.', blk);
      return run.last;
    };
    const loopBody = (): boolean => {
      try {
        exec(blk.getInputTargetBlock('DO'), run);
      } catch (sig) {
        if (sig instanceof LoopSignal) return sig.kind === 'CONTINUE';
        throw sig;
      }
      return true;
    };
    switch (b.type) {
      case 'sb_add':
        // kids' x / y are left-right / front-back on the workplane; the editor's z axis points to the front
        make(b, run, f('KIND') as ShapeKind, f('COLOR'), { x: n('W'), y: n('H'), z: n('D') }, { x: n('X'), y: n('UP'), z: -n('Y') }, f('HOLE') === 'TRUE');
        break;
      case 'sb_group':
        run.groupAt = run.shapes.length;
        break;
      case 'sb_clear':
        run.shapes = [];
        run.last = null;
        run.groupAt = 0;
        break;
      case 'sb_turn': {
        const s = it();
        const axis = f('AXIS') as 'x' | 'y' | 'z';
        s.rot[axis] = r2((((s.rot[axis] + n('DEG')) % 360) + 360) % 360);
        break;
      }
      case 'sb_move': {
        const s = it();
        s.pos = { x: r2(s.pos.x + n('X')), y: r2(s.pos.y + n('UP')), z: r2(s.pos.z - n('Y')) };
        break;
      }
      case 'sb_resize':
        it().size = { x: r2(clamp(n('W'), 0.5, 400)), y: r2(clamp(n('H'), 0.5, 400)), z: r2(clamp(n('D'), 0.5, 400)) };
        break;
      case 'sb_paint': {
        const s = it();
        if (!s.hole) s.color = pickColor(f('COLOR'));
        break;
      }
      case 'sb_hole': {
        const s = it();
        s.hole = true;
        s.color = HOLE_COLOR;
        break;
      }
      case 'sb_copy': {
        const s = it();
        if (run.shapes.length >= MAX_SHAPES) throw new BlockError(`That is more than ${MAX_SHAPES} shapes.`, b);
        const c: Shape = { ...structuredClone(s), id: newId() };
        c.pos = { x: r2(s.pos.x + n('X')), y: r2(s.pos.y + n('UP')), z: r2(s.pos.z - n('Y')) };
        run.shapes.push(c);
        run.last = c;
        break;
      }
      case 'sb_ring': {
        const count = clamp(Math.floor(n('N')), 0, MAX_SHAPES);
        const R = n('R');
        const S = n('S');
        for (let k = 0; k < count; k++) {
          const a = (360 * k) / count;
          const s = make(b, run, f('KIND') as ShapeKind, f('COLOR'), { x: S, y: S, z: S }, { x: R * Math.cos(a * RAD), y: n('UP'), z: -R * Math.sin(a * RAD) });
          s.rot.y = r2(a);
        }
        break;
      }
      case 'sb_row': {
        const count = clamp(Math.floor(n('N')), 0, MAX_SHAPES);
        const S = n('S');
        const step = S + n('G');
        for (let k = 0; k < count; k++) make(b, run, f('KIND') as ShapeKind, f('COLOR'), { x: S, y: S, z: S }, { x: (k - (count - 1) / 2) * step, y: 0, z: -n('Y') });
        break;
      }
      case 'sb_grid': {
        const A = clamp(Math.floor(n('A')), 0, MAX_SHAPES);
        const B = clamp(Math.floor(n('B')), 0, MAX_SHAPES);
        const S = n('S');
        const step = S + n('G');
        for (let i = 0; i < A; i++)
          for (let j = 0; j < B; j++) make(b, run, f('KIND') as ShapeKind, f('COLOR'), { x: S, y: S, z: S }, { x: (i - (A - 1) / 2) * step, y: 0, z: (j - (B - 1) / 2) * step });
        break;
      }
      case 'sb_stack': {
        const count = clamp(Math.floor(n('N')), 0, MAX_SHAPES);
        const S = n('S');
        for (let k = 0; k < count; k++) make(b, run, f('KIND') as ShapeKind, f('COLOR'), { x: S, y: S, z: S }, { x: n('X'), y: k * S, z: -n('Y') });
        break;
      }
      case 'controls_repeat':
      case 'controls_repeat_ext': {
        const times = Math.floor(b.type === 'controls_repeat' ? Number(b.getFieldValue('TIMES')) : n('TIMES'));
        for (let i = 0; i < Math.min(times, MAX_STEPS); i++) if (!loopBody()) break;
        break;
      }
      case 'controls_for': {
        const id = f('VAR');
        const from = n('FROM');
        const to = n('TO');
        const by = Math.abs(n('BY')) || 1;
        if (from <= to) {
          for (let v = from; v <= to + 1e-9; v += by) {
            run.env.set(id, v);
            if (!loopBody()) break;
          }
        } else {
          for (let v = from; v >= to - 1e-9; v -= by) {
            run.env.set(id, v);
            if (!loopBody()) break;
          }
        }
        break;
      }
      case 'controls_whileUntil': {
        const until = f('MODE') === 'UNTIL';
        while (until ? !n('BOOL') : n('BOOL')) {
          if (++run.steps > MAX_STEPS) throw new BlockError('This loop never stops. Check its test.', b);
          if (!loopBody()) break;
        }
        break;
      }
      case 'controls_flow_statements':
        throw new LoopSignal(f('FLOW') === 'CONTINUE' ? 'CONTINUE' : 'BREAK');
      case 'controls_if': {
        let done = false;
        for (let k = 0; b.getInput(`IF${k}`); k++) {
          if (n(`IF${k}`)) {
            exec(b.getInputTargetBlock(`DO${k}`), run);
            done = true;
            break;
          }
        }
        if (!done && b.getInput('ELSE')) exec(b.getInputTargetBlock('ELSE'), run);
        break;
      }
      case 'variables_set':
        run.env.set(f('VAR'), n('VALUE'));
        break;
      case 'math_change': {
        const id = f('VAR');
        run.env.set(id, (run.env.get(id) ?? 0) + n('DELTA'));
        break;
      }
      case 'procedures_callnoreturn':
        call(b, run);
        break;
      case 'procedures_ifreturn':
        if (n('CONDITION')) throw new ReturnSignal(b.getInput('VALUE') ? n('VALUE') : 0);
        break;
      default:
        throw new BlockError(`The "${b.type}" block can't run here yet.`, b);
    }
  }
}

/* ───────── the panel ───────── */
const lightTheme = Blockly.Theme.defineTheme('sandbox-light', {
  name: 'sandbox-light',
  base: Blockly.Themes.Classic,
  componentStyles: {
    workspaceBackgroundColour: '#f7faff',
    toolboxBackgroundColour: '#e8f1fd',
    toolboxForegroundColour: '#0f2240',
    flyoutBackgroundColour: '#dce8fa',
    flyoutForegroundColour: '#0f2240',
    flyoutOpacity: 1,
    scrollbarColour: '#a9c2e6',
    scrollbarOpacity: 0.9,
    insertionMarkerColour: '#1a6ae0',
    insertionMarkerOpacity: 0.35,
    cursorColour: '#1a6ae0',
  },
  fontStyle: { family: "'IBM Plex Sans', 'Segoe UI', sans-serif", weight: '600', size: 12 },
});
const darkTheme = Blockly.Theme.defineTheme('sandbox-dark', {
  name: 'sandbox-dark',
  base: Blockly.Themes.Classic,
  componentStyles: {
    workspaceBackgroundColour: '#0e1b2f',
    toolboxBackgroundColour: '#101f35',
    toolboxForegroundColour: '#eaf2ff',
    flyoutBackgroundColour: '#16294a',
    flyoutForegroundColour: '#eaf2ff',
    flyoutOpacity: 1,
    scrollbarColour: '#2f4d78',
    scrollbarOpacity: 0.9,
    insertionMarkerColour: '#93c0ff',
    insertionMarkerOpacity: 0.4,
    cursorColour: '#93c0ff',
  },
  fontStyle: { family: "'IBM Plex Sans', 'Segoe UI', sans-serif", weight: '600', size: 12 },
});
/** Same rule as the page CSS: data-theme on <html> wins, otherwise the computer's setting. */
const pageIsDark = () => {
  const t = document.documentElement.dataset.theme;
  return t === 'dark' || (t !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);
};

export function mountBlocks(host: HTMLElement, ed: Editor) {
  const runBtn = h('button', { class: 'btn primary', type: 'button', title: 'Turn the blocks into shapes' }, '▶ Run blocks');
  const keep = h('input', { type: 'checkbox', id: 'sb-keep' });
  const pick = h('select', { id: 'sb-example', 'aria-label': 'Load an example design' }, h('option', { value: '' }, 'Examples…'));
  EXAMPLES.forEach((e, i) => pick.append(h('option', { value: String(i) }, e.name)));
  host.append(
    h('div', { class: 'sb-bar' }, runBtn, pick, h('label', { class: 'check', for: 'sb-keep' }, keep, 'Keep my shapes'), h('p', { class: 'hint' }, 'Snap blocks together, then press Run.')),
  );
  const wsHost = h('div', { id: 'sb-ws' });
  host.append(wsHost);

  const ws = Blockly.inject(wsHost, {
    toolbox: TOOLBOX,
    theme: pageIsDark() ? darkTheme : lightTheme,
    renderer: 'zelos',
    trashcan: false,
    sounds: false,
    zoom: { controls: false, wheel: true, startScale: 0.62, minScale: 0.3, maxScale: 1.6 },
    move: { scrollbars: true, drag: true, wheel: false },
    grid: { spacing: 28, length: 2, colour: '#7f9cc455', snap: false },
  });
  const applyTheme = () => {
    const want = pageIsDark() ? darkTheme : lightTheme;
    if (ws.getTheme() !== want) ws.setTheme(want);
  };
  new MutationObserver(applyTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

  const load = (state: object) => {
    ws.clear();
    Blockly.serialization.workspaces.load(state, ws);
    ws.cleanUp(); // stack the top blocks so none overlap
  };
  try {
    const saved = kv.get<object | null>(KEY_BLOCKS, null);
    load(saved ?? EXAMPLES[0]!.make());
  } catch {
    load(EXAMPLES[0]!.make());
  }
  let saveTimer = 0;
  ws.addChangeListener((e) => {
    if (e.isUiEvent) return;
    clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => kv.set(KEY_BLOCKS, Blockly.serialization.workspaces.save(ws)), 400);
  });
  pick.addEventListener('change', () => {
    const ex = EXAMPLES[Number(pick.value)];
    pick.value = '';
    if (!ex) return;
    load(ex.make());
    run();
  });

  function run() {
    const out: Run = { shapes: [], last: null, groupAt: 0, steps: 0, depth: 0, ws, env: new Map() };
    try {
      for (const top of ws.getTopBlocks(true)) if (!top.outputConnection && !top.type.startsWith('procedures_def')) exec(top, out);
    } catch (err) {
      if (err instanceof BlockError) {
        ws.getBlockById(err.block.id)?.select();
        toast(err.message);
        return;
      }
      if (err instanceof LoopSignal || err instanceof ReturnSignal) return toast('"break" and "return" only work inside a loop or a block of your own.');
      throw err;
    }
    if (!out.shapes.length) return toast('Your blocks did not add any shapes. Try the "add a" block from Shapes.');
    const next = structuredClone(ed.doc);
    next.shapes = keep.checked ? [...next.shapes, ...out.shapes] : out.shapes;
    ed.commit(next);
    if (out.groupAt >= 2) {
      ed.select(out.shapes.slice(0, out.groupAt).map((s) => s.id));
      ed.actions.group();
    } else ed.select([]);
    ed.views.fit();
    toast(`Made ${out.shapes.length} shape${out.shapes.length === 1 ? '' : 's'}${out.groupAt >= 2 ? ' and grouped some' : ''}. Undo (Ctrl+Z) to go back.`);
  }
  runBtn.addEventListener('click', run);

  const resize = () => Blockly.svgResize(ws);
  new ResizeObserver(resize).observe(wsHost);
  return { resize, workspace: ws };
}
