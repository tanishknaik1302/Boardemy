/**
 * The circuits curriculum: guided lessons that teach one part (and one idea) at a time.
 *
 * Every step is checked automatically, the same way the 3D lessons are. A step can look at:
 *   - the design (which parts, which pins share a net, which layer a trace is on),
 *   - the sketch text (did you add pinMode / analogWrite / tone …),
 *   - what happened while the simulation ran (the Observer below records every change: was the
 *     LED lit while the button was held? did the servo reach both ends?).
 * Each lesson also carries a worked solution, used by "Show me" and by the automated tests.
 */
import { checkDesign, inputOf, type Evaluation, type IoState, type Issue, type Netlist } from './circuit';
import { EXAMPLES } from './examples';
import { PARTS } from './parts';
import type { Design, Part, PartType, Rotation, Wire } from './types';

/* ───────────────────────── what the simulation did ───────────────────────── */

export interface Sample {
  /** Buttons held, switches flipped, tilt tipped, PIR waved at. */
  held: string[];
  /** Knob and sensor settings by part id (pot position, LDR light, °C, cm). */
  input: Record<string, number>;
  leds: Record<string, number>;
  rgb: Record<string, [number, number, number]>;
  buzz: Record<string, number>;
  servo: Record<string, number | null>;
  motor: Record<string, number>;
  segs: Record<string, string>;
  lcd: Record<string, string | null>;
  pixels: Record<string, string[] | null>;
  /** When this state was first and last seen (a running count of changes). */
  firstSeen?: number;
  lastSeen?: number;
}

/** Records what the simulation shows over time, for the lesson checks. */
export class Observer {
  samples: Sample[] = [];
  /** Lines printed on the serial monitor, with the sensor settings at that moment. */
  lines: { text: string; input: Record<string, number> }[] = [];
  private partial = '';
  private last = '';

  reset() {
    this.samples = [];
    this.lines = [];
    this.partial = '';
    this.last = '';
    this.seenKeys.clear();
    this.clock = 0;
  }

  private inputs(design: Design, io: IoState): Record<string, number> {
    const out: Record<string, number> = {};
    for (const p of design.parts) {
      if (p.type === 'pot') out[p.id] = io.pot[p.id] ?? Number(p.props.position ?? 0.5);
      if (p.type === 'ldr' || p.type === 'tmp36' || p.type === 'hcsr04' || p.type === 'slide') out[p.id] = inputOf(p, io);
    }
    return out;
  }

  feed(design: Design, ev: Evaluation, io: IoState) {
    const round = (n: number) => Math.round(n * 100) / 100;
    const s: Sample = {
      held: [...io.pressed],
      input: this.inputs(design, io),
      leds: Object.fromEntries(Object.entries(ev.leds).map(([k, v]) => [k, round(v.brightness)])),
      rgb: Object.fromEntries(Object.entries(ev.rgb).map(([k, v]) => [k, [round(v.r), round(v.g), round(v.b)]])),
      buzz: Object.fromEntries(Object.entries(ev.buzzers).map(([k, v]) => [k, v.on ? v.freq : 0])),
      servo: { ...ev.servos },
      motor: Object.fromEntries(Object.entries(ev.motors).map(([k, v]) => [k, round(v.speed)])),
      segs: { ...ev.segs },
      lcd: Object.fromEntries(Object.entries(ev.lcds).map(([k, v]) => [k, v ? v.join('\n') : null])),
      pixels: { ...ev.pixels },
    };
    // Keep each different state once (a servo sweep or a colour fade repeats the same states over
    // and over), but remember when it was first and last seen, so checks can ask "this, then that".
    const key = JSON.stringify(s);
    if (key === this.last) return;
    this.last = key;
    const t = ++this.clock;
    const known = this.seenKeys.get(key);
    if (known) {
      known.lastSeen = t;
      return;
    }
    s.firstSeen = s.lastSeen = t;
    this.seenKeys.set(key, s);
    this.samples.push(s);
    if (this.samples.length > 20000) {
      const old = this.samples.splice(0, 5000);
      for (const o of old) this.seenKeys.delete(JSON.stringify({ ...o, firstSeen: undefined, lastSeen: undefined }));
    }
  }
  private seenKeys = new Map<string, Sample>();
  private clock = 0;

  serial(design: Design, io: IoState, text: string) {
    this.partial += text;
    const parts = this.partial.split('\n');
    this.partial = parts.pop() ?? '';
    for (const t of parts) this.lines.push({ text: t, input: this.inputs(design, io) });
    if (this.lines.length > 2000) this.lines.splice(0, 500);
  }
}

/* ───────────────────────── lessons ───────────────────────── */

export interface CircuitCtx {
  design: Design;
  netlist: Netlist;
  issues: Issue[];
  obs: Observer;
  view: 'circuit' | 'pcb';
}

export interface CircuitStep {
  text: string;
  hint: string;
  done: (c: CircuitCtx) => boolean;
  /** This step is ticked by running the simulation. */
  run?: boolean;
}

export type Level = 'Beginner' | 'Builder' | 'Inventor';
type DesignBase = Omit<Design, 'id' | 'created' | 'updated'>;

export interface CircuitLesson {
  id: string;
  level: Level;
  title: string;
  blurb: string;
  /** Short explanations shown with the lesson: the "why" behind it. */
  why: string[];
  /** Parts the lesson uses (all of them are in the palette). */
  parts: PartType[];
  steps: CircuitStep[];
  starter: DesignBase;
  solution: DesignBase;
}

/** A curriculum entry: a circuit lesson, or the 3D lesson that finishes the course. */
export type CourseItem = { kind: 'circuit'; lesson: CircuitLesson } | { kind: '3d'; id: string; level: Level; title: string; blurb: string };

/* ── building designs ── */
type P = [id: string, type: PartType, x: number, y: number, rot?: Rotation, props?: Record<string, string | number>];
type W = [a: string, b: string, points?: [number, number][], color?: string, layer?: 'top' | 'bottom'];
const RED = '#e2533c';
const BLACK = '#3a3f44';
const GREEN = '#34a853';
const BLUE = '#3f7fe0';
const YELLOW = '#e5b522';

function make(name: string, parts: P[], wires: W[], code: string): DesignBase {
  const ps: Part[] = parts.map(([id, type, x, y, rot = 0, props]) => ({ id, type, x, y, rot, props: { ...PARTS[type].defaults, ...props } }));
  const ws: Wire[] = wires.map(([a, b, points = [], color = GREEN, layer = 'top'], i) => {
    const [ap, apin] = a.split('.') as [string, string];
    const [bp, bpin] = b.split('.') as [string, string];
    return { id: `w${i + 1}`, a: { part: ap, pin: apin }, b: { part: bp, pin: bpin }, points: points.map(([x, y]) => ({ x, y })), color, layer };
  });
  return { name, parts: ps, wires: ws, code };
}
const UNO: P = ['u1', 'arduino', 0, 0];
const only = (name: string, code: string) => make(name, [UNO], [], code);

/* ── checks ── */
const partsOf = (c: CircuitCtx, type: PartType) => c.design.parts.filter((p) => p.type === type);
const netId = (c: CircuitCtx, id: string, pin: string) => c.netlist.netOf.get(`${id}:${pin}`);
const typeOf = (c: CircuitCtx, id: string) => c.design.parts.find((p) => p.id === id)?.type;
/** Arduino pins (D13, A0, 5V, GND…) on the same net as this pin. */
function boardPins(c: CircuitCtx, id: string, pin: string): string[] {
  const n = netId(c, id, pin);
  const net = c.netlist.nets.find((x) => x.id === n);
  return (net?.pins ?? []).filter((r) => typeOf(c, r.part) === 'arduino').map((r) => (r.pin.startsWith('GND') ? 'GND' : r.pin));
}
/** Arduino pins one resistor away from this pin (pin → resistor → this pin). */
function throughResistor(c: CircuitCtx, id: string, pin: string, kinds: PartType[] = ['resistor']): string[] {
  const n = netId(c, id, pin);
  const out: string[] = [];
  for (const r of c.design.parts.filter((p) => kinds.includes(p.type))) {
    const [p1, p2] = PARTS[r.type].pins.map((x) => x.id) as [string, string];
    if (netId(c, r.id, p1) === n) out.push(...boardPins(c, r.id, p2));
    if (netId(c, r.id, p2) === n) out.push(...boardPins(c, r.id, p1));
  }
  return out;
}
const isGnd = (pins: string[]) => pins.includes('GND');
const pinsFrom = (pins: string[], want?: string[]) => pins.filter((p) => /^[DA]\d+$/.test(p) && (!want || want.includes(p)));
/** An LED-like pair wired from an Arduino pin, through a resistor, to GND (resistor on either side). */
function ledWired(c: CircuitCtx, id: string, a: string, k: string, want?: string[]): boolean {
  const viaR = pinsFrom(throughResistor(c, id, a), want).length > 0 && isGnd(boardPins(c, id, k));
  const viaRK = pinsFrom(boardPins(c, id, a), want).length > 0 && isGnd(throughResistor(c, id, k));
  return viaR || viaRK;
}
const code = (c: CircuitCtx, re: RegExp) => re.test(c.design.code.replace(/\/\/.*$/gm, ''));
const noErrors = (c: CircuitCtx) => !c.issues.some((i) => i.level === 'error');
/** No electrical errors (crossing PCB traces only matter in the PCB lesson). */
const noCircuitErrors = (c: CircuitCtx) => !c.issues.some((i) => i.level === 'error' && !i.text.startsWith('PCB:'));
const seen = (c: CircuitCtx, test: (s: Sample) => boolean) => c.obs.samples.some(test);
/** First one thing, and later the other (so the state from before the sketch started does not count). */
const seenThen = (c: CircuitCtx, first: (s: Sample) => boolean, then: (s: Sample) => boolean) => {
  const starts = c.obs.samples.filter(first).map((s) => s.firstSeen ?? 0);
  if (!starts.length) return false;
  const t0 = Math.min(...starts);
  return c.obs.samples.some((s) => then(s) && (s.lastSeen ?? 0) > t0);
};
const has = (c: CircuitCtx, type: PartType) => partsOf(c, type).length > 0;
const PWM = ['D3', 'D5', 'D6', 'D9', 'D10', 'D11'];
const DIGITAL = Array.from({ length: 14 }, (_, i) => `D${i}`);

/* ───────────────────────── the course ───────────────────────── */

const blinkStarterCode = `// Blink: switch the LED on pin 13 on and off.
void setup() {
  // TODO: tell pin 13 it is an OUTPUT, like this:  pinMode(13, OUTPUT);
}

void loop() {
  digitalWrite(13, HIGH); // on
  delay(500);             // wait half a second
  digitalWrite(13, LOW);  // off
  delay(500);
}
`;
const blinkCode = blinkStarterCode.replace('  // TODO: tell pin 13 it is an OUTPUT, like this:  pinMode(13, OUTPUT);', '  pinMode(13, OUTPUT);');
const BLINK_PARTS: P[] = [UNO, ['r1', 'resistor', 11, -3, 0, { ohms: 220 }], ['d1', 'led', 16, -3, 0, { color: 'red' }]];
const BLINK_WIRES: W[] = [
  ['u1.D13', 'r1.1', [], RED],
  ['r1.2', 'd1.A', [], RED],
  ['d1.K', 'u1.GND1', [[18, -3], [18, -8], [10, -8]], BLACK],
];

const buttonStarterCode = `// Light the LED only while the button is held down.
void setup() {
  pinMode(13, OUTPUT);
  pinMode(2, INPUT); // TODO: change INPUT to INPUT_PULLUP
}

void loop() {
  if (digitalRead(2) == LOW) {   // pressed: the button pulls pin 2 down to GND
    digitalWrite(13, HIGH);
  } else {
    digitalWrite(13, LOW);
  }
}
`;
const buttonCode = buttonStarterCode.replace('pinMode(2, INPUT); // TODO: change INPUT to INPUT_PULLUP', 'pinMode(2, INPUT_PULLUP);');

const dimStarterCode = `// Turn the knob to dim the LED.
void setup() {
  pinMode(9, OUTPUT);
}

void loop() {
  int knob = analogRead(A0);                  // 0 … 1023
  int brightness = map(knob, 0, 1023, 0, 255); // 0 … 255
  // TODO: send the brightness to the LED:  analogWrite(9, brightness);
}
`;
const dimCode = dimStarterCode.replace('  // TODO: send the brightness to the LED:  analogWrite(9, brightness);', '  analogWrite(9, brightness);');

const nightStarterCode = `// Night light: the LED comes on when it gets dark.
void setup() {
  pinMode(9, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  int light = 1023; // TODO: read the light sensor instead of 1023:  analogRead(A0)
  Serial.println(light);
  if (light < 400) {        // dark
    digitalWrite(9, HIGH);
  } else {                  // bright
    digitalWrite(9, LOW);
  }
  delay(100);
}
`;
const nightCode = nightStarterCode.replace('  int light = 1023; // TODO: read the light sensor instead of 1023:  analogRead(A0)', '  int light = analogRead(A0);');

const tuneStarterCode = `// Play a tune on the buzzer. Each number is a note's frequency in hertz.
// C = 262, D = 294, E = 330, F = 349, G = 392, A = 440, B = 494, high C = 523
void setup() {
}

void loop() {
  tone(8, 262);   // C
  delay(300);
  // TODO: play at least two more notes, like:  tone(8, 330);  delay(300);
  noTone(8);
  delay(600);
}
`;
const tuneCode = tuneStarterCode.replace('  // TODO: play at least two more notes, like:  tone(8, 330);  delay(300);', '  tone(8, 330);   // E\n  delay(300);\n  tone(8, 392);   // G\n  delay(300);\n  tone(8, 523);   // high C\n  delay(500);');

const servoStarterCode = `// Sweep the servo from 0° to 180° and back.
#include <Servo.h>
Servo myServo;

void setup() {
  // TODO: tell the servo which pin it is on:  myServo.attach(9);
}

void loop() {
  for (int angle = 0; angle <= 180; angle++) {
    myServo.write(angle);
    delay(10);
  }
  for (int angle = 180; angle >= 0; angle--) {
    myServo.write(angle);
    delay(10);
  }
}
`;
const servoCode = servoStarterCode.replace('  // TODO: tell the servo which pin it is on:  myServo.attach(9);', '  myServo.attach(9);');

const thermoStarterCode = `// Thermometer: print the temperature on the serial monitor.
void setup() {
  Serial.begin(9600);
}

void loop() {
  int reading = analogRead(A0);          // 0 … 1023
  float volts = reading * 5.0 / 1023.0;  // 0 … 5 V
  // TODO: turn volts into °C. The TMP36 gives 0.5 V at 0 °C and 0.01 V per degree,
  // so replace the 0 with:  (volts - 0.5) * 100
  float tempC = 0;
  Serial.print("Temperature: ");
  Serial.print(tempC);
  Serial.println(" C");
  delay(500);
}
`;
const thermoCode = thermoStarterCode.replace('  // TODO: turn volts into °C. The TMP36 gives 0.5 V at 0 °C and 0.01 V per degree,\n  // so replace the 0 with:  (volts - 0.5) * 100\n  float tempC = 0;', '  float tempC = (volts - 0.5) * 100;');

const distStarterCode = `// Distance alarm: beep when something is closer than 20 cm.
const int TRIG = 9;
const int ECHO = 10;
const int BUZZER = 8;

void setup() {
  pinMode(TRIG, OUTPUT);
  pinMode(ECHO, INPUT);
  Serial.begin(9600);
}

void loop() {
  digitalWrite(TRIG, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG, HIGH);   // a 10 µs click of ultrasound
  delayMicroseconds(10);
  digitalWrite(TRIG, LOW);
  long duration = 0; // TODO: time the echo instead of 0:  pulseIn(ECHO, HIGH)
  long cm = duration / 58;    // sound takes 58 µs to go 1 cm and back
  Serial.println(cm);
  if (cm < 20) {
    tone(BUZZER, 1000);
  } else {
    noTone(BUZZER);
  }
  delay(100);
}
`;
const distCode = distStarterCode.replace('  long duration = 0; // TODO: time the echo instead of 0:  pulseIn(ECHO, HIGH)', '  long duration = pulseIn(ECHO, HIGH);');

const traffic = EXAMPLES.find((e) => e.slug === 'traffic')!.design;
const trafficStarterCode = traffic.code.replace('  show(YELLOW_LED, 700);\n', '  // TODO: show the yellow light for 700 ms, like the other two lines\n');

const rgbStarterCode = `// RGB mood lamp: fade slowly through the colours.
const int R = 9;
const int G = 10;
const int B = 11;

void setup() {
  pinMode(R, OUTPUT);
  pinMode(G, OUTPUT);
  pinMode(B, OUTPUT);
}

void glow(int red, int green, int blue) {
  analogWrite(R, red);
  analogWrite(G, green);
  // TODO: set the blue part too:  analogWrite(B, blue);
}

void loop() {
  for (int i = 0; i <= 255; i += 5) { glow(255 - i, i, 0); delay(20); }   // red to green
  for (int i = 0; i <= 255; i += 5) { glow(0, 255 - i, i); delay(20); }   // green to blue
  for (int i = 0; i <= 255; i += 5) { glow(i, 0, 255 - i); delay(20); }   // blue to red
}
`;
const rgbCode = rgbStarterCode.replace('  // TODO: set the blue part too:  analogWrite(B, blue);', '  analogWrite(B, blue);');

const motorCode = `// Speed a motor up and down through a transistor.
const int MOTOR = 9;   // a PWM pin (~)

void setup() {
  pinMode(MOTOR, OUTPUT);
}

void loop() {
  for (int speed = 0; speed <= 255; speed += 5) {   // speed up
    analogWrite(MOTOR, speed);
    delay(30);
  }
  delay(500);
  for (int speed = 255; speed >= 0; speed -= 5) {   // slow down
    analogWrite(MOTOR, speed);
    delay(30);
  }
  delay(1000);                                      // stopped
}
`;

/** The button circuit, drawn so two traces of different nets cross: a job for the PCB lesson. */
const PCB_PARTS: P[] = [UNO, ['r1', 'resistor', 11, -3, 0, { ohms: 220 }], ['d1', 'led', 16, -3, 0, { color: 'green' }], ['sw1', 'button', 2, -4]];
const pcbWires = (fixed: boolean): W[] => [
  ['u1.D13', 'r1.1', [], RED],
  ['r1.2', 'd1.A', [], RED],
  ['sw1.1', 'u1.D2', [[2, -10], [25, -10], [25, -1], [23, -1]], YELLOW],
  ['sw1.2', 'u1.GND1', [[5, -1], [10, -1]], BLACK],
  ...(fixed
    ? ([
        ['d1.K', 'tp1.V', [], BLACK, 'top'],
        ['tp1.V', 'u1.GND1', [[17, -12], [10, -12]], BLACK, 'bottom'],
      ] as W[])
    : ([['d1.K', 'u1.GND1', [[17, -12], [10, -12]], BLACK]] as W[])),
];

export const CIRCUIT_LESSONS: CircuitLesson[] = [
  {
    id: 'c-blink',
    level: 'Beginner',
    title: 'Blink an LED',
    blurb: 'Your first circuit: an LED, a resistor and three lines of code.',
    why: [
      'An LED is a one-way light: current goes in the long leg (+) and out the short leg (−).',
      'On its own an LED lets through as much current as it can and burns out in a flash. The resistor is a speed bump: with 220 Ω only about 13 mA flows, which is just right.',
      'pinMode tells the pin it is an output, digitalWrite switches it on (HIGH = 5 V) or off (LOW = 0 V), and delay waits.',
    ],
    parts: ['arduino', 'led', 'resistor'],
    starter: only('Blink an LED', blinkStarterCode),
    solution: make('Blink an LED', BLINK_PARTS, BLINK_WIRES, blinkCode),
    steps: [
      { text: 'Add an LED.', hint: 'Click LED in the Outputs list, or drag it onto the mat above the Arduino.', done: (c) => has(c, 'led') },
      { text: 'Add a resistor between 220 Ω and 1 kΩ.', hint: 'Click Resistor in Passives and power. 220 Ω is already picked; you can change it in Properties.', done: (c) => partsOf(c, 'resistor').some((r) => Number(r.props.ohms) >= 150 && Number(r.props.ohms) <= 1000) },
      {
        text: 'Wire pin 13 → resistor → LED long leg (+). Then the short leg (−) → GND.',
        hint: 'Click a pin, then the pin it goes to. Pin 13 is on the top header; GND is just left of it. The LED\'s + leg is the left one.',
        done: (c) => partsOf(c, 'led').some((l) => ledWired(c, l.id, 'A', 'K', ['D13'])),
      },
      { text: 'In the code, add pinMode(13, OUTPUT); inside setup.', hint: 'Replace the TODO line in setup() with  pinMode(13, OUTPUT);  (the semicolon matters).', done: (c) => code(c, /pinMode\s*\(\s*(13|LED_BUILTIN)\s*,\s*OUTPUT\s*\)/) },
      { text: 'Press Start simulation and watch it blink.', hint: 'The green button at the top right. Your LED should flash on and off every half second.', run: true, done: (c) => partsOf(c, 'led').some((l) => seenThen(c, (s) => (s.leds[l.id] ?? 0) > 0.5, (s) => (s.leds[l.id] ?? 1) === 0)) },
    ],
  },
  {
    id: 'c-button',
    level: 'Beginner',
    title: 'Button controls an LED',
    blurb: 'Read a push button and switch the LED with it.',
    why: [
      'A button connects its two legs only while you press it.',
      'An input pin that is connected to nothing "floats": it picks up noise and reads random HIGHs and LOWs.',
      'INPUT_PULLUP switches on a resistor inside the Arduino that gently holds the pin HIGH. Pressing the button connects it to GND, so pressed reads LOW.',
    ],
    parts: ['arduino', 'led', 'resistor', 'button'],
    starter: make('Button controls an LED', BLINK_PARTS, BLINK_WIRES, buttonStarterCode),
    solution: make('Button controls an LED', [...BLINK_PARTS, ['sw1', 'button', 24, -4]], [...BLINK_WIRES, ['u1.D2', 'sw1.1', [], YELLOW], ['sw1.2', 'u1.GND1', [[27, -9], [9, -9], [9, 1]], BLACK]], buttonCode),
    steps: [
      { text: 'Add a push button.', hint: 'Click Push button in the Inputs list.', done: (c) => has(c, 'button') },
      { text: 'Wire one leg of the button to pin 2 and the other leg to GND.', hint: 'Pin 2 is near the right end of the top header. Any GND pin works.', done: (c) => partsOf(c, 'button').some((b) => (boardPins(c, b.id, '1').includes('D2') && isGnd(boardPins(c, b.id, '2'))) || (boardPins(c, b.id, '2').includes('D2') && isGnd(boardPins(c, b.id, '1')))) },
      { text: 'Change pin 2 to INPUT_PULLUP in the code.', hint: 'Find  pinMode(2, INPUT);  and make it  pinMode(2, INPUT_PULLUP);', done: (c) => code(c, /pinMode\s*\(\s*2\s*,\s*INPUT_PULLUP\s*\)/) },
      {
        text: 'Run it: the LED is on while you hold the button, and off when you let go.',
        hint: 'Start the simulation, then press and hold the button with the mouse. Let go to check it turns off.',
        run: true,
        done: (c) => partsOf(c, 'button').some((b) => partsOf(c, 'led').some((l) => seenThen(c, (s) => s.held.includes(b.id) && (s.leds[l.id] ?? 0) > 0.5, (s) => !s.held.includes(b.id) && s.leds[l.id] === 0))),
      },
    ],
  },
  {
    id: 'c-dimmer',
    level: 'Beginner',
    title: 'Knob dims an LED',
    blurb: 'Read a potentiometer with analogRead and dim an LED with PWM.',
    why: [
      'A potentiometer is a resistor with a slider (the wiper). With its ends on 5V and GND, the wiper gives any voltage in between.',
      'analogRead turns 0–5 V into a number from 0 to 1023.',
      'A pin cannot give "half" a volt, so analogWrite flicks it on and off very fast (PWM). The longer it is on, the brighter the LED looks. Only the pins marked ~ can do it: 3, 5, 6, 9, 10, 11.',
    ],
    parts: ['arduino', 'pot', 'led', 'resistor'],
    starter: only('Knob dims an LED', dimStarterCode),
    solution: make(
      'Knob dims an LED',
      [UNO, ['rv1', 'pot', 17, 24], ['r1', 'resistor', 13, -4, 0, { ohms: 220 }], ['d1', 'led', 18, -4, 0, { color: 'yellow' }]],
      [['rv1.1', 'u1.GND2', [[17, 26], [12, 26]], BLACK], ['rv1.W', 'u1.A0', [], YELLOW], ['rv1.2', 'u1.5V', [[19, 27], [11, 27]], RED], ['u1.D9', 'r1.1', [], GREEN], ['r1.2', 'd1.A', [], GREEN], ['d1.K', 'u1.GND1', [[19, -9], [10, -9]], BLACK]],
      dimCode,
    ),
    steps: [
      { text: 'Add a potentiometer: outer legs to 5V and GND, the middle leg (wiper) to A0.', hint: '5V and A0 are on the bottom header of the Arduino.', done: (c) => partsOf(c, 'pot').some((p) => boardPins(c, p.id, 'W').includes('A0') && ((boardPins(c, p.id, '1').includes('5V') && isGnd(boardPins(c, p.id, '2'))) || (boardPins(c, p.id, '2').includes('5V') && isGnd(boardPins(c, p.id, '1'))))) },
      { text: 'Wire an LED with a 220 Ω resistor to pin 9 (a ~ PWM pin).', hint: 'Pin 9 → resistor → LED + leg, LED − leg → GND. Pins with a ~ can dim.', done: (c) => partsOf(c, 'led').some((l) => ledWired(c, l.id, 'A', 'K', ['D9'])) },
      { text: 'Add analogWrite(9, brightness); to the loop.', hint: 'Replace the TODO line with  analogWrite(9, brightness);', done: (c) => code(c, /analogWrite\s*\(\s*9\s*,/) },
      {
        text: 'Run it and turn the knob: the LED should glow dim, then bright.',
        hint: 'Start the simulation and drag the knob up or down (or use the Knob slider in Properties).',
        run: true,
        done: (c) => partsOf(c, 'led').some((l) => seen(c, (s) => (s.leds[l.id] ?? 0) > 0.05 && (s.leds[l.id] ?? 0) < 0.5) && seen(c, (s) => (s.leds[l.id] ?? 0) > 0.8)),
      },
    ],
  },
  {
    id: 'c-night',
    level: 'Beginner',
    title: 'Night light',
    blurb: 'A light sensor switches an LED on when it gets dark.',
    why: [
      'An LDR (light-dependent resistor) changes its resistance: low in bright light, high in the dark.',
      'An Arduino measures volts, not ohms. Put the LDR in series with a fixed 10 kΩ resistor (a voltage divider) and the middle point changes voltage with the light.',
      'Watch the serial monitor to see the numbers, then pick the point where it counts as "dark".',
    ],
    parts: ['arduino', 'ldr', 'resistor', 'led'],
    starter: only('Night light', nightStarterCode),
    solution: make(
      'Night light',
      [UNO, ['ldr1', 'ldr', 17, 24], ['r2', 'resistor', 20, 27, 0, { ohms: 10000 }], ['r1', 'resistor', 13, -4, 0, { ohms: 220 }], ['d1', 'led', 18, -4, 0, { color: 'white' }]],
      [['ldr1.1', 'u1.5V', [], RED], ['ldr1.2', 'u1.A0', [], YELLOW], ['r2.1', 'u1.A0', [], YELLOW], ['r2.2', 'u1.GND2', [], BLACK], ['u1.D9', 'r1.1', [], GREEN], ['r1.2', 'd1.A', [], GREEN], ['d1.K', 'u1.GND1', [[19, -9], [10, -9]], BLACK]],
      nightCode,
    ),
    steps: [
      { text: 'Add a light sensor (LDR): one leg to 5V, the other to A0.', hint: 'Light sensor (LDR) is in the Inputs list.', done: (c) => partsOf(c, 'ldr').some((l) => (boardPins(c, l.id, '1').includes('5V') && boardPins(c, l.id, '2').includes('A0')) || (boardPins(c, l.id, '2').includes('5V') && boardPins(c, l.id, '1').includes('A0'))) },
      { text: 'Add a 10 kΩ resistor from A0 to GND to finish the voltage divider.', hint: 'Add a Resistor, set it to 10 kΩ in Properties, then wire one end to A0 and the other to GND.', done: (c) => partsOf(c, 'resistor').some((r) => Number(r.props.ohms) >= 4700 && Number(r.props.ohms) <= 47000 && ((boardPins(c, r.id, '1').includes('A0') && isGnd(boardPins(c, r.id, '2'))) || (boardPins(c, r.id, '2').includes('A0') && isGnd(boardPins(c, r.id, '1'))))) },
      { text: 'Wire an LED with a 220 Ω resistor to pin 9.', hint: 'Pin 9 → 220 Ω → LED + leg, LED − leg → GND.', done: (c) => partsOf(c, 'led').some((l) => ledWired(c, l.id, 'A', 'K', ['D9'])) },
      { text: 'Read the sensor: add  int light = analogRead(A0);', hint: 'Change  int light = 1023;  to  int light = analogRead(A0);', done: (c) => code(c, /analogRead\s*\(\s*A0\s*\)/) },
      {
        text: 'Run it: cover the sensor (dark) and the LED turns on; give it light and it turns off.',
        hint: 'While simulating, drag the light sensor down for dark and up for bright.',
        run: true,
        done: (c) => partsOf(c, 'ldr').some((ldr) => partsOf(c, 'led').some((l) => seenThen(c, (s) => (s.input[ldr.id] ?? 1) < 0.35 && (s.leds[l.id] ?? 0) > 0.5, (s) => (s.input[ldr.id] ?? 0) > 0.65 && s.leds[l.id] === 0))),
      },
    ],
  },
  {
    id: 'c-tunes',
    level: 'Beginner',
    title: 'Buzzer tunes',
    blurb: 'Play notes with tone() and write your own tune.',
    why: [
      'A piezo buzzer clicks every time the voltage changes. Click it 440 times a second and you hear the note A.',
      'tone(pin, frequency) makes the pin click at that frequency all by itself; noTone(pin) stops it.',
      'Higher numbers make higher notes. Doubling the number plays the same note one octave higher.',
    ],
    parts: ['arduino', 'buzzer'],
    starter: only('Buzzer tunes', tuneStarterCode),
    solution: make('Buzzer tunes', [UNO, ['bz1', 'buzzer', 16, -4]], [['u1.D8', 'bz1.+', [], RED], ['bz1.-', 'u1.GND1', [[18, -8], [10, -8]], BLACK]], tuneCode),
    steps: [
      { text: 'Add a piezo buzzer: + to pin 8, − to GND.', hint: 'Piezo buzzer is in the Outputs list. Its + leg is the left one.', done: (c) => partsOf(c, 'buzzer').some((b) => boardPins(c, b.id, '+').includes('D8') && isGnd(boardPins(c, b.id, '-'))) },
      { text: 'Add at least two more notes with tone(8, …).', hint: 'Copy the  tone(8, 262);  delay(300);  lines and change the numbers. The list at the top has the notes.', done: (c) => new Set([...c.design.code.replace(/\/\/.*$/gm, '').matchAll(/tone\s*\(\s*8\s*,\s*(\d+)/g)].map((m) => m[1])).size >= 3 },
      {
        text: 'Run it and listen: three or more different notes play.',
        hint: 'Start the simulation. Press Sound off in the toolbar to turn the sound on.',
        run: true,
        done: (c) => partsOf(c, 'buzzer').some((b) => new Set(c.obs.samples.map((s) => s.buzz[b.id] ?? 0).filter((f) => f > 0)).size >= 3),
      },
    ],
  },
  {
    id: 'c-servo',
    level: 'Builder',
    title: 'Servo sweep',
    blurb: 'Turn a servo to exact angles with the Servo library.',
    why: [
      'A servo is a motor with a brain: you tell it an angle (0° to 180°) and it turns there and holds it.',
      'It has three wires: brown to GND, red to 5V, and orange for the signal from any pin.',
      'The Servo library sends the right pulses for you: attach() picks the pin and write() sets the angle.',
    ],
    parts: ['arduino', 'servo'],
    starter: only('Servo sweep', servoStarterCode),
    solution: make('Servo sweep', [UNO, ['m1', 'servo', 16, -4]], [['m1.GND', 'u1.GND1', [], BLACK], ['m1.V', 'u1.5V', [[17, -2], [28, -2], [28, 22], [11, 22]], RED], ['m1.SIG', 'u1.D9', [], YELLOW]], servoCode),
    steps: [
      { text: 'Add a servo motor: brown to GND, red to 5V, orange (signal) to pin 9.', hint: 'Servo motor is in the Outputs list. Its three pins are GND, 5V and signal, left to right.', done: (c) => partsOf(c, 'servo').some((s) => isGnd(boardPins(c, s.id, 'GND')) && boardPins(c, s.id, 'V').includes('5V') && boardPins(c, s.id, 'SIG').includes('D9')) },
      { text: 'Attach the servo to pin 9 in setup.', hint: 'Replace the TODO line with  myServo.attach(9);', done: (c) => code(c, /\.attach\s*\(\s*9\s*\)/) },
      {
        text: 'Run it: the arm sweeps all the way from 0° to 180°.',
        hint: 'Start the simulation and watch the white arm on top of the servo.',
        run: true,
        done: (c) => partsOf(c, 'servo').some((s) => seen(c, (x) => (x.servo[s.id] ?? 90) <= 10) && seen(c, (x) => (x.servo[s.id] ?? 90) >= 170)),
      },
    ],
  },
  {
    id: 'c-thermo',
    level: 'Builder',
    title: 'Thermometer',
    blurb: 'Measure the temperature and print it on the serial monitor.',
    why: [
      'The TMP36 turns temperature into voltage: 0.5 V at 0 °C, plus 0.01 V (10 mV) for every degree warmer.',
      'analogRead gives 0–1023, so first turn it back into volts (× 5.0 ÷ 1023), then into degrees.',
      'Serial.print sends text to the serial monitor, the Arduino\'s way of talking back to you. A 16×2 LCD can show the same numbers without a computer: try it after this lesson.',
    ],
    parts: ['arduino', 'tmp36'],
    starter: only('Thermometer', thermoStarterCode),
    solution: make('Thermometer', [UNO, ['t1', 'tmp36', 17, 24]], [['t1.VS', 'u1.5V', [], RED], ['t1.OUT', 'u1.A0', [], YELLOW], ['t1.GND', 'u1.GND2', [[19, 26], [12, 26]], BLACK]], thermoCode),
    steps: [
      { text: 'Add a TMP36: +Vs to 5V, Vout to A0, GND to GND.', hint: 'Temperature sensor (TMP36) is in Inputs. Flat side towards you, the pins are +Vs, Vout, GND.', done: (c) => partsOf(c, 'tmp36').some((t) => boardPins(c, t.id, 'VS').includes('5V') && boardPins(c, t.id, 'OUT').includes('A0') && isGnd(boardPins(c, t.id, 'GND'))) },
      { text: 'Add the line that turns volts into °C.', hint: 'Change  float tempC = 0;  to  float tempC = (volts - 0.5) * 100;', done: (c) => code(c, /tempC\s*=\s*\(\s*volts\s*-\s*0?\.5\s*\)\s*\*\s*100/) },
      {
        text: 'Run it: the serial monitor shows the right temperature, and it changes when you warm the sensor.',
        hint: 'Start the simulation and drag the sensor up to warm it. The serial monitor is under the code.',
        run: true,
        done: (c) => {
          const t = partsOf(c, 'tmp36')[0];
          if (!t) return false;
          const good = c.obs.lines.filter((l) => {
            const n = Number(l.text.match(/-?\d+(\.\d+)?/)?.[0]);
            return Number.isFinite(n) && Math.abs(n - (l.input[t.id] ?? 22)) <= 1.5;
          });
          return new Set(good.map((l) => Math.round(l.input[t.id] ?? 0))).size >= 2;
        },
      },
    ],
  },
  {
    id: 'c-distance',
    level: 'Builder',
    title: 'Distance alarm',
    blurb: 'Measure distance with ultrasound and beep when something gets close.',
    why: [
      'The HC-SR04 works like a bat: it sends a click of sound too high for us to hear and listens for the echo.',
      'pulseIn(ECHO, HIGH) measures how long the echo took, in microseconds. Sound needs about 58 µs to go 1 cm there and back, so centimetres = microseconds ÷ 58.',
      'Then it is just an if: closer than 20 cm, beep; otherwise, stay quiet.',
    ],
    parts: ['arduino', 'hcsr04', 'buzzer'],
    starter: only('Distance alarm', distStarterCode),
    solution: make(
      'Distance alarm',
      [UNO, ['us1', 'hcsr04', 16, -6], ['bz1', 'buzzer', 27, -4]],
      [['us1.VCC', 'u1.5V', [[16, -3], [29, -3], [29, 23], [11, 23]], RED], ['us1.GND', 'u1.GND1', [[19, -2], [10, -2]], BLACK], ['us1.TRIG', 'u1.D9', [], YELLOW], ['us1.ECHO', 'u1.D10', [], BLUE], ['bz1.+', 'u1.D8', [], GREEN], ['bz1.-', 'u1.GND1', [[28, -1], [10, -1]], BLACK]],
      distCode,
    ),
    steps: [
      { text: 'Add the distance sensor: VCC to 5V, GND to GND, Trig to pin 9, Echo to pin 10.', hint: 'Distance sensor (HC-SR04) is in Inputs. Pins left to right: VCC, Trig, Echo, GND.', done: (c) => partsOf(c, 'hcsr04').some((u) => boardPins(c, u.id, 'VCC').includes('5V') && isGnd(boardPins(c, u.id, 'GND')) && boardPins(c, u.id, 'TRIG').includes('D9') && boardPins(c, u.id, 'ECHO').includes('D10')) },
      { text: 'Add a buzzer: + to pin 8, − to GND.', hint: 'Piezo buzzer, from Outputs.', done: (c) => partsOf(c, 'buzzer').some((b) => boardPins(c, b.id, '+').includes('D8') && isGnd(boardPins(c, b.id, '-'))) },
      { text: 'Time the echo with pulseIn.', hint: 'Change  long duration = 0;  to  long duration = pulseIn(ECHO, HIGH);', done: (c) => code(c, /pulseIn\s*\(\s*(ECHO|10)\s*,\s*HIGH\s*\)/) },
      {
        text: 'Run it: it beeps when the object is closer than 20 cm and is quiet when it is far away.',
        hint: 'While simulating, drag the sensor down to bring the object closer, up to move it away.',
        run: true,
        done: (c) => partsOf(c, 'hcsr04').some((u) => partsOf(c, 'buzzer').some((b) => seenThen(c, (s) => (s.input[u.id] ?? 99) < 18 && (s.buzz[b.id] ?? 0) > 0, (s) => (s.input[u.id] ?? 0) > 30 && s.buzz[b.id] === 0))),
      },
    ],
  },
  {
    id: 'c-traffic',
    level: 'Builder',
    title: 'Traffic light',
    blurb: 'Three LEDs, three resistors and your own function.',
    why: [
      'Each LED needs its own resistor. Sharing one resistor makes the LEDs fight over the current.',
      'A function (here show) is a recipe you write once and use many times: switch everything off, switch one light on, wait.',
      'Real traffic lights go green, yellow, red. Can you add the red-and-yellow step some countries use?',
    ],
    parts: ['arduino', 'led', 'resistor'],
    starter: { ...traffic, name: 'Traffic light', code: trafficStarterCode },
    solution: { ...traffic, name: 'Traffic light' },
    steps: [
      { text: 'Check the wiring: three LEDs, each with its own resistor, on pins 13, 10 and 7.', hint: 'Open Checks to see any problems. Every LED goes pin → resistor → LED → GND.', done: (c) => ['D13', 'D10', 'D7'].every((pin) => partsOf(c, 'led').some((l) => ledWired(c, l.id, 'A', 'K', [pin]))) },
      { text: 'Add the missing yellow step to the loop.', hint: 'Replace the TODO line with  show(YELLOW_LED, 700);', done: (c) => code(c, /show\s*\(\s*YELLOW_LED\s*,\s*\d+\s*\)/) },
      {
        text: 'Run it: green, yellow and red each light up, one at a time.',
        hint: 'Start the simulation and watch a full cycle (about 5 seconds).',
        run: true,
        done: (c) => {
          const leds = partsOf(c, 'led');
          return leds.length >= 3 && leds.every((l) => seen(c, (s) => (s.leds[l.id] ?? 0) > 0.5 && leds.every((o) => o.id === l.id || (s.leds[o.id] ?? 0) === 0)));
        },
      },
    ],
  },
  {
    id: 'c-rgb',
    level: 'Builder',
    title: 'RGB mood lamp',
    blurb: 'Mix red, green and blue light to make any colour.',
    why: [
      'An RGB LED is three LEDs in one: red, green and blue. They share the long leg, which goes to GND (common cathode).',
      'Each colour needs its own resistor and its own PWM pin, so you can set how bright each one is.',
      'Mixing light is not like mixing paint: red + green makes yellow, and all three together make white.',
    ],
    parts: ['arduino', 'rgbled', 'resistor'],
    starter: only('RGB mood lamp', rgbStarterCode),
    solution: make(
      'RGB mood lamp',
      [UNO, ['d1', 'rgbled', 18, -4], ['r1', 'resistor', 2, -6, 0, { ohms: 220 }], ['r2', 'resistor', 2, -9, 0, { ohms: 220 }], ['r3', 'resistor', 2, -12, 0, { ohms: 220 }]],
      [['u1.D9', 'r1.1', [], RED], ['r1.2', 'd1.R', [], RED], ['u1.D10', 'r2.1', [], GREEN], ['r2.2', 'd1.G', [], GREEN], ['u1.D11', 'r3.1', [], BLUE], ['r3.2', 'd1.B', [], BLUE], ['d1.K', 'u1.GND1', [], BLACK]],
      rgbCode,
    ),
    steps: [
      { text: 'Add an RGB LED and wire its long leg (common −) to GND.', hint: 'RGB LED is in Outputs. Its pins are red, common −, green, blue.', done: (c) => partsOf(c, 'rgbled').some((d) => isGnd(boardPins(c, d.id, 'K'))) },
      {
        text: 'Wire red to pin 9, green to pin 10 and blue to pin 11, each through its own 220 Ω resistor.',
        hint: 'Three resistors: pin 9 → resistor → red leg, and the same for green and blue.',
        done: (c) => partsOf(c, 'rgbled').some((d) => pinsFrom(throughResistor(c, d.id, 'R'), ['D9']).length > 0 && pinsFrom(throughResistor(c, d.id, 'G'), ['D10']).length > 0 && pinsFrom(throughResistor(c, d.id, 'B'), ['D11']).length > 0),
      },
      { text: 'Finish glow(): set the blue part with analogWrite.', hint: 'Replace the TODO line with  analogWrite(B, blue);', done: (c) => code(c, /analogWrite\s*\(\s*(B|11)\s*,\s*blue\s*\)/) },
      {
        text: 'Run it: the lamp fades through red, green, blue and the mixed colours in between.',
        hint: 'Start the simulation and watch the colours change.',
        run: true,
        done: (c) => partsOf(c, 'rgbled').some((d) => [0, 1, 2].every((k) => seen(c, (s) => (s.rgb[d.id]?.[k] ?? 0) > 0.7)) && seen(c, (s) => (s.rgb[d.id] ?? [0, 0, 0]).filter((v) => v > 0.3).length >= 2)),
      },
    ],
  },
  {
    id: 'c-motor',
    level: 'Inventor',
    title: 'Motor with a transistor',
    blurb: 'Switch a big load with a small signal, and protect it with a diode.',
    why: [
      'A motor needs about 200 mA. An Arduino pin can give only about 20 mA, so the motor would damage the pin.',
      'A transistor is a switch you control with a tiny current: pin → 1 kΩ → base, and the big motor current flows from collector to emitter.',
      'When a spinning motor is switched off it kicks back a voltage spike. A diode across the motor, stripe towards +, gives that spike a safe way out.',
    ],
    parts: ['arduino', 'motor', 'npn', 'diode', 'resistor'],
    starter: only('Motor with a transistor', motorCode),
    solution: make(
      'Motor with a transistor',
      [UNO, ['q1', 'npn', 16, -4], ['r1', 'resistor', 10, -8, 0, { ohms: 1000 }], ['m1', 'motor', 22, -4], ['d1', 'diode', 21, -15]],
      [['u1.D9', 'r1.1', [], YELLOW], ['r1.2', 'q1.B', [], YELLOW], ['q1.E', 'u1.GND1', [], BLACK], ['q1.C', 'm1.-', [], GREEN], ['m1.+', 'u1.5V', [[22, -1], [30, -1], [30, 23], [11, 23]], RED], ['d1.K', 'm1.+', [], RED], ['d1.A', 'm1.-', [], GREEN]],
      motorCode,
    ),
    steps: [
      { text: 'Add an NPN transistor and a 1 kΩ resistor from pin 9 to its base (B).', hint: 'NPN transistor is in Passives and power. Flat side towards you the pins are E, B, C. Set the resistor to 1 kΩ.', done: (c) => partsOf(c, 'npn').some((q) => pinsFrom(throughResistor(c, q.id, 'B'), ['D9']).length > 0 && c.design.parts.some((r) => r.type === 'resistor' && Number(r.props.ohms) >= 470 && Number(r.props.ohms) <= 4700)) },
      { text: 'Connect the emitter (E) to GND.', hint: 'The left pin of the transistor goes to any GND.', done: (c) => partsOf(c, 'npn').some((q) => isGnd(boardPins(c, q.id, 'E'))) },
      {
        text: 'Add a DC motor: + to 5V, − to the collector (C).',
        hint: 'The motor sits between 5V and the transistor: the transistor switches its GND side.',
        done: (c) => partsOf(c, 'motor').some((m) => boardPins(c, m.id, '+').includes('5V') && partsOf(c, 'npn').some((q) => netId(c, q.id, 'C') === netId(c, m.id, '-'))),
      },
      { text: 'Add a diode across the motor, stripe (cathode) on the + side.', hint: 'Diode is in Passives and power. Its right end (with the stripe) goes to motor +, the left end to motor −.', done: (c) => partsOf(c, 'motor').some((m) => partsOf(c, 'diode').some((d) => netId(c, d.id, 'K') === netId(c, m.id, '+') && netId(c, d.id, 'A') === netId(c, m.id, '-'))) },
      { text: 'Run it: the motor speeds up, slows down and stops.', hint: 'Start the simulation and watch the motor shaft.', run: true, done: (c) => noCircuitErrors(c) && partsOf(c, 'motor').some((m) => seen(c, (s) => (s.motor[m.id] ?? 0) > 0.05 && (s.motor[m.id] ?? 0) < 0.5) && seenThen(c, (s) => (s.motor[m.id] ?? 0) > 0.7, (s) => s.motor[m.id] === 0)) },
    ],
  },
  {
    id: 'c-pcb',
    level: 'Inventor',
    title: 'Make it a PCB',
    blurb: 'Turn a breadboard circuit into a real printed circuit board.',
    why: [
      'A PCB (printed circuit board) swaps the jumper wires for flat copper tracks called traces, so the circuit is tough and tidy.',
      'Two traces from different nets must never cross on the same layer: they would touch and short. A board has a top and a bottom layer, so one trace can go underneath.',
      'A via is a little copper-lined hole that lets a trace jump from the top layer to the bottom one. Pads are where the legs are soldered, mounting holes hold the board in a box, and the white silkscreen labels say what goes where.',
    ],
    parts: ['arduino', 'led', 'resistor', 'button', 'via'],
    starter: make('Make it a PCB', PCB_PARTS, pcbWires(false), buttonCode),
    solution: make('Make it a PCB', [...PCB_PARTS, ['tp1', 'via', 17, -8]], pcbWires(true), buttonCode),
    steps: [
      { text: 'Switch to the PCB view.', hint: 'Press PCB next to Circuit in the top bar.', done: (c) => c.view === 'pcb' },
      {
        text: 'Two traces cross: fix it so no traces from different nets cross on the same layer.',
        hint: 'In the PCB view, open Checks to find the crossing. Click one of the traces and set its PCB layer to Bottom, or reroute it.',
        done: (c) => c.view === 'pcb' && !c.issues.some((i) => i.text.startsWith('PCB: two traces')),
      },
      {
        text: 'Use a via: route a trace on the top layer into a via, and out of it on the bottom layer.',
        hint: 'Add a Via (in the PCB group). Wire a part pin to the via, then the via to where the trace should go, and put that second trace on the Bottom layer.',
        done: (c) => partsOf(c, 'via').some((v) => {
          const ws = c.design.wires.filter((w) => (w.a.part === v.id || w.b.part === v.id));
          return ws.some((w) => w.layer === 'top') && ws.some((w) => w.layer === 'bottom');
        }),
      },
      { text: 'Finish with no errors in Checks.', hint: 'Open Checks. Warnings are fine; errors (red) need fixing.', done: (c) => noErrors(c) },
    ],
  },
];

/** The whole course, in order. The last lesson happens in the 3D workspace. */
export const COURSE: CourseItem[] = [
  ...CIRCUIT_LESSONS.map((lesson) => ({ kind: 'circuit' as const, lesson })),
  { kind: '3d', id: 'enclosure', level: 'Inventor', title: 'Print a box for your circuit', blurb: 'Capstone: design a case that fits your PCB, with a hole for the USB cable, then print it.' },
];

export const LEVELS: { level: Level; blurb: string }[] = [
  { level: 'Beginner', blurb: 'Lights, buttons, knobs and sound.' },
  { level: 'Builder', blurb: 'Sensors, motors that move to an angle, and code with functions.' },
  { level: 'Inventor', blurb: 'Switch big loads, make a real PCB and print a case for it.' },
];

export interface CircuitLessonState {
  doneFlags: boolean[];
  stepIndex: number;
  finished: boolean;
}

export function evaluateLesson(lesson: CircuitLesson, ctx: CircuitCtx): CircuitLessonState {
  const doneFlags = lesson.steps.map((s) => {
    try {
      return s.done(ctx);
    } catch {
      return false;
    }
  });
  const first = doneFlags.indexOf(false);
  return { doneFlags, stepIndex: first === -1 ? lesson.steps.length : first, finished: first === -1 };
}

/** Build a context for a design (for the tests, and when no simulation has run yet). */
export function staticCtx(design: Design, netlist: Netlist, obs = new Observer(), view: 'circuit' | 'pcb' = 'circuit'): CircuitCtx {
  return { design, netlist, issues: checkDesign(design, netlist, { pcb: view === 'pcb' }), obs, view };
}
export { DIGITAL };
