import type { Design, Part, PartType, Rotation, Wire } from './types';

type P = [id: string, type: PartType, x: number, y: number, rot?: Rotation, props?: Record<string, string | number>];
type W = [a: string, b: string, points?: [number, number][], color?: string];

function make(name: string, parts: P[], wires: W[], code: string): Omit<Design, 'id' | 'created' | 'updated'> {
  const ps: Part[] = parts.map(([id, type, x, y, rot = 0, props = {}]) => ({ id, type, x, y, rot, props }));
  const ws: Wire[] = wires.map(([a, b, points = [], color = '#e2533c'], i) => {
    const [ap, apin] = a.split('.') as [string, string];
    const [bp, bpin] = b.split('.') as [string, string];
    return { id: `w${i + 1}`, a: { part: ap, pin: apin }, b: { part: bp, pin: bpin }, points: points.map(([x, y]) => ({ x, y })), color, layer: 'top' };
  });
  return { name, parts: ps, wires: ws, code };
}

const BLACK = '#3a3f44';
const RED = '#e2533c';
const GREEN = '#34a853';
const BLUE = '#3f7fe0';
const YELLOW = '#e5b522';
const GND_ROUTE: [number, number][] = [[9, -12], [9, 1]];

export const BLANK_CODE = `void setup() {
  // runs once
}

void loop() {
  // runs over and over
}
`;

export interface Example {
  slug: string;
  title: string;
  level: string;
  summary: string;
  learn: string[];
  design: Omit<Design, 'id' | 'created' | 'updated'>;
}

export const EXAMPLES: Example[] = [
  {
    slug: 'blink',
    title: 'Blink an LED',
    level: 'Start here',
    summary: 'Pin 13 → 220 Ω resistor → LED → GND, switched on and off every half second.',
    learn: ['Why an LED needs a series resistor', 'pinMode, digitalWrite and delay'],
    design: make(
      'Blink',
      [
        ['u1', 'arduino', 0, 0],
        ['r1', 'resistor', 11, -3, 0, { ohms: 220 }],
        ['d1', 'led', 16, -3, 0, { color: 'red' }],
      ],
      [
        ['u1.D13', 'r1.1', [], RED],
        ['r1.2', 'd1.A', [], RED],
        ['d1.K', 'u1.GND1', [[18, -3], [18, -8], [10, -8]], BLACK],
      ],
      `// Blink: the LED on pin 13 turns on for half a second, then off.
const int LED_PIN = 13;

void setup() {
  pinMode(LED_PIN, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  digitalWrite(LED_PIN, HIGH);
  Serial.println("on");
  delay(500);
  digitalWrite(LED_PIN, LOW);
  Serial.println("off");
  delay(500);
}
`,
    ),
  },
  {
    slug: 'button',
    title: 'Button and LED',
    level: 'Inputs',
    summary: 'A push button on pin 2 using the internal pull-up resistor lights the LED while pressed.',
    learn: ['Pull-up resistors and why inputs float', 'digitalRead and if/else'],
    design: make(
      'Button and LED',
      [
        ['u1', 'arduino', 0, 0],
        ['r1', 'resistor', 11, -3, 0, { ohms: 220 }],
        ['d1', 'led', 16, -3, 0, { color: 'green' }],
        ['sw1', 'button', 24, -4],
      ],
      [
        ['u1.D13', 'r1.1', [], GREEN],
        ['r1.2', 'd1.A', [], GREEN],
        ['d1.K', 'u1.GND1', [[18, -3], [18, -8], [10, -8]], BLACK],
        ['u1.D2', 'sw1.1', [], YELLOW],
        ['sw1.2', 'd1.K', [[27, -9], [19, -9], [19, -3]], BLACK],
      ],
      `// Hold the button (click and hold it while simulating) to light the LED.
const int BUTTON = 2;
const int LED = 13;

void setup() {
  pinMode(BUTTON, INPUT_PULLUP); // reads HIGH until the button pulls it to GND
  pinMode(LED, OUTPUT);
}

void loop() {
  if (digitalRead(BUTTON) == LOW) {
    digitalWrite(LED, HIGH);
  } else {
    digitalWrite(LED, LOW);
  }
}
`,
    ),
  },
  {
    slug: 'traffic',
    title: 'Traffic light',
    level: 'Sequencing',
    summary: 'Three LEDs, three resistors and a timed sequence: green, yellow, red.',
    learn: ['One resistor per LED', 'Writing your own function'],
    design: make(
      'Traffic light',
      [
        ['u1', 'arduino', 0, 0],
        ['r1', 'resistor', 11, -1, 270, { ohms: 220 }],
        ['r2', 'resistor', 14, -1, 270, { ohms: 220 }],
        ['r3', 'resistor', 18, -1, 270, { ohms: 220 }],
        ['d1', 'led', 11, -7, 0, { color: 'red' }],
        ['d2', 'led', 14, -7, 0, { color: 'yellow' }],
        ['d3', 'led', 18, -7, 0, { color: 'green' }],
      ],
      [
        ['u1.D13', 'r1.1', [], RED],
        ['u1.D10', 'r2.1', [], YELLOW],
        ['u1.D7', 'r3.1', [], GREEN],
        ['r1.2', 'd1.A', [], RED],
        ['r2.2', 'd2.A', [], YELLOW],
        ['r3.2', 'd3.A', [], GREEN],
        ['d1.K', 'u1.GND1', [[13, -7], [13, -12], ...GND_ROUTE], BLACK],
        ['d2.K', 'u1.GND1', [[16, -7], [16, -12], ...GND_ROUTE], BLACK],
        ['d3.K', 'u1.GND1', [[20, -7], [20, -12], ...GND_ROUTE], BLACK],
      ],
      `// A traffic light: green, yellow, red, repeat.
#define RED_LED 13
#define YELLOW_LED 10
#define GREEN_LED 7

void show(int pin, int ms) {
  digitalWrite(RED_LED, LOW);
  digitalWrite(YELLOW_LED, LOW);
  digitalWrite(GREEN_LED, LOW);
  digitalWrite(pin, HIGH);
  delay(ms);
}

void setup() {
  pinMode(RED_LED, OUTPUT);
  pinMode(YELLOW_LED, OUTPUT);
  pinMode(GREEN_LED, OUTPUT);
}

void loop() {
  show(GREEN_LED, 2000);
  show(YELLOW_LED, 700);
  show(RED_LED, 2000);
}
`,
    ),
  },
  {
    slug: 'dimmer',
    title: 'Potentiometer dimmer',
    level: 'Analog',
    summary: 'A potentiometer on A1 sets the brightness of an LED on PWM pin 9.',
    learn: ['Voltage dividers and analogRead (0–1023)', 'PWM with analogWrite (0–255) and map()'],
    design: make(
      'Potentiometer dimmer',
      [
        ['u1', 'arduino', 0, 0],
        ['r1', 'resistor', 15, -1, 270, { ohms: 220 }],
        ['d1', 'led', 15, -7, 0, { color: 'blue' }],
        ['rv1', 'pot', 19, 23, 180, { ohms: 10000, position: 0.5 }],
      ],
      [
        ['u1.D9', 'r1.1', [], BLUE],
        ['r1.2', 'd1.A', [], BLUE],
        ['d1.K', 'u1.GND1', [[17, -7], [17, -12], ...GND_ROUTE], BLACK],
        ['rv1.W', 'u1.A1', [], YELLOW],
        ['rv1.2', 'u1.GND3', [[16, 23], [16, 22], [13, 22]], BLACK],
        ['rv1.1', 'u1.5V', [[21, 23], [21, 28], [10, 28], [10, 21], [11, 21]], RED],
      ],
      `// Turn the knob (select it, then use the slider or scroll over it) to dim the LED.
const int KNOB = A1;
const int LED = 9; // a PWM pin (marked ~ on a real board)

void setup() {
  pinMode(LED, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  int reading = analogRead(KNOB);            // 0..1023
  int brightness = map(reading, 0, 1023, 0, 255);
  analogWrite(LED, brightness);
  Serial.print("knob ");
  Serial.println(reading);
  delay(200);
}
`,
    ),
  },
  {
    slug: 'melody',
    title: 'Buzzer melody',
    level: 'Sound',
    summary: 'A piezo buzzer on pin 8 plays a short scale with tone(). Turn sound on in the toolbar to hear it.',
    learn: ['tone() and frequency', 'Arrays and for loops'],
    design: make(
      'Buzzer melody',
      [
        ['u1', 'arduino', 0, 0],
        ['bz1', 'buzzer', 16, -4],
      ],
      [
        ['u1.D8', 'bz1.+', [], RED],
        ['bz1.-', 'u1.GND1', [[20, -4], [20, -10], [9, -10], [9, 1]], BLACK],
      ],
      `// Plays C major up and down.
const int BUZZER = 8;
int notes[] = {262, 294, 330, 349, 392, 440, 494, 523};

void setup() {
  pinMode(BUZZER, OUTPUT);
}

void loop() {
  for (int i = 0; i < 8; i++) {
    tone(BUZZER, notes[i]);
    delay(250);
  }
  for (int i = 7; i >= 0; i--) {
    tone(BUZZER, notes[i]);
    delay(250);
  }
  noTone(BUZZER);
  delay(1000);
}
`,
    ),
  },
  {
    slug: 'counter',
    title: '7-segment counter',
    level: 'Displays',
    summary: 'Count from 0 to 9 on a 7-segment display: seven segments, seven resistors, seven pins.',
    learn: ['How a digit is made from segments a–g', 'Storing patterns as bits in a byte'],
    design: make(
      '7-segment counter',
      [
        ['u1', 'arduino', 0, 0],
        ['ds1', 'seg7', 16, -10, 0, { color: 'red' }],
        ...(['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((s, i) => [`r${i + 1}`, 'resistor', 1, -3 - i * 2, 0, { ohms: 220 }]) as P[]),
      ],
      [
        ...(['a', 'b', 'c', 'd', 'e', 'f', 'g'].flatMap((s, i) => [
          [`u1.D${i + 2}`, `r${i + 1}.1`, [], YELLOW],
          [`r${i + 1}.2`, `ds1.${s}`, [], YELLOW],
        ]) as W[]),
        ['ds1.COM', 'u1.GND1', [[18, -6], [10, -6]], BLACK],
      ],
      `// Count 0 to 9 on a common-cathode 7-segment display.
// Segments a..g are on pins 2..8. Each bit of a pattern switches one segment.
const int FIRST_PIN = 2;
byte digits[] = {0x3F, 0x06, 0x5B, 0x4F, 0x66, 0x6D, 0x7D, 0x07, 0x7F, 0x6F};

void show(int n) {
  for (int s = 0; s < 7; s++) {
    digitalWrite(FIRST_PIN + s, (digits[n] >> s) & 1);
  }
}

void setup() {
  for (int s = 0; s < 7; s++) pinMode(FIRST_PIN + s, OUTPUT);
}

void loop() {
  for (int n = 0; n <= 9; n++) {
    show(n);
    delay(600);
  }
}
`,
    ),
  },
  {
    slug: 'lcd-thermo',
    title: 'LCD thermometer',
    level: 'Displays',
    summary: 'A TMP36 and a 16×2 LCD: a thermometer that works without a computer.',
    learn: ['I2C: two wires (SDA, SCL) talk to a whole display', 'setCursor and print on an LCD'],
    design: make(
      'LCD thermometer',
      [
        ['u1', 'arduino', 0, 0],
        ['t1', 'tmp36', 17, 24],
        ['lcd1', 'lcd', 4, -4],
      ],
      [
        ['t1.VS', 'u1.5V', [], RED],
        ['t1.OUT', 'u1.A0', [], YELLOW],
        ['t1.GND', 'u1.GND2', [[19, 26], [12, 26]], BLACK],
        ['lcd1.GND', 'u1.GND1', [], BLACK],
        ['lcd1.VCC', 'u1.5V', [[5, -2], [-3, -2], [-3, 23], [11, 23]], RED],
        ['lcd1.SDA', 'u1.A4', [[6, -1], [-2, -1], [-2, 22], [21, 22]], BLUE],
        ['lcd1.SCL', 'u1.A5', [[7, 0], [-1, 0], [-1, 21], [22, 21]], GREEN],
      ],
      `// Show the temperature on a 16x2 LCD with an I2C backpack.
#include <Wire.h>
#include <LiquidCrystal_I2C.h>
LiquidCrystal_I2C lcd(0x27, 16, 2);

void setup() {
  lcd.init();
  lcd.backlight();
  lcd.setCursor(0, 0);
  lcd.print("Thermometer");
}

void loop() {
  float volts = analogRead(A0) * 5.0 / 1023.0;
  float tempC = (volts - 0.5) * 100;
  lcd.setCursor(0, 1);
  lcd.print("Temp: ");
  lcd.print(tempC, 1);
  lcd.print(" C   ");
  delay(500);
}
`,
    ),
  },
  {
    slug: 'rainbow',
    title: 'NeoPixel rainbow',
    level: 'Displays',
    summary: 'Eight colour LEDs on one data pin, scrolling through the rainbow.',
    learn: ['Addressable LEDs: one wire, any colour for each pixel', 'Hue: going round the colour wheel'],
    design: make(
      'NeoPixel rainbow',
      [
        ['u1', 'arduino', 0, 0],
        ['px1', 'neopixel', 6, -5],
      ],
      [
        ['px1.5V', 'u1.5V', [[6, -2], [-2, -2], [-2, 22], [11, 22]], RED],
        ['px1.DIN', 'u1.D6', [], GREEN],
        ['px1.GND', 'u1.GND1', [], BLACK],
      ],
      `// A rainbow that scrolls along a strip of 8 NeoPixels on pin 6.
#include <Adafruit_NeoPixel.h>
Adafruit_NeoPixel strip(8, 6, NEO_GRB + NEO_KHZ800);
long hue = 0;

void setup() {
  strip.begin();
  strip.setBrightness(80);
}

void loop() {
  for (int i = 0; i < 8; i++) {
    strip.setPixelColor(i, strip.ColorHSV(hue + i * 8192));
  }
  strip.show();
  hue += 1024;
  delay(30);
}
`,
    ),
  },
  {
    slug: 'alarm',
    title: 'Motion alarm',
    level: 'Sensors',
    summary: 'A PIR motion sensor and a tilt switch set off a buzzer. A slide switch arms it. Power runs along breadboard rails.',
    learn: ['Breadboard rails share 5V and GND with many parts', 'Combining inputs with && and ||'],
    design: make(
      'Motion alarm',
      [
        ['u1', 'arduino', 0, 0],
        ['j1', 'rail', 30, 2],
        ['pir1', 'pir', 30, -6],
        ['sw1', 'tilt', 36, -2],
        ['sw2', 'slide', 39, -2],
        ['r1', 'resistor', 11, -4, 0, { ohms: 220 }],
        ['d1', 'led', 16, -4, 0, { color: 'red' }],
        ['bz1', 'buzzer', 20, -6],
      ],
      [
        ['u1.5V', 'j1.P10', [[11, 24], [39, 24], [39, 2]], RED],
        ['u1.GND3', 'j1.N10', [[13, 25], [40, 25], [40, 3], [39, 3]], BLACK],
        ['pir1.VCC', 'j1.P1', [], RED],
        ['pir1.GND', 'j1.N3', [[32, 3]], BLACK],
        ['pir1.OUT', 'u1.D2', [[31, -1], [23, -1]], YELLOW],
        ['sw1.1', 'u1.D3', [[36, -1], [22, -1]], GREEN],
        ['sw1.2', 'j1.N8', [[37, 3]], BLACK],
        ['sw2.C', 'u1.D4', [[40, 0], [21, 0]], BLUE],
        ['sw2.1', 'j1.N9', [[39, 3]], BLACK],
        ['u1.D13', 'r1.1', [], RED],
        ['r1.2', 'd1.A', [], RED],
        ['d1.K', 'u1.GND1', [[17, -8], [10, -8]], BLACK],
        ['bz1.+', 'u1.D8', [], GREEN],
        ['bz1.-', 'u1.GND1', [[22, -9], [10, -9]], BLACK],
      ],
      `// Motion alarm: beeps when the PIR sees movement or the tilt switch is knocked over.
// The slide switch arms it (left = armed).
const int PIR = 2;
const int TILT = 3;
const int ARM = 4;
const int LED = 13;
const int BUZZER = 8;

void setup() {
  pinMode(PIR, INPUT);
  pinMode(TILT, INPUT_PULLUP);  // upright = closed = LOW, tipped = HIGH
  pinMode(ARM, INPUT_PULLUP);   // armed = LOW
  pinMode(LED, OUTPUT);
}

void loop() {
  bool armed = digitalRead(ARM) == LOW;
  bool alarm = digitalRead(PIR) == HIGH || digitalRead(TILT) == HIGH;
  if (armed && alarm) {
    digitalWrite(LED, HIGH);
    tone(BUZZER, 1500);
  } else {
    digitalWrite(LED, LOW);
    noTone(BUZZER);
  }
  delay(50);
}
`,
    ),
  },
  {
    slug: 'torch',
    title: 'Battery torch',
    level: 'Power',
    summary: 'No Arduino at all: a battery pack, a slide switch, a resistor and an LED. Flip the switch.',
    learn: ['A circuit is a loop from + back to −', 'Ohm’s law: (6 V − 2 V) ÷ 330 Ω ≈ 12 mA'],
    design: make(
      'Battery torch',
      [
        ['bt1', 'battery', 0, 0, 0, { volts: 6 }],
        ['sw1', 'slide', 10, -4],
        ['r1', 'resistor', 14, -1, 0, { ohms: 330 }],
        ['d1', 'led', 19, -1, 0, { color: 'white' }],
        ['c1', 'capacitor', 22, 2, 0, { uf: 100 }],
      ],
      [
        ['bt1.+', 'sw1.C', [[0, -14], [11, -14]], RED],
        ['sw1.2', 'r1.1', [[12, -1]], RED],
        ['r1.2', 'd1.A', [], RED],
        ['d1.K', 'bt1.-', [[20, 3], [1, 3]], BLACK],
        ['c1.+', 'bt1.+', [[22, -15], [0, -15]], RED],
        ['c1.-', 'bt1.-', [[23, 4], [1, 4]], BLACK],
      ],
      `// This circuit has no Arduino: it works on the battery alone.
// Start the simulation and click the slide switch to turn the torch on.
void setup() {}
void loop() {}
`,
    ),
  },
];

export function blankDesign(): Omit<Design, 'id' | 'created' | 'updated'> {
  return make('Untitled design', [['u1', 'arduino', 0, 0]], [], BLANK_CODE);
}
