/**
 * Runs an Arduino sketch in the browser.
 *
 * The sketch is translated from the C++ subset beginners use (int/float/bool/byte/long variables
 * and arrays, functions, if/for/while, #define) into async JavaScript, so delay() can pause
 * without blocking the page. It runs in real time. Not supported: pointers, structs, classes,
 * libraries, integer overflow and integer division (numbers behave like JavaScript numbers).
 */
import type { PinMode, PinState } from './circuit';

const TYPES = '(?:unsigned\\s+|signed\\s+|const\\s+|static\\s+|volatile\\s+)*(?:void|int|long|short|float|double|bool|boolean|byte|char|word|String|size_t|u?int(?:8|16|32)_t)';

export function translate(src: string): { js: string; functions: string[] } {
  let code = src.replace(/\r/g, '');
  code = code.replace(/^\s*#include.*$/gm, '');
  code = code.replace(/^\s*#define\s+(\w+)\s+(.+)$/gm, 'const $1 = $2;');
  // library objects: Servo myServo;  LiquidCrystal_I2C lcd(0x27, 16, 2);  Adafruit_NeoPixel strip(8, 6, NEO_GRB);
  code = code.replace(/\b(Servo|LiquidCrystal_I2C|Adafruit_NeoPixel)\s+(\w+)\s*(?:\(([^)]*)\))?\s*;/g, (_m, cls: string, name: string, args?: string) => `let ${name} = new ${cls}(${args ?? ''});`);
  // function prototypes
  code = code.replace(new RegExp(`\\b${TYPES}\\s+(\\w+)\\s*\\([^)]*\\)\\s*;`, 'g'), '');
  // function definitions
  const functions: string[] = [];
  code = code.replace(new RegExp(`\\b${TYPES}\\s+(\\w+)\\s*\\(([^)]*)\\)\\s*\\{`, 'g'), (_m, name: string, params: string) => {
    functions.push(name);
    const names = params
      .split(',')
      .map((p) => p.trim())
      .filter((p) => p && p !== 'void')
      .map((p) => (p.replace(/\[\s*\]|&|\*/g, ' ').trim().split(/\s+/).pop() ?? ''));
    return `async function ${name}(${names.join(', ')}) {`;
  });
  // casts
  code = code.replace(new RegExp(`\\(\\s*${TYPES}\\s*\\)`, 'g'), '');
  // array declarations
  code = code.replace(new RegExp(`\\b${TYPES}\\s+(\\w+)\\s*\\[[^\\]]*\\]\\s*=\\s*\\{([^}]*)\\}`, 'g'), 'let $1 = [$2]');
  code = code.replace(new RegExp(`\\b${TYPES}\\s+(\\w+)\\s*\\[\\s*(\\w+)\\s*\\]\\s*;`, 'g'), 'let $1 = new Array($2).fill(0);');
  // variable declarations
  code = code.replace(new RegExp(`\\b${TYPES}\\s+(?=[A-Za-z_])`, 'g'), 'let ');
  // awaits: delay and the sketch's own functions
  const awaited = ['delay', 'delayMicroseconds', ...functions].join('|');
  code = code.replace(new RegExp(`(?<!function\\s+)(?<![\\w.])(${awaited})\\s*\\(`, 'g'), 'await $1(');
  code = insertLoopYields(code);
  return { js: code, functions };
}

/** Lets busy loops (while (digitalRead(2) == HIGH) {}) give the page a chance to update. */
function insertLoopYields(code: string): string {
  let out = '';
  let i = 0;
  const re = /\b(while|for)\s*\(|\bdo\s*\{/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(code))) {
    if (m[0].startsWith('do')) {
      out += code.slice(i, m.index + m[0].length) + ' await __y();';
      i = m.index + m[0].length;
      continue;
    }
    // find the matching ')'
    let depth = 1;
    let j = m.index + m[0].length;
    while (j < code.length && depth > 0) {
      if (code[j] === '(') depth++;
      else if (code[j] === ')') depth--;
      j++;
    }
    let k = j;
    while (k < code.length && /\s/.test(code[k]!)) k++;
    out += code.slice(i, j);
    if (code[k] === '{') {
      out += code.slice(j, k + 1) + ' await __y();';
      i = k + 1;
    } else if (code[k] === ';' && m[1] === 'while' && !/\}\s*$/.test(code.slice(0, m.index))) {
      out += ' { await __y(); }';
      i = k + 1;
    } else {
      i = j;
    }
    re.lastIndex = Math.max(re.lastIndex, i);
  }
  return out + code.slice(i);
}

export interface SimHost {
  pins: Record<string, PinState>;
  read: (pin: string) => number | null;
  onChange: () => void;
  serial: (text: string) => void;
  /** pulseIn(pin, HIGH): echo length in µs (0 = timed out). */
  pulseIn?: (pin: string) => number;
  /** myServo.write(angle) on a pin. */
  servo?: (pin: string, angle: number) => void;
  /** The I2C LCD's two lines of text. */
  lcd?: (lines: string[], backlight: boolean) => void;
  /** strip.show(): the colours of a NeoPixel strip on a data pin. */
  pixels?: (pin: string, colours: string[]) => void;
  /** Run faster than real time (tests): delays shrink and millis() grows by this factor. */
  speed?: number;
}

class Stop extends Error {}

const pinName = (p: unknown): string => {
  if (typeof p === 'string') return p;
  const n = Number(p);
  if (n >= 14 && n <= 19) return `A${n - 14}`;
  return `D${n}`;
};
const PWM_PINS = new Set(['D3', 'D5', 'D6', 'D9', 'D10', 'D11']);

export class Sketch {
  private stopped = false;
  private start = 0;
  private yields = 0;
  error: string | null = null;

  constructor(private host: SimHost) {}

  stop() {
    this.stopped = true;
  }

  private check() {
    if (this.stopped) throw new Stop();
  }

  private sleep(ms: number) {
    return new Promise<void>((resolve, reject) => {
      if (this.stopped) return reject(new Stop());
      const wait = Math.max(0, ms / (this.host.speed ?? 1));
      const done = () => (this.stopped ? reject(new Stop()) : resolve());
      // Sped-up runs (tests) skip the browser/OS timer floor (1–15 ms) for very short waits.
      const immediate = (globalThis as { setImmediate?: (fn: () => void) => unknown }).setImmediate;
      if ((this.host.speed ?? 1) > 1 && wait < 2 && immediate) immediate(done);
      else setTimeout(done, wait);
    });
  }

  private set(pin: unknown, patch: Partial<PinState>) {
    const id = pinName(pin);
    const cur = this.host.pins[id] ?? { mode: 'INPUT' as PinMode, level: 0, duty: 0, tone: 0 };
    this.host.pins[id] = { ...cur, ...patch };
    this.host.onChange();
  }

  async run(source: string) {
    const { js } = translate(source);
    const api = this.api();
    const names = Object.keys(api);
    let factory: (...args: unknown[]) => Promise<{ setup?: () => Promise<void>; loop?: () => Promise<void> }>;
    try {
      const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor as new (...args: string[]) => typeof factory;
      factory = new AsyncFunction(
        ...names,
        `${js}\nreturn { setup: typeof setup === 'function' ? setup : undefined, loop: typeof loop === 'function' ? loop : undefined };`,
      );
    } catch (e) {
      this.error = `Your sketch has a syntax error the simulator cannot run: ${(e as Error).message}. Check for a missing ; or }.`;
      throw new Error(this.error);
    }
    this.start = performance.now();
    try {
      const { setup, loop } = await factory(...names.map((n) => api[n]));
      if (!setup || !loop) {
        this.error = 'A sketch needs both void setup() { … } and void loop() { … }.';
        throw new Error(this.error);
      }
      await setup();
      for (;;) {
        this.check();
        await loop();
        await this.sleep(0);
      }
    } catch (e) {
      if (e instanceof Stop) return;
      this.error = this.error ?? `Runtime error: ${(e as Error).message}`;
      throw e;
    }
  }

  private api(): Record<string, unknown> {
    const s = this;
    const fmt = (v: unknown, base?: unknown) =>
      typeof v === 'number' && typeof base === 'number' ? (base === 2 || base === 8 || base === 16 ? Math.trunc(v).toString(base).toUpperCase() : Number.isInteger(v) ? String(v) : v.toFixed(base)) : typeof v === 'number' && !Number.isInteger(v) ? v.toFixed(2) : String(v);
    return {
      HIGH: 1,
      LOW: 0,
      INPUT: 'INPUT',
      OUTPUT: 'OUTPUT',
      INPUT_PULLUP: 'INPUT_PULLUP',
      LED_BUILTIN: 13,
      A0: 14, A1: 15, A2: 16, A3: 17, A4: 18, A5: 19,
      DEC: 10, HEX: 16, BIN: 2, OCT: 8,
      pinMode: (pin: unknown, mode: PinMode) => {
        s.check();
        s.set(pin, { mode, ...(mode === 'OUTPUT' ? {} : { level: 0, duty: 0 }) });
      },
      digitalWrite: (pin: unknown, v: unknown) => {
        s.check();
        const level = v ? 1 : 0;
        s.set(pin, { level, duty: level, tone: 0 });
      },
      analogWrite: (pin: unknown, v: unknown) => {
        s.check();
        const n = Math.max(0, Math.min(255, Number(v) || 0));
        const id = pinName(pin);
        const cur = s.host.pins[id];
        if (!cur || cur.mode !== 'OUTPUT') s.set(pin, { mode: 'OUTPUT' });
        if (PWM_PINS.has(id)) s.set(pin, { level: n > 0 ? 1 : 0, duty: n / 255, tone: 0 });
        else s.set(pin, { level: n >= 128 ? 1 : 0, duty: n >= 128 ? 1 : 0, tone: 0 });
      },
      digitalRead: (pin: unknown) => {
        s.check();
        const v = s.host.read(pinName(pin));
        return v != null && v >= 2.5 ? 1 : 0;
      },
      analogRead: (pin: unknown) => {
        s.check();
        const id = typeof pin === 'number' && pin < 14 ? `A${pin}` : pinName(pin);
        const v = s.host.read(id);
        return v == null ? Math.floor(Math.random() * 40) + 300 : Math.round(Math.max(0, Math.min(5, v)) / 5 * 1023);
      },
      tone: (pin: unknown, freq: unknown, duration?: unknown) => {
        s.check();
        const id = pinName(pin);
        if (!s.host.pins[id] || s.host.pins[id]!.mode !== 'OUTPUT') s.set(pin, { mode: 'OUTPUT' });
        s.set(pin, { level: 1, duty: 1, tone: Number(freq) || 0 });
        if (duration) setTimeout(() => !s.stopped && s.set(pin, { level: 0, duty: 0, tone: 0 }), Number(duration) / (s.host.speed ?? 1));
      },
      noTone: (pin: unknown) => s.set(pin, { level: 0, duty: 0, tone: 0 }),
      delay: (ms: unknown) => s.sleep(Number(ms) || 0),
      delayMicroseconds: (us: unknown) => s.sleep((Number(us) || 0) / 1000),
      millis: () => Math.floor((performance.now() - s.start) * (s.host.speed ?? 1)),
      micros: () => Math.floor((performance.now() - s.start) * 1000 * (s.host.speed ?? 1)),
      pulseIn: (pin: unknown) => {
        s.check();
        return s.host.pulseIn?.(pinName(pin)) ?? 0;
      },
      Servo: class {
        private pin: string | null = null;
        private angle = 90;
        attach(pin: unknown) {
          this.pin = pinName(pin);
          s.host.servo?.(this.pin, this.angle); // the library starts at 90°
          s.host.onChange();
        }
        write(a: unknown) {
          s.check();
          this.angle = Math.max(0, Math.min(180, Math.round(Number(a) || 0)));
          if (this.pin) {
            s.host.servo?.(this.pin, this.angle);
            s.host.onChange();
          }
        }
        writeMicroseconds(us: unknown) {
          this.write(((Number(us) - 544) / (2400 - 544)) * 180);
        }
        read() {
          return this.angle;
        }
        attached() {
          return this.pin !== null;
        }
        detach() {
          this.pin = null;
        }
      },
      LiquidCrystal_I2C: class {
        private lines: string[];
        private col = 0;
        private row = 0;
        private light = true;
        constructor(_addr?: unknown, private cols = 16, rows = 2) {
          this.lines = Array.from({ length: Number(rows) || 2 }, () => ' '.repeat(Number(cols) || 16));
        }
        private push() {
          s.host.lcd?.([...this.lines], this.light);
          s.host.onChange();
        }
        init() { this.push(); }
        begin() { this.push(); }
        backlight() { this.light = true; this.push(); }
        noBacklight() { this.light = false; this.push(); }
        clear() {
          this.lines = this.lines.map(() => ' '.repeat(this.cols));
          this.col = this.row = 0;
          this.push();
        }
        home() { this.col = this.row = 0; }
        setCursor(c: unknown, r: unknown) {
          this.col = Math.max(0, Number(c) || 0);
          this.row = Math.max(0, Math.min(this.lines.length - 1, Number(r) || 0));
        }
        print(v: unknown, base?: unknown) {
          s.check();
          const text = fmt(v, base);
          const line = this.lines[this.row]!;
          this.lines[this.row] = (line.slice(0, this.col) + text + line.slice(this.col + text.length)).slice(0, this.cols).padEnd(this.cols);
          this.col += text.length;
          this.push();
        }
        write(ch: unknown) { this.print(typeof ch === 'number' ? String.fromCharCode(ch) : ch); }
      },
      Adafruit_NeoPixel: class {
        private buf: number[];
        private bright = 255;
        private pin: string;
        constructor(private n: number, pin: unknown) {
          this.n = Math.max(1, Number(n) || 8);
          this.buf = new Array(this.n).fill(0);
          this.pin = pinName(pin);
        }
        static Color(r: number, g: number, b: number) { return ((r & 255) << 16) | ((g & 255) << 8) | (b & 255); }
        Color(r: number, g: number, b: number) { return ((r & 255) << 16) | ((g & 255) << 8) | (b & 255); }
        ColorHSV(hue: number, sat = 255, val = 255) {
          const h = ((((Number(hue) || 0) % 65536) + 65536) % 65536) / 65536 * 6;
          const c = (val / 255) * (sat / 255);
          const x = c * (1 - Math.abs((h % 2) - 1));
          const m = val / 255 - c;
          const [r, g, b] = h < 1 ? [c, x, 0] : h < 2 ? [x, c, 0] : h < 3 ? [0, c, x] : h < 4 ? [0, x, c] : h < 5 ? [x, 0, c] : [c, 0, x];
          return this.Color(Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255));
        }
        gamma32(c: number) { return c; }
        begin() {}
        numPixels() { return this.n; }
        setBrightness(b: unknown) { this.bright = Math.max(0, Math.min(255, Number(b) || 0)); }
        setPixelColor(i: unknown, r: unknown, g?: unknown, b?: unknown) {
          const k = Number(i);
          if (!(k >= 0 && k < this.n)) return;
          this.buf[k] = g === undefined ? Number(r) || 0 : this.Color(Number(r), Number(g), Number(b));
        }
        getPixelColor(i: unknown) { return this.buf[Number(i)] ?? 0; }
        fill(c: unknown = 0, first: unknown = 0, count?: unknown) {
          const f = Number(first) || 0;
          const end = count === undefined ? this.n : Math.min(this.n, f + Number(count));
          for (let k = f; k < end; k++) this.buf[k] = Number(c) || 0;
        }
        clear() { this.buf.fill(0); }
        show() {
          s.check();
          const scale = this.bright / 255;
          const hex = (c: number) => '#' + [16, 8, 0].map((sh) => Math.round(((c >> sh) & 255) * scale).toString(16).padStart(2, '0')).join('');
          s.host.pixels?.(this.pin, this.buf.map(hex));
          s.host.onChange();
        }
      },
      NEO_GRB: 0,
      NEO_RGB: 0,
      NEO_KHZ800: 0,
      map: (x: number, a: number, b: number, c: number, d: number) => Math.trunc(((x - a) * (d - c)) / (b - a) + c),
      constrain: (x: number, a: number, b: number) => Math.min(b, Math.max(a, x)),
      min: Math.min,
      max: Math.max,
      abs: Math.abs,
      pow: Math.pow,
      sqrt: Math.sqrt,
      sin: Math.sin,
      cos: Math.cos,
      random: (a: number, b?: number) => (b === undefined ? Math.floor(Math.random() * a) : Math.floor(a + Math.random() * (b - a))),
      randomSeed: () => {},
      Serial: {
        begin: () => {},
        print: (v: unknown, base?: unknown) => s.host.serial(fmt(v, base)),
        println: (v: unknown = '', base?: unknown) => s.host.serial(fmt(v, base) + '\n'),
        available: () => 0,
        read: () => -1,
      },
      __y: async () => {
        s.check();
        if (++s.yields % 500 === 0) await s.sleep(0);
      },
    };
  }
}
