import type { Part, PartType, PinRef, Point } from './types';

export interface PinDef {
  id: string;
  label: string;
  /** Local grid position before rotation. */
  x: number;
  y: number;
}

export interface PartDef {
  type: PartType;
  name: string;
  /** Reference designator prefix used on the PCB and in the parts list. */
  prefix: string;
  blurb: string;
  pins: PinDef[];
  /** Local bounding box (grid units) used for picking and overlap checks. */
  box: { x: number; y: number; w: number; h: number };
  defaults: Record<string, string | number>;
}

const digital = Array.from({ length: 14 }, (_, n) => n);

const arduinoPins: PinDef[] = [
  { id: 'GND1', label: 'GND', x: 10, y: 1 },
  ...digital.filter((n) => n >= 8).reverse().map((n, i) => ({ id: `D${n}`, label: `${n}`, x: 11 + i, y: 1 })),
  ...digital.filter((n) => n < 8).reverse().map((n, i) => ({ id: `D${n}`, label: `${n}`, x: 18 + i, y: 1 })),
  { id: '3V3', label: '3.3V', x: 10, y: 20 },
  { id: '5V', label: '5V', x: 11, y: 20 },
  { id: 'GND2', label: 'GND', x: 12, y: 20 },
  { id: 'GND3', label: 'GND', x: 13, y: 20 },
  { id: 'VIN', label: 'VIN', x: 14, y: 20 },
  ...Array.from({ length: 6 }, (_, n) => ({ id: `A${n}`, label: `A${n}`, x: 17 + n, y: 20 })),
];

export const PARTS: Record<PartType, PartDef> = {
  arduino: {
    type: 'arduino',
    name: 'Arduino Uno',
    prefix: 'U',
    blurb: 'Microcontroller board. Runs your sketch; 14 digital pins, 6 analog inputs, 5V and GND.',
    pins: arduinoPins,
    box: { x: 0, y: 0, w: 27, h: 21 },
    defaults: {},
  },
  led: {
    type: 'led',
    name: 'LED',
    prefix: 'D',
    blurb: 'Light-emitting diode. Current flows from the long leg (anode, +) to the short leg (cathode). Always needs a series resistor.',
    pins: [
      { id: 'A', label: 'anode +', x: 0, y: 0 },
      { id: 'K', label: 'cathode −', x: 1, y: 0 },
    ],
    box: { x: -0.6, y: -3.4, w: 2.2, h: 3.7 },
    defaults: { color: 'red' },
  },
  resistor: {
    type: 'resistor',
    name: 'Resistor',
    prefix: 'R',
    blurb: 'Limits current. 220 Ω–330 Ω for an LED on 5 V; 10 kΩ for a pull-down.',
    pins: [
      { id: '1', label: 'pin 1', x: 0, y: 0 },
      { id: '2', label: 'pin 2', x: 4, y: 0 },
    ],
    box: { x: -0.3, y: -0.7, w: 4.6, h: 1.4 },
    defaults: { ohms: 220 },
  },
  button: {
    type: 'button',
    name: 'Push button',
    prefix: 'SW',
    blurb: 'Connects its two pins while pressed. Press it with the mouse during simulation.',
    pins: [
      { id: '1', label: 'pin 1', x: 0, y: 0 },
      { id: '2', label: 'pin 2', x: 3, y: 0 },
    ],
    box: { x: -0.3, y: -3.2, w: 3.6, h: 3.5 },
    defaults: {},
  },
  pot: {
    type: 'pot',
    name: 'Potentiometer',
    prefix: 'RV',
    blurb: 'Adjustable voltage divider. Outer pins to 5V and GND, the middle (wiper) to an analog input.',
    pins: [
      { id: '1', label: 'end 1', x: 0, y: 0 },
      { id: 'W', label: 'wiper', x: 1, y: 0 },
      { id: '2', label: 'end 2', x: 2, y: 0 },
    ],
    box: { x: -0.8, y: -3.6, w: 3.6, h: 3.9 },
    defaults: { ohms: 10000, position: 0.5 },
  },
  buzzer: {
    type: 'buzzer',
    name: 'Piezo buzzer',
    prefix: 'BZ',
    blurb: 'Makes a tone. Drive + from a pin with tone(pin, frequency); − to GND.',
    pins: [
      { id: '+', label: '+', x: 0, y: 0 },
      { id: '-', label: '−', x: 2, y: 0 },
    ],
    box: { x: -0.7, y: -3.3, w: 3.4, h: 3.6 },
    defaults: {},
  },

  /* ───────── inputs ───────── */
  slide: {
    type: 'slide',
    name: 'Slide switch',
    prefix: 'SW',
    blurb: 'Stays where you put it. The middle pin connects to the left pin or the right pin. Click it while simulating to flip it.',
    pins: [
      { id: '1', label: 'left', x: 0, y: 0 },
      { id: 'C', label: 'middle', x: 1, y: 0 },
      { id: '2', label: 'right', x: 2, y: 0 },
    ],
    box: { x: -0.8, y: -2.4, w: 3.6, h: 2.7 },
    defaults: { on: 0 },
  },
  ldr: {
    type: 'ldr',
    name: 'Light sensor (LDR)',
    prefix: 'R',
    blurb: 'A photoresistor: about 1 kΩ in bright light, about 100 kΩ in the dark. Put it in a voltage divider with a 10 kΩ resistor and read it with analogRead. Drag it up or down while simulating to change the light.',
    pins: [
      { id: '1', label: 'pin 1', x: 0, y: 0 },
      { id: '2', label: 'pin 2', x: 2, y: 0 },
    ],
    box: { x: -0.6, y: -3.2, w: 3.2, h: 3.5 },
    defaults: { light: 0.7 },
  },
  tmp36: {
    type: 'tmp36',
    name: 'Temperature sensor (TMP36)',
    prefix: 'U',
    blurb: 'Gives 0.5 V at 0 °C and 10 mV more for every degree. Flat side towards you: +5V, Vout, GND. Drag it while simulating to warm it up or cool it down.',
    pins: [
      { id: 'VS', label: '+Vs', x: 0, y: 0 },
      { id: 'OUT', label: 'Vout', x: 1, y: 0 },
      { id: 'GND', label: 'GND', x: 2, y: 0 },
    ],
    box: { x: -0.7, y: -2.6, w: 3.4, h: 2.9 },
    defaults: { temp: 22 },
  },
  hcsr04: {
    type: 'hcsr04',
    name: 'Distance sensor (HC-SR04)',
    prefix: 'U',
    blurb: 'Sends a click of ultrasound and times the echo. Pulse TRIG for 10 µs, then pulseIn(ECHO, HIGH) gives microseconds: divide by 58 for centimetres. Drag it while simulating to move the object closer or further.',
    pins: [
      { id: 'VCC', label: 'VCC', x: 0, y: 0 },
      { id: 'TRIG', label: 'Trig', x: 1, y: 0 },
      { id: 'ECHO', label: 'Echo', x: 2, y: 0 },
      { id: 'GND', label: 'GND', x: 3, y: 0 },
    ],
    box: { x: -6.4, y: -8.6, w: 15.8, h: 8.9 },
    defaults: { cm: 60 },
  },
  pir: {
    type: 'pir',
    name: 'Motion sensor (PIR)',
    prefix: 'U',
    blurb: 'Senses warm bodies moving. OUT goes HIGH (5 V) when it sees motion. Click it while simulating to wave at it.',
    pins: [
      { id: 'VCC', label: 'VCC', x: 0, y: 0 },
      { id: 'OUT', label: 'OUT', x: 1, y: 0 },
      { id: 'GND', label: 'GND', x: 2, y: 0 },
    ],
    box: { x: -3.9, y: -9.8, w: 9.8, h: 10.1 },
    defaults: {},
  },
  tilt: {
    type: 'tilt',
    name: 'Tilt switch',
    prefix: 'SW',
    blurb: 'A tiny ball inside closes the switch when it is upright and opens it when you tip it over. Click it while simulating to tip it. Use INPUT_PULLUP like a button.',
    pins: [
      { id: '1', label: 'pin 1', x: 0, y: 0 },
      { id: '2', label: 'pin 2', x: 1, y: 0 },
    ],
    box: { x: -0.6, y: -1.6, w: 2.2, h: 1.9 },
    defaults: {},
  },

  /* ───────── outputs ───────── */
  rgbled: {
    type: 'rgbled',
    name: 'RGB LED',
    prefix: 'D',
    blurb: 'Three LEDs (red, green, blue) in one, sharing the long leg (common cathode, to GND). Each colour needs its own resistor. Mix them with analogWrite to make any colour.',
    pins: [
      { id: 'R', label: 'red', x: 0, y: 0 },
      { id: 'K', label: 'common −', x: 1, y: 0 },
      { id: 'G', label: 'green', x: 2, y: 0 },
      { id: 'B', label: 'blue', x: 3, y: 0 },
    ],
    box: { x: -0.4, y: -3.4, w: 3.8, h: 3.7 },
    defaults: {},
  },
  servo: {
    type: 'servo',
    name: 'Servo motor',
    prefix: 'M',
    blurb: 'A motor that turns to an angle from 0° to 180° and holds it. Brown to GND, red to 5V, orange (signal) to any pin. Use the Servo library: myServo.attach(9); myServo.write(90);',
    pins: [
      { id: 'GND', label: 'GND (brown)', x: 0, y: 0 },
      { id: 'V', label: '5V (red)', x: 1, y: 0 },
      { id: 'SIG', label: 'signal (orange)', x: 2, y: 0 },
    ],
    box: { x: -4, y: -13.5, w: 10, h: 13.8 },
    defaults: {},
  },
  motor: {
    type: 'motor',
    name: 'DC motor',
    prefix: 'M',
    blurb: 'Spins when current flows. It needs far more current than an Arduino pin can give, so switch it with a transistor, and put a diode across it to catch the voltage spike when it stops.',
    pins: [
      { id: '+', label: '+', x: 0, y: 0 },
      { id: '-', label: '−', x: 2, y: 0 },
    ],
    box: { x: -1.4, y: -8.8, w: 4.8, h: 9.1 },
    defaults: {},
  },
  seg7: {
    type: 'seg7',
    name: '7-segment display',
    prefix: 'DS',
    blurb: 'Seven LED bars (a–g) and a dot make any digit. Common cathode: COM to GND, and each segment through its own 220 Ω resistor to a pin.',
    pins: [
      { id: 'e', label: 'e', x: 0, y: 0 },
      { id: 'd', label: 'd', x: 1, y: 0 },
      { id: 'COM', label: 'COM −', x: 2, y: 0 },
      { id: 'c', label: 'c', x: 3, y: 0 },
      { id: 'dp', label: 'dot', x: 4, y: 0 },
      { id: 'g', label: 'g', x: 0, y: -6 },
      { id: 'f', label: 'f', x: 1, y: -6 },
      { id: 'COM2', label: 'COM −', x: 2, y: -6 },
      { id: 'a', label: 'a', x: 3, y: -6 },
      { id: 'b', label: 'b', x: 4, y: -6 },
    ],
    box: { x: -0.6, y: -6.4, w: 5.2, h: 6.8 },
    defaults: { color: 'red' },
  },
  lcd: {
    type: 'lcd',
    name: '16×2 LCD (I2C)',
    prefix: 'DS',
    blurb: 'Shows two lines of 16 letters. The I2C backpack needs only 4 wires: GND, 5V, SDA to A4 and SCL to A5. Use LiquidCrystal_I2C lcd(0x27, 16, 2);',
    pins: [
      { id: 'GND', label: 'GND', x: 0, y: 0 },
      { id: 'VCC', label: 'VCC', x: 1, y: 0 },
      { id: 'SDA', label: 'SDA', x: 2, y: 0 },
      { id: 'SCL', label: 'SCL', x: 3, y: 0 },
    ],
    box: { x: -2.5, y: -14.6, w: 32, h: 14.9 },
    defaults: {},
  },
  neopixel: {
    type: 'neopixel',
    name: 'NeoPixel strip (8)',
    prefix: 'D',
    blurb: 'Eight colour LEDs you control with one data pin. Each pixel can be any colour. Use Adafruit_NeoPixel strip(8, 6, NEO_GRB + NEO_KHZ800);',
    pins: [
      { id: '5V', label: '5V', x: 0, y: 0 },
      { id: 'DIN', label: 'DIN', x: 1, y: 0 },
      { id: 'GND', label: 'GND', x: 2, y: 0 },
    ],
    box: { x: -0.8, y: -3.4, w: 21.6, h: 3.7 },
    defaults: {},
  },

  /* ───────── passives, power and board ───────── */
  capacitor: {
    type: 'capacitor',
    name: 'Capacitor',
    prefix: 'C',
    blurb: 'Stores a little charge, like a tiny rechargeable bucket. It smooths out bumps in the power. Electrolytic: the stripe (−) leg goes to GND.',
    pins: [
      { id: '+', label: '+', x: 0, y: 0 },
      { id: '-', label: '−', x: 1, y: 0 },
    ],
    box: { x: -0.6, y: -1.7, w: 2.2, h: 2 },
    defaults: { uf: 100 },
  },
  diode: {
    type: 'diode',
    name: 'Diode',
    prefix: 'D',
    blurb: 'A one-way valve for current: it flows from the anode to the cathode (the end with the silver stripe). Across a motor it catches the spike when the motor stops.',
    pins: [
      { id: 'A', label: 'anode', x: 0, y: 0 },
      { id: 'K', label: 'cathode (stripe)', x: 4, y: 0 },
    ],
    box: { x: -0.3, y: -0.7, w: 4.6, h: 1.4 },
    defaults: {},
  },
  npn: {
    type: 'npn',
    name: 'NPN transistor',
    prefix: 'Q',
    blurb: 'An electronic switch: a small current into the base (B) lets a big current flow from collector (C) to emitter (E). Flat side towards you: E, B, C. Always use a 1 kΩ resistor on the base.',
    pins: [
      { id: 'E', label: 'emitter', x: 0, y: 0 },
      { id: 'B', label: 'base', x: 1, y: 0 },
      { id: 'C', label: 'collector', x: 2, y: 0 },
    ],
    box: { x: -0.7, y: -2.6, w: 3.4, h: 2.9 },
    defaults: {},
  },
  battery: {
    type: 'battery',
    name: 'Battery pack',
    prefix: 'BT',
    blurb: 'Power that is not from the Arduino. 4 AA cells give 6 V. Red wire is +, black is −. Join its − to the Arduino GND when they work together.',
    pins: [
      { id: '+', label: '+ (red)', x: 0, y: 0 },
      { id: '-', label: '− (black)', x: 1, y: 0 },
    ],
    box: { x: -2.6, y: -12.6, w: 10.4, h: 12.9 },
    defaults: { volts: 6 },
  },
  rail: {
    type: 'rail',
    name: 'Breadboard power rails',
    prefix: 'J',
    blurb: 'Two long strips: every hole in the red (+) row is joined, and every hole in the blue (−) row is joined. Wire 5V and GND to them once, then plug lots of parts in.',
    pins: [
      ...Array.from({ length: 10 }, (_, i) => ({ id: `P${i + 1}`, label: '+ rail', x: i, y: 0 })),
      ...Array.from({ length: 10 }, (_, i) => ({ id: `N${i + 1}`, label: '− rail', x: i, y: 1 })),
    ],
    box: { x: -0.8, y: -0.8, w: 10.6, h: 2.6 },
    defaults: {},
  },
  via: {
    type: 'via',
    name: 'Via',
    prefix: 'TP',
    blurb: 'A copper-lined hole through the PCB. A trace on the top layer can dive through a via and carry on along the bottom layer, so two traces can cross without touching.',
    pins: [{ id: 'V', label: 'via', x: 0, y: 0 }],
    box: { x: -0.5, y: -0.5, w: 1, h: 1 },
    defaults: {},
  },
};

/** Groups of parts, in the order they appear in the palette. */
export const PART_GROUPS: { title: string; types: PartType[] }[] = [
  { title: 'Board', types: ['arduino'] },
  { title: 'Inputs', types: ['button', 'slide', 'pot', 'ldr', 'tmp36', 'hcsr04', 'pir', 'tilt'] },
  { title: 'Outputs', types: ['led', 'rgbled', 'buzzer', 'servo', 'motor', 'seg7', 'lcd', 'neopixel'] },
  { title: 'Passives and power', types: ['resistor', 'capacitor', 'diode', 'npn', 'battery', 'rail'] },
  { title: 'PCB', types: ['via'] },
];

export const PALETTE: PartType[] = PART_GROUPS.flatMap((g) => g.types);

/** Pins joined inside the part itself (always on the same net). */
export function internalJoins(type: PartType): string[][] {
  if (type === 'arduino') return [['GND1', 'GND2', 'GND3']];
  if (type === 'seg7') return [['COM', 'COM2']];
  if (type === 'rail') return [Array.from({ length: 10 }, (_, i) => `P${i + 1}`), Array.from({ length: 10 }, (_, i) => `N${i + 1}`)];
  return [];
}

/** Segments lit for each digit on a 7-segment display. */
export const SEG_DIGITS: Record<number, string> = { 0: 'abcdef', 1: 'bc', 2: 'abdeg', 3: 'abcdg', 4: 'bcfg', 5: 'acdfg', 6: 'acdefg', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' };

export const LED_COLORS: Record<string, { fill: string; glow: string; vf: number }> = {
  red: { fill: '#d83a32', glow: '#ff5a4a', vf: 1.8 },
  yellow: { fill: '#e8c021', glow: '#ffe25a', vf: 2.0 },
  green: { fill: '#2fa84f', glow: '#5dff86', vf: 2.1 },
  blue: { fill: '#2f6fd8', glow: '#67a4ff', vf: 3.0 },
  white: { fill: '#e8ecef', glow: '#ffffff', vf: 3.0 },
};

export function rotatePoint(p: Point, rot: number): Point {
  switch (((rot % 360) + 360) % 360) {
    case 90:
      return { x: -p.y, y: p.x };
    case 180:
      return { x: -p.x, y: -p.y };
    case 270:
      return { x: p.y, y: -p.x };
    default:
      return { x: p.x, y: p.y };
  }
}

export function pinWorld(part: Part, pinId: string): Point {
  const pin = PARTS[part.type].pins.find((p) => p.id === pinId);
  if (!pin) return { x: part.x, y: part.y };
  const r = rotatePoint(pin, part.rot);
  return { x: part.x + r.x, y: part.y + r.y };
}

/** World-space bounding box of a part (grid units). */
export function partBox(part: Part) {
  const b = PARTS[part.type].box;
  const corners = [
    { x: b.x, y: b.y },
    { x: b.x + b.w, y: b.y },
    { x: b.x, y: b.y + b.h },
    { x: b.x + b.w, y: b.y + b.h },
  ].map((c) => rotatePoint(c, part.rot));
  const xs = corners.map((c) => c.x + part.x);
  const ys = corners.map((c) => c.y + part.y);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

export function pinLabel(part: Part, pin: string): string {
  return PARTS[part.type].pins.find((p) => p.id === pin)?.label ?? pin;
}

/** Reference designators (U1, R1, R2, D1…) in the order parts were added. */
export function refDes(parts: Part[]): Record<string, string> {
  const count: Record<string, number> = {};
  const out: Record<string, string> = {};
  for (const p of parts) {
    const prefix = PARTS[p.type].prefix;
    count[prefix] = (count[prefix] ?? 0) + 1;
    out[p.id] = `${prefix}${count[prefix]}`;
  }
  return out;
}

export const pinKey = (r: PinRef) => `${r.part}:${r.pin}`;

export function formatOhms(ohms: number): string {
  if (ohms >= 1e6) return `${trim(ohms / 1e6)} MΩ`;
  if (ohms >= 1e3) return `${trim(ohms / 1e3)} kΩ`;
  return `${trim(ohms)} Ω`;
}
const trim = (n: number) => String(Number(n.toFixed(2)));

/** Four-band resistor colour code for the drawing. */
const BAND = ['#1a1a1a', '#7a4a1f', '#d7322b', '#ef8a1c', '#f2d21b', '#2f9a44', '#2c5fd1', '#8a3fc0', '#8c8c8c', '#f4f4f4'];
export function resistorBands(ohms: number): string[] {
  if (!(ohms > 0)) return [BAND[0]!, BAND[0]!, BAND[0]!];
  let exp = Math.floor(Math.log10(ohms)) - 1;
  let digits = Math.round(ohms / 10 ** exp);
  if (digits >= 100) {
    digits = Math.round(digits / 10);
    exp += 1;
  }
  const d1 = Math.floor(digits / 10);
  const d2 = digits % 10;
  const mult = Math.max(0, Math.min(9, exp));
  return [BAND[d1]!, BAND[d2]!, BAND[mult]!];
}
