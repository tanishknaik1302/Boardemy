/**
 * Netlist and a small DC solver.
 *
 * Nets come from wires (plus the Arduino's GND pins, which are joined on the board). Pressed
 * buttons merge two nets. The solver is nodal analysis with fixed-voltage nodes (5V, 3.3V, GND
 * and output pins), resistors, pull-ups, and LEDs modelled as a forward voltage plus a small
 * series resistance, iterated until each LED's on/off state is consistent. It is a teaching
 * model, not SPICE: PWM is handled by scaling brightness by duty cycle.
 */
import { LED_COLORS, PARTS, internalJoins, pinKey, pinWorld, partBox, refDes, pinLabel } from './parts';
import type { Design, Part, PartType, PinRef, Point } from './types';
import { GRID_MM } from './types';

class DSU {
  parent = new Map<string, string>();
  find(a: string): string {
    let p = this.parent.get(a);
    if (p === undefined) {
      this.parent.set(a, a);
      return a;
    }
    if (p === a) return a;
    p = this.find(p);
    this.parent.set(a, p);
    return p;
  }
  union(a: string, b: string) {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(ra, rb);
  }
}

export interface Net {
  id: string;
  name: string;
  pins: PinRef[];
}

export interface Netlist {
  nets: Net[];
  netOf: Map<string, string>;
}

export function buildNets(design: Design): Netlist {
  const dsu = new DSU();
  for (const part of design.parts) for (const pin of PARTS[part.type].pins) dsu.find(pinKey({ part: part.id, pin: pin.id }));
  for (const w of design.wires) dsu.union(pinKey(w.a), pinKey(w.b));
  // pins joined inside a part: the Uno's GND pins, a 7-segment's two COM pins, each breadboard rail
  for (const part of design.parts) {
    for (const group of internalJoins(part.type)) for (const pin of group.slice(1)) dsu.union(`${part.id}:${group[0]}`, `${part.id}:${pin}`);
  }
  const groups = new Map<string, PinRef[]>();
  for (const key of dsu.parent.keys()) {
    const root = dsu.find(key);
    const [part, pin] = key.split(':') as [string, string];
    const list = groups.get(root) ?? [];
    list.push({ part, pin });
    groups.set(root, list);
  }
  const byId = new Map(design.parts.map((p) => [p.id, p]));
  const netOf = new Map<string, string>();
  const nets: Net[] = [];
  let n = 0;
  for (const [root, pins] of groups) {
    const boardPins = pins.filter((p) => byId.get(p.part)?.type === 'arduino').map((p) => (p.pin.startsWith('GND') ? 'GND' : p.pin));
    const name = boardPins.length ? [...new Set(boardPins)].join('/') : `N${++n}`;
    nets.push({ id: root, name, pins });
    for (const p of pins) netOf.set(pinKey(p), root);
  }
  return { nets, netOf };
}

/* ───────────── simulation I/O state ───────────── */

export type PinMode = 'INPUT' | 'OUTPUT' | 'INPUT_PULLUP';
export interface PinState {
  mode: PinMode;
  level: 0 | 1;
  /** PWM duty 0..1 while analogWrite is active; 1 for plain digitalWrite. */
  duty: number;
  tone: number;
}
export interface IoState {
  pins: Record<string, PinState>;
  /** Parts being pressed or toggled: held buttons, flipped slide switches, tipped tilt switches, PIR seeing motion. */
  pressed: Set<string>;
  pot: Record<string, number>;
  /** Sensor settings by part id: LDR light 0..1, TMP36 °C, HC-SR04 distance in cm. */
  input?: Record<string, number>;
  /** Servo angle by Arduino pin (from myServo.write). */
  servo?: Record<string, number>;
  /** Text on an I2C LCD (from the LiquidCrystal_I2C library). */
  lcd?: { lines: string[]; backlight: boolean } | null;
  /** NeoPixel colours by Arduino data pin (from strip.show()). */
  pixels?: Record<string, string[]>;
}

export interface Evaluation {
  /** Voltage of a pin, or null when it is floating. */
  voltage: (ref: PinRef) => number | null;
  leds: Record<string, { brightness: number; mA: number; burnt: boolean; reversed: boolean }>;
  buzzers: Record<string, { on: boolean; freq: number }>;
  /** RGB LEDs: brightness of each colour, 0..1. */
  rgb: Record<string, { r: number; g: number; b: number; burnt: boolean }>;
  /** 7-segment displays: the lit segments, e.g. "abcdefg". */
  segs: Record<string, string>;
  motors: Record<string, { speed: number; mA: number }>;
  /** Servo angle, or null when it has no power or no signal. */
  servos: Record<string, number | null>;
  lcds: Record<string, string[] | null>;
  pixels: Record<string, string[] | null>;
  transistors: Record<string, boolean>;
  /** Parts that need power (sensors, servo, LCD…) and have it. */
  powered: Record<string, boolean>;
  shorts: string[];
}

const LED_RS = 15;
const PULLUP_OHMS = 35000;
const BUZZER_OHMS = 200;
const MOTOR_OHMS = 25;

/** Sensor value of a part during simulation (falls back to the part's own setting). */
export function inputOf(part: Part, io: IoState): number {
  const v = io.input?.[part.id];
  if (v !== undefined) return v;
  if (part.type === 'ldr') return Number(part.props.light ?? 0.7);
  if (part.type === 'tmp36') return Number(part.props.temp ?? 22);
  if (part.type === 'hcsr04') return Number(part.props.cm ?? 60);
  if (part.type === 'slide') return Number(part.props.on ?? 0);
  return 0;
}

type Junction = { part: string; key: string; a: string; k: string; vf: number; rs: number };

export function evaluate(design: Design, netlist: Netlist, io: IoState, powered: boolean): Evaluation {
  // super-nodes: nets joined by closed switches
  const dsu = new DSU();
  for (const net of netlist.nets) dsu.find(net.id);
  const netOfRef = (r: PinRef) => netlist.netOf.get(pinKey(r)) ?? '';
  const join = (id: string, a: string, b: string) => dsu.union(netOfRef({ part: id, pin: a }), netOfRef({ part: id, pin: b }));
  for (const part of design.parts) {
    const held = io.pressed.has(part.id);
    if (part.type === 'button' && held) join(part.id, '1', '2');
    if (part.type === 'tilt' && !held) join(part.id, '1', '2'); // upright = closed, tipped = open
    if (part.type === 'slide') {
      const on = held ? 1 - inputOf(part, io) : inputOf(part, io);
      join(part.id, 'C', on ? '2' : '1');
    }
  }
  const node = (r: PinRef) => dsu.find(netOfRef(r));
  const nodeOf = (id: string, pin: string) => node({ part: id, pin });

  // fixed voltages
  const fixed = new Map<string, { v: number; who: string }>();
  const shorts: string[] = [];
  const pwm = new Map<string, number>();
  const fix = (n: string, v: number, who: string) => {
    const prev = fixed.get(n);
    if (prev && Math.abs(prev.v - v) > 0.3) shorts.push(`${prev.who} is connected straight to ${who}: a short circuit.`);
    if (!prev) fixed.set(n, { v, who });
  };
  type Edge = { a: string; b: string; g: number; resistor?: boolean };
  const edges: Edge[] = [];
  const PULL = '__pullup5v';
  if (powered) {
    for (const part of design.parts) {
      if (part.type !== 'arduino') continue;
      const r = (pin: string) => ({ part: part.id, pin });
      fix(node(r('GND1')), 0, 'GND');
      fix(node(r('5V')), 5, '5V');
      fix(node(r('3V3')), 3.3, '3.3V');
      for (const [pin, st] of Object.entries(io.pins)) {
        const id = pin;
        if (!PARTS.arduino.pins.some((p) => p.id === id)) continue;
        if (st.mode === 'OUTPUT') {
          const n = node(r(id));
          const high = st.level === 1 || st.duty > 0;
          fix(n, high ? 5 : 0, `pin ${id} (${high ? 'HIGH' : 'LOW'})`);
          if (high && st.duty < 1) pwm.set(n, Math.min(pwm.get(n) ?? 1, st.duty));
        } else if (st.mode === 'INPUT_PULLUP') {
          edges.push({ a: node(r(id)), b: PULL, g: 1 / PULLUP_OHMS });
        }
      }
    }
  }
  // battery packs: − sits on whatever it is joined to (GND), or becomes its own 0 V
  for (const part of design.parts.filter((p) => p.type === 'battery')) {
    const v = Number(part.props.volts) || 6;
    const neg = nodeOf(part.id, '-');
    const pos = nodeOf(part.id, '+');
    const base = fixed.get(neg)?.v ?? 0;
    fix(neg, base, 'battery −');
    fix(pos, base + v, `battery + (${v} V)`);
  }
  // sensors that drive their output pin, once they have power straight from 5V and GND
  const supplied = (id: string, vcc: string, gnd: string) => (fixed.get(nodeOf(id, vcc))?.v ?? 0) >= 2.7 && fixed.get(nodeOf(id, gnd))?.v === 0;
  for (const part of design.parts) {
    if (part.type === 'tmp36' && supplied(part.id, 'VS', 'GND')) fix(nodeOf(part.id, 'OUT'), Math.max(0, 0.5 + inputOf(part, io) / 100), 'the TMP36 output');
    if (part.type === 'pir' && supplied(part.id, 'VCC', 'GND')) fix(nodeOf(part.id, 'OUT'), io.pressed.has(part.id) ? 5 : 0, 'the PIR output');
    if (part.type === 'hcsr04' && supplied(part.id, 'VCC', 'GND')) fix(nodeOf(part.id, 'ECHO'), 0, 'the HC-SR04 echo pin');
  }
  fixed.set(PULL, { v: 5, who: 'pull-up' });

  for (const part of design.parts) {
    const r = (pin: string) => nodeOf(part.id, pin);
    if (part.type === 'resistor') edges.push({ a: r('1'), b: r('2'), g: 1 / Math.max(0.01, Number(part.props.ohms) || 1), resistor: true });
    if (part.type === 'ldr') edges.push({ a: r('1'), b: r('2'), g: 1 / (1000 * 100 ** (1 - Math.max(0, Math.min(1, inputOf(part, io))))), resistor: true });
    if (part.type === 'pot') {
      const total = Math.max(1, Number(part.props.ohms) || 10000);
      const pos = io.pot[part.id] ?? Number(part.props.position ?? 0.5);
      edges.push({ a: r('1'), b: r('W'), g: 1 / Math.max(0.5, total * pos) });
      edges.push({ a: r('W'), b: r('2'), g: 1 / Math.max(0.5, total * (1 - pos)) });
    }
    if (part.type === 'buzzer') edges.push({ a: r('+'), b: r('-'), g: 1 / BUZZER_OHMS });
    if (part.type === 'motor') edges.push({ a: r('+'), b: r('-'), g: 1 / MOTOR_OHMS });
    // a little load for powered modules, so a missing GND shows up as "no power"
    if (part.type === 'servo') edges.push({ a: r('V'), b: r('GND'), g: 1 / 5000 });
    if (part.type === 'lcd') edges.push({ a: r('VCC'), b: r('GND'), g: 1 / 5000 });
    if (part.type === 'neopixel') edges.push({ a: r('5V'), b: r('GND'), g: 1 / 5000 });
    if (part.type === 'hcsr04') edges.push({ a: r('VCC'), b: r('GND'), g: 1 / 5000 });
  }

  // diode-like junctions: LEDs, the three colours of an RGB LED, 7-segment bars, diodes, transistor bases
  const junctions: Junction[] = [];
  const vfOf = (c: unknown) => LED_COLORS[String(c)]?.vf ?? 2;
  for (const p of design.parts) {
    const n = (pin: string) => nodeOf(p.id, pin);
    if (p.type === 'led') junctions.push({ part: p.id, key: '', a: n('A'), k: n('K'), vf: vfOf(p.props.color), rs: LED_RS });
    if (p.type === 'rgbled') {
      junctions.push({ part: p.id, key: 'r', a: n('R'), k: n('K'), vf: 1.8, rs: LED_RS });
      junctions.push({ part: p.id, key: 'g', a: n('G'), k: n('K'), vf: 2.8, rs: LED_RS });
      junctions.push({ part: p.id, key: 'b', a: n('B'), k: n('K'), vf: 3.0, rs: LED_RS });
    }
    if (p.type === 'seg7') for (const s of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'dp']) junctions.push({ part: p.id, key: s, a: n(s), k: n('COM'), vf: vfOf(p.props.color), rs: LED_RS });
    if (p.type === 'diode') junctions.push({ part: p.id, key: '', a: n('A'), k: n('K'), vf: 0.7, rs: 1 });
    if (p.type === 'npn') junctions.push({ part: p.id, key: 'be', a: n('B'), k: n('E'), vf: 0.65, rs: 50 });
  }
  const jKey = (j: Junction) => `${j.part}|${j.key}`;
  const jOn = new Map<string, boolean>(junctions.map((j) => [jKey(j), false]));
  const npns = design.parts.filter((p) => p.type === 'npn');
  const qOn = new Map<string, boolean>(npns.map((q) => [q.id, false]));

  const allNodes = new Set<string>([...fixed.keys(), ...edges.flatMap((e) => [e.a, e.b])]);
  for (const j of junctions) allNodes.add(j.a).add(j.k);
  for (const q of npns) allNodes.add(nodeOf(q.id, 'C')).add(nodeOf(q.id, 'E'));

  let V = new Map<string, number | null>();
  for (let iter = 0; iter < 16; iter++) {
    const all: Edge[] = [...edges];
    for (const q of npns) if (qOn.get(q.id)) all.push({ a: nodeOf(q.id, 'C'), b: nodeOf(q.id, 'E'), g: 1 / 1.5 });
    const src = junctions.filter((j) => jOn.get(jKey(j))).map((j) => ({ a: j.a, k: j.k, g: 1 / j.rs, vf: j.vf }));
    V = solve(allNodes, fixed, all, src);
    let changed = false;
    for (const j of junctions) {
      const va = V.get(j.a);
      const vk = V.get(j.k);
      const cur = jOn.get(jKey(j))!;
      // once on, stay on unless the current would reverse (avoids oscillating)
      const next = va != null && vk != null && (cur ? va - vk >= j.vf - 1e-6 : va - vk > j.vf + 1e-6);
      if (next !== cur) {
        jOn.set(jKey(j), next);
        changed = true;
      }
    }
    for (const q of npns) {
      const be = junctions.find((j) => j.part === q.id)!;
      const ib = jOn.get(jKey(be)) ? ((V.get(be.a) ?? 0) - (V.get(be.k) ?? 0) - be.vf) / be.rs : 0;
      const next = ib > 2e-5;
      if (next !== qOn.get(q.id)) {
        qOn.set(q.id, next);
        changed = true;
      }
    }
    if (!changed) break;
  }

  /** PWM duty reaching a node: from its own pin, or from a pin one resistor away. */
  const dutyNear = (n: string): number => {
    if (pwm.has(n)) return pwm.get(n)!;
    let d = 1;
    for (const e of edges) {
      if (!e.resistor) continue;
      if (e.a === n && pwm.has(e.b)) d = Math.min(d, pwm.get(e.b)!);
      if (e.b === n && pwm.has(e.a)) d = Math.min(d, pwm.get(e.a)!);
    }
    return d;
  };
  const junction = (j: Junction) => {
    const va = V.get(j.a);
    const vk = V.get(j.k);
    const amps = jOn.get(jKey(j)) && va != null && vk != null ? Math.max(0, (va - vk - j.vf) / j.rs) : 0;
    const mA = amps * 1000;
    return { mA, brightness: Math.min(1, mA / 12) * dutyNear(j.a), reversed: va != null && vk != null && vk - va > 1 };
  };

  const ledOut: Evaluation['leds'] = {};
  const rgbOut: Evaluation['rgb'] = {};
  const segOut: Evaluation['segs'] = {};
  for (const j of junctions) {
    const p = design.parts.find((x) => x.id === j.part)!;
    const r = junction(j);
    if (p.type === 'led') ledOut[p.id] = { mA: r.mA, burnt: r.mA > 40, brightness: r.mA > 40 ? 0 : r.brightness, reversed: r.reversed };
    if (p.type === 'rgbled') {
      const o = (rgbOut[p.id] ??= { r: 0, g: 0, b: 0, burnt: false });
      if (r.mA > 40) o.burnt = true;
      o[j.key as 'r' | 'g' | 'b'] = r.mA > 40 ? 0 : r.brightness;
    }
    if (p.type === 'seg7') {
      segOut[p.id] ??= '';
      if (r.brightness > 0.15 && r.mA <= 40) segOut[p.id] += j.key === 'dp' ? '.' : j.key;
    }
  }
  const buzzOut: Evaluation['buzzers'] = {};
  const ard = design.parts.find((x) => x.type === 'arduino');
  for (const b of design.parts.filter((p) => p.type === 'buzzer')) {
    const p = nodeOf(b.id, '+');
    const vp = V.get(p);
    const vm = V.get(nodeOf(b.id, '-'));
    const on = vp != null && vm != null && vp - vm > 2.5;
    let freq = 0;
    if (on) {
      // a tone() on any output pin feeding this node sets the pitch; plain HIGH gives a fixed beep
      for (const [pin, st] of Object.entries(io.pins)) if (ard && st.mode === 'OUTPUT' && st.tone > 0 && nodeOf(ard.id, pin) === p) freq = st.tone;
      if (!freq) freq = 2000;
    }
    buzzOut[b.id] = { on, freq };
  }

  const qOut: Evaluation['transistors'] = {};
  for (const q of npns) qOut[q.id] = qOn.get(q.id) ?? false;
  const motorOut: Evaluation['motors'] = {};
  for (const m of design.parts.filter((p) => p.type === 'motor')) {
    const a = nodeOf(m.id, '+');
    const b = nodeOf(m.id, '-');
    const va = V.get(a);
    const vb = V.get(b);
    const volts = va != null && vb != null ? va - vb : 0;
    let duty = Math.min(dutyNear(a), dutyNear(b));
    for (const q of npns) {
      if (!qOn.get(q.id)) continue;
      const c = nodeOf(q.id, 'C');
      if (c === a || c === b) duty = Math.min(duty, dutyNear(nodeOf(q.id, 'B')));
    }
    motorOut[m.id] = { speed: Math.abs(volts) > 1 ? Math.max(-1, Math.min(1, volts / 5)) * duty : 0, mA: (Math.abs(volts) / MOTOR_OHMS) * 1000 };
  }

  const volt = (id: string, pin: string) => V.get(nodeOf(id, pin));
  const hasPower = (id: string, vcc: string, gnd: string) => {
    const a = volt(id, vcc);
    const b = volt(id, gnd);
    return a != null && b != null && a - b > 4;
  };
  /** The Arduino pin on the same net as this part's pin (D9, A4…), if any. */
  const boardPin = (id: string, pin: string): string | undefined => {
    if (!ard) return undefined;
    const n = nodeOf(id, pin);
    return PARTS.arduino.pins.find((p) => /^[DA]\d+$/.test(p.id) && nodeOf(ard.id, p.id) === n)?.id;
  };
  const poweredOut: Evaluation['powered'] = {};
  const servoOut: Evaluation['servos'] = {};
  const lcdOut: Evaluation['lcds'] = {};
  const pixOut: Evaluation['pixels'] = {};
  for (const p of design.parts) {
    if (p.type === 'servo') {
      const ok = hasPower(p.id, 'V', 'GND');
      poweredOut[p.id] = ok;
      const pin = boardPin(p.id, 'SIG');
      servoOut[p.id] = ok && pin && io.servo?.[pin] !== undefined ? io.servo[pin]! : null;
    }
    if (p.type === 'lcd') {
      const ok = hasPower(p.id, 'VCC', 'GND');
      poweredOut[p.id] = ok;
      lcdOut[p.id] = ok && boardPin(p.id, 'SDA') === 'A4' && boardPin(p.id, 'SCL') === 'A5' && io.lcd ? io.lcd.lines : null;
    }
    if (p.type === 'neopixel') {
      const ok = hasPower(p.id, '5V', 'GND');
      poweredOut[p.id] = ok;
      const pin = boardPin(p.id, 'DIN');
      pixOut[p.id] = ok && pin && io.pixels?.[pin] ? io.pixels[pin]! : null;
    }
    if (p.type === 'tmp36') poweredOut[p.id] = hasPower(p.id, 'VS', 'GND');
    if (p.type === 'pir' || p.type === 'hcsr04') poweredOut[p.id] = hasPower(p.id, 'VCC', 'GND');
  }

  return {
    voltage: (r) => {
      const v = V.get(node(r));
      return v === undefined ? null : v;
    },
    leds: ledOut,
    buzzers: buzzOut,
    rgb: rgbOut,
    segs: segOut,
    motors: motorOut,
    servos: servoOut,
    lcds: lcdOut,
    pixels: pixOut,
    transistors: qOut,
    powered: poweredOut,
    shorts: [...new Set(shorts)],
  };
}

/**
 * pulseIn() on an Arduino pin: if an HC-SR04 with power has its ECHO on that pin (and TRIG wired to
 * the board), the echo lasts 58 µs for every centimetre to the object. Otherwise 0, like a timeout.
 */
export function echoMicros(design: Design, netlist: Netlist, ev: Evaluation, io: IoState, pin: string): number {
  const ard = design.parts.find((p) => p.type === 'arduino');
  if (!ard) return 0;
  const net = (part: string, p: string) => netlist.netOf.get(pinKey({ part, pin: p }));
  for (const s of design.parts.filter((p) => p.type === 'hcsr04')) {
    if (!ev.powered[s.id] || net(s.id, 'ECHO') !== net(ard.id, pin)) continue;
    const trig = net(s.id, 'TRIG');
    const trigOnBoard = PARTS.arduino.pins.some((p) => /^D\d+$/.test(p.id) && net(ard.id, p.id) === trig);
    if (!trigOnBoard) return 0;
    return Math.round(Math.max(2, Math.min(400, inputOf(s, io))) * 58);
  }
  return 0;
}

/** Nodal analysis over the connected components that touch a fixed node; others float (null). */
function solve(
  nodes: Set<string>,
  fixed: Map<string, { v: number }>,
  edges: { a: string; b: string; g: number }[],
  leds: { a: string; k: string; g: number; vf: number }[],
): Map<string, number | null> {
  const adj = new Map<string, string[]>();
  const link = (a: string, b: string) => {
    adj.set(a, [...(adj.get(a) ?? []), b]);
    adj.set(b, [...(adj.get(b) ?? []), a]);
  };
  for (const e of edges) link(e.a, e.b);
  for (const l of leds) link(l.a, l.k);
  // reachable from a fixed node
  const grounded = new Set<string>();
  const stack = [...fixed.keys()];
  while (stack.length) {
    const n = stack.pop()!;
    if (grounded.has(n)) continue;
    grounded.add(n);
    for (const m of adj.get(n) ?? []) if (!fixed.has(m)) stack.push(m);
  }
  const unknown = [...nodes].filter((n) => !fixed.has(n) && grounded.has(n));
  const idx = new Map(unknown.map((n, i) => [n, i]));
  const size = unknown.length;
  const G = Array.from({ length: size }, () => new Array<number>(size).fill(0));
  const I = new Array<number>(size).fill(0);
  const stamp = (a: string, b: string, g: number, offset: number) => {
    // current a→b = g·(Va − Vb) − g·offset
    const ia = idx.get(a);
    const ib = idx.get(b);
    const fa = fixed.get(a)?.v;
    const fb = fixed.get(b)?.v;
    if (ia !== undefined) {
      G[ia]![ia]! += g;
      if (ib !== undefined) G[ia]![ib]! -= g;
      else if (fb !== undefined) I[ia]! += g * fb;
      I[ia]! += g * offset;
    }
    if (ib !== undefined) {
      G[ib]![ib]! += g;
      if (ia !== undefined) G[ib]![ia]! -= g;
      else if (fa !== undefined) I[ib]! += g * fa;
      I[ib]! -= g * offset;
    }
  };
  for (const e of edges) if (e.a !== e.b) stamp(e.a, e.b, e.g, 0);
  for (const l of leds) if (l.a !== l.k) stamp(l.a, l.k, l.g, l.vf);
  for (let i = 0; i < size; i++) G[i]![i]! += 1e-12;
  const x = gauss(G, I);
  const out = new Map<string, number | null>();
  for (const n of nodes) {
    if (fixed.has(n)) out.set(n, fixed.get(n)!.v);
    else if (idx.has(n)) out.set(n, x[idx.get(n)!] ?? null);
    else out.set(n, null);
  }
  return out;
}

function gauss(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]!]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r]![c]!) > Math.abs(M[p]![c]!)) p = r;
    [M[c], M[p]] = [M[p]!, M[c]!];
    const piv = M[c]![c]!;
    if (Math.abs(piv) < 1e-15) continue;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r]![c]! / piv;
      if (!f) continue;
      for (let k = c; k <= n; k++) M[r]![k]! -= f * M[c]![k]!;
    }
  }
  return M.map((row, i) => (Math.abs(row[i]!) < 1e-15 ? 0 : row[n]! / row[i]!));
}

/* ───────────── design checks (like a DRC/ERC) ───────────── */

export interface Issue {
  level: 'error' | 'warning' | 'info';
  text: string;
  /** Item to select when the issue is clicked. */
  target?: { kind: 'part' | 'wire'; id: string };
}

/** Pins the sketch makes outputs: pinMode(x, OUTPUT) with x a number, A0–A5, LED_BUILTIN or a simple constant. */
export function sketchPins(code: string): { outputs: string[]; pullups: string[] } {
  const consts = new Map<string, string>([['LED_BUILTIN', '13']]);
  for (const m of code.matchAll(/(?:#define\s+(\w+)\s+|\b(?:const\s+)?(?:int|byte|uint8_t|long)\s+(\w+)\s*=\s*)(A?\d+)\b/g)) consts.set((m[1] ?? m[2])!, m[3]!);
  const resolve = (s: string) => {
    const v = consts.get(s) ?? s;
    return /^A\d$/.test(v) ? v : /^\d+$/.test(v) ? (Number(v) >= 14 && Number(v) <= 19 ? `A${Number(v) - 14}` : `D${v}`) : null;
  };
  const outputs: string[] = [];
  const pullups: string[] = [];
  for (const m of code.matchAll(/pinMode\s*\(\s*(\w+)\s*,\s*(OUTPUT|INPUT_PULLUP)\s*\)/g)) {
    const pin = resolve(m[1]!);
    if (pin) (m[2] === 'OUTPUT' ? outputs : pullups).push(pin);
  }
  return { outputs, pullups };
}

/** Design checks. Crossing traces are only checked in the PCB view: on a breadboard, jumper wires may cross. */
export function checkDesign(design: Design, netlist: Netlist, opts: { pcb?: boolean } = {}): Issue[] {
  const issues: Issue[] = [];
  const refs = refDes(design.parts);
  const arduinos = design.parts.filter((p) => p.type === 'arduino');
  if (arduinos.length === 0) issues.push({ level: 'info', text: 'No Arduino on the board: only the 5V/GND-free parts can be checked.' });
  if (arduinos.length > 1) issues.push({ level: 'warning', text: 'More than one Arduino: the simulator runs the sketch on the first one only.' });

  // unconnected pins
  const wired = (id: string, pin: string) => (netlist.nets.find((n) => n.id === netlist.netOf.get(`${id}:${pin}`))?.pins.length ?? 0) > 1;
  for (const part of design.parts) {
    if (part.type === 'arduino' || part.type === 'rail' || part.type === 'via') continue;
    for (const pin of PARTS[part.type].pins) {
      // spare pins that are fine to leave empty
      if (part.type === 'seg7' && (pin.id === 'dp' || pin.id === 'COM2' || (pin.id === 'COM' && wired(part.id, 'COM2')))) continue;
      if (part.type === 'slide' && pin.id !== 'C' && (wired(part.id, '1') || wired(part.id, '2'))) continue;
      if (!wired(part.id, pin.id)) issues.push({ level: 'warning', text: `${refs[part.id]} ${pin.label} is not connected.`, target: { kind: 'part', id: part.id } });
    }
  }

  // electrical scenarios: the sketch's outputs all HIGH, buttons released / pressed
  const { outputs, pullups } = sketchPins(design.code);
  const pins: Record<string, PinState> = {};
  for (const p of outputs) pins[p] = { mode: 'OUTPUT', level: 1, duty: 1, tone: 0 };
  for (const p of pullups) pins[p] = { mode: 'INPUT_PULLUP', level: 0, duty: 0, tone: 0 };
  const buttons = design.parts.filter((p) => p.type === 'button');
  const seen = new Set<string>();
  for (const pressed of [false, true]) {
    if (pressed && buttons.length === 0) continue;
    const ev = evaluate(design, netlist, { pins, pressed: new Set(pressed ? buttons.map((b) => b.id) : []), pot: {} }, arduinos.length > 0);
    const when = pressed ? ' when the button is pressed' : '';
    for (const s of ev.shorts) {
      const t = `${s.replace(/\.$/, '')}${when}.`;
      if (!seen.has(t)) issues.push({ level: 'error', text: t });
      seen.add(t);
    }
    for (const [id, led] of Object.entries(ev.leds)) {
      const t = led.burnt
        ? `${refs[id]} would draw about ${Math.round(led.mA)} mA${when} and burn out. Add a resistor in series (220 Ω–330 Ω).`
        : led.reversed
          ? `${refs[id]} is the wrong way round${when}: the + (long) leg should face the positive side.`
          : '';
      if (t && !seen.has(t)) issues.push({ level: led.burnt ? 'error' : 'warning', text: t, target: { kind: 'part', id } });
      seen.add(t);
    }
    for (const [id, c] of Object.entries(ev.rgb)) {
      const t = c.burnt ? `${refs[id]} would burn out one of its colours${when}. Give each colour leg its own 220 Ω resistor.` : '';
      if (t && !seen.has(t)) issues.push({ level: 'error', text: t, target: { kind: 'part', id } });
      seen.add(t);
    }
  }

  const typeOf = (id: string) => design.parts.find((x) => x.id === id)?.type;
  const netPins = (id: string, pin: string) => netlist.nets.find((n) => n.id === netlist.netOf.get(`${id}:${pin}`))?.pins ?? [];
  const onNet = (id: string, pin: string, test: (r: PinRef) => boolean) => netPins(id, pin).some(test);
  const ardPin = (r: PinRef) => typeOf(r.part) === 'arduino' && /^[DA]\d+$/.test(r.pin);

  // motors: never straight from a pin, and a diode across them
  for (const m of design.parts.filter((p) => p.type === 'motor')) {
    const direct = ['+', '-'].some((pin) => onNet(m.id, pin, ardPin));
    if (direct) {
      issues.push({ level: 'error', text: `${refs[m.id]} is wired straight to an Arduino pin. A motor needs about 200 mA but a pin can give only 20 mA: switch it with an NPN transistor.`, target: { kind: 'part', id: m.id } });
    }
    const diodeAcross = design.parts.some((d) => d.type === 'diode' && onNet(d.id, 'K', (r) => r.part === m.id && r.pin === '+') && onNet(d.id, 'A', (r) => r.part === m.id && r.pin === '-'));
    if (!direct && !diodeAcross) {
      issues.push({ level: 'warning', text: `${refs[m.id]} has no diode across it. When the motor stops it kicks back a voltage spike: add a diode with its stripe (cathode) on the motor's + side.`, target: { kind: 'part', id: m.id } });
    }
  }
  // transistors: a resistor on the base
  for (const q of design.parts.filter((p) => p.type === 'npn')) {
    if (onNet(q.id, 'B', ardPin)) {
      issues.push({ level: 'error', text: `${refs[q.id]} base is wired straight to a pin. Put a 1 kΩ resistor between the pin and the base, or too much current flows.`, target: { kind: 'part', id: q.id } });
    }
  }
  // the LCD's I2C wires
  for (const l of design.parts.filter((p) => p.type === 'lcd')) {
    const sda = onNet(l.id, 'SDA', (r) => typeOf(r.part) === 'arduino' && r.pin === 'A4');
    const scl = onNet(l.id, 'SCL', (r) => typeOf(r.part) === 'arduino' && r.pin === 'A5');
    if ((netPins(l.id, 'SDA').length > 1 || netPins(l.id, 'SCL').length > 1) && (!sda || !scl)) {
      issues.push({ level: 'warning', text: `${refs[l.id]}: on an Uno, SDA must go to A4 and SCL to A5.`, target: { kind: 'part', id: l.id } });
    }
  }
  // sensors and modules with their power swapped
  const swapped: [PartType, string, string][] = [['tmp36', 'VS', 'GND'], ['servo', 'V', 'GND'], ['lcd', 'VCC', 'GND'], ['neopixel', '5V', 'GND'], ['hcsr04', 'VCC', 'GND'], ['pir', 'VCC', 'GND']];
  for (const [type, vcc, gnd] of swapped) {
    for (const p of design.parts.filter((x) => x.type === type)) {
      const vToGnd = onNet(p.id, vcc, (r) => typeOf(r.part) === 'arduino' && r.pin.startsWith('GND'));
      const gToV = onNet(p.id, gnd, (r) => typeOf(r.part) === 'arduino' && r.pin === '5V');
      if (vToGnd || gToV) issues.push({ level: 'error', text: `${refs[p.id]} has its power the wrong way round: ${pinLabel(p, vcc)} goes to 5V and ${pinLabel(p, gnd)} to GND.`, target: { kind: 'part', id: p.id } });
    }
  }

  // inputs with a button but no pull resistor
  if (arduinos[0]) {
    const ard = arduinos[0];
    for (const b of design.parts.filter((p) => p.type === 'button' || p.type === 'tilt')) {
      for (const pin of ['1', '2']) {
        const net = netlist.nets.find((n) => n.id === netlist.netOf.get(`${b.id}:${pin}`));
        const boardPin = net?.pins.find((p) => p.part === ard.id && /^[DA]\d+$/.test(p.pin));
        if (!boardPin) continue;
        const hasResistor = net!.pins.some((p) => design.parts.find((x) => x.id === p.part)?.type === 'resistor');
        if (!hasResistor && !pullups.includes(boardPin.pin)) {
          issues.push({
            level: 'warning',
            text: `${refs[b.id]} feeds pin ${boardPin.pin} with nothing holding it HIGH or LOW when released. Use pinMode(${boardPin.pin.replace('D', '')}, INPUT_PULLUP) or add a 10 kΩ resistor.`,
            target: { kind: 'part', id: b.id },
          });
        }
      }
    }
  }

  // PCB: crossing traces on one layer, overlapping footprints
  const segs = design.wires.flatMap((w) => wireSegments(design, w).map((s) => ({ w, s, net: netlist.netOf.get(pinKey(w.a)) })));
  const crossed = new Set<string>();
  for (let i = 0; i < segs.length; i++) {
    for (let j = i + 1; j < segs.length; j++) {
      const A = segs[i]!;
      const B = segs[j]!;
      if (!opts.pcb || A.w.id === B.w.id || A.net === B.net || A.w.layer !== B.w.layer) continue;
      const pair = [A.w.id, B.w.id].sort().join('|');
      if (crossed.has(pair) || !segmentsCross(A.s[0], A.s[1], B.s[0], B.s[1])) continue;
      crossed.add(pair);
      issues.push({
        level: 'error',
        text: `PCB: two traces from different nets cross on the ${A.w.layer} layer (they would short). Re-route one, or move it to the other layer.`,
        target: { kind: 'wire', id: B.w.id },
      });
    }
  }
  const small = design.parts.filter((p) => p.type !== 'arduino');
  for (let i = 0; i < small.length; i++) {
    for (let j = i + 1; j < small.length; j++) {
      const a = partBox(small[i]!);
      const b = partBox(small[j]!);
      if (a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1) {
        issues.push({ level: 'warning', text: `PCB: ${refs[small[i]!.id]} and ${refs[small[j]!.id]} overlap.`, target: { kind: 'part', id: small[j]!.id } });
      }
    }
  }

  const b = boardOutline(design);
  if (b) {
    issues.push({ level: 'info', text: `Board ${(b.w * GRID_MM).toFixed(1)} × ${(b.h * GRID_MM).toFixed(1)} mm, ${netlist.nets.filter((n) => n.pins.length > 1).length} connected nets, ${traceLength(design).toFixed(0)} mm of trace.` });
  }
  return issues;
}

export function wireSegments(design: Design, w: Wire): [Point, Point][] {
  const pa = design.parts.find((p) => p.id === w.a.part);
  const pb = design.parts.find((p) => p.id === w.b.part);
  if (!pa || !pb) return [];
  const pts = [pinWorld(pa, w.a.pin), ...w.points, pinWorld(pb, w.b.pin)];
  const out: [Point, Point][] = [];
  for (let i = 0; i + 1 < pts.length; i++) out.push([pts[i]!, pts[i + 1]!]);
  return out;
}
type Wire = Design['wires'][number];

function segmentsCross(p1: Point, p2: Point, p3: Point, p4: Point): boolean {
  const d = (a: Point, b: Point, c: Point) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  const d1 = d(p3, p4, p1);
  const d2 = d(p3, p4, p2);
  const d3 = d(p1, p2, p3);
  const d4 = d(p1, p2, p4);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

export function traceLength(design: Design): number {
  let len = 0;
  for (const w of design.wires) for (const [a, b] of wireSegments(design, w)) len += Math.hypot(b.x - a.x, b.y - a.y);
  return len * GRID_MM;
}

/** PCB outline: every part plus a margin (room for the corner mounting holes), in grid units. */
export function boardOutline(design: Design) {
  if (!design.parts.length) return null;
  const boxes = design.parts.map(partBox);
  const pts = design.wires.flatMap((w) => w.points);
  const x0 = Math.min(...boxes.map((b) => b.x0), ...pts.map((p) => p.x)) - 3.5;
  const y0 = Math.min(...boxes.map((b) => b.y0), ...pts.map((p) => p.y)) - 3.5;
  const x1 = Math.max(...boxes.map((b) => b.x1), ...pts.map((p) => p.x)) + 3.5;
  const y1 = Math.max(...boxes.map((b) => b.y1), ...pts.map((p) => p.y)) + 3.5;
  return { x: Math.floor(x0), y: Math.floor(y0), w: Math.ceil(x1) - Math.floor(x0), h: Math.ceil(y1) - Math.floor(y0) };
}

/** Bill of materials grouped by part and value. */
export function bom(design: Design) {
  const refs = refDes(design.parts);
  const rows = new Map<string, { item: string; value: string; refs: string[] }>();
  for (const p of design.parts) {
    const value = p.type === 'resistor' || p.type === 'pot' ? `${p.props.ohms} Ω` : p.type === 'led' || p.type === 'seg7' ? String(p.props.color) : p.type === 'capacitor' ? `${p.props.uf} µF` : p.type === 'battery' ? `${p.props.volts} V` : '';
    const k = `${p.type}|${value}`;
    const row = rows.get(k) ?? { item: PARTS[p.type].name, value, refs: [] };
    row.refs.push(refs[p.id]!);
    rows.set(k, row);
  }
  return [...rows.values()];
}

export function netlistText(design: Design, netlist: Netlist): string {
  const refs = refDes(design.parts);
  const byId = new Map(design.parts.map((p) => [p.id, p] as [string, Part]));
  const lines = [`# ${design.name} — netlist`, ''];
  for (const net of netlist.nets.filter((n) => n.pins.length > 1)) {
    lines.push(`${net.name}: ${net.pins.map((p) => `${refs[p.part]}.${pinLabel(byId.get(p.part)!, p.pin)}`).join(', ')}`);
  }
  return lines.join('\n');
}
