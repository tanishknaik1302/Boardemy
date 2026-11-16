/** A design is plain JSON: parts on a 0.1-inch grid, wires between their pins, and an Arduino sketch. */
export type PartType =
  | 'arduino' | 'led' | 'resistor' | 'button' | 'pot' | 'buzzer'
  // inputs
  | 'slide' | 'ldr' | 'tmp36' | 'hcsr04' | 'pir' | 'tilt'
  // outputs
  | 'rgbled' | 'servo' | 'motor' | 'seg7' | 'lcd' | 'neopixel'
  // passives, power and board
  | 'capacitor' | 'diode' | 'npn' | 'battery' | 'rail' | 'via';
export type Rotation = 0 | 90 | 180 | 270;

export interface Part {
  id: string;
  type: PartType;
  /** Grid units (1 = 0.1 in = 2.54 mm). */
  x: number;
  y: number;
  rot: Rotation;
  props: Record<string, string | number>;
}

export interface PinRef {
  part: string;
  pin: string;
}

export interface Point {
  x: number;
  y: number;
}

export interface Wire {
  id: string;
  a: PinRef;
  b: PinRef;
  /** Bend points between the two pins, in grid units. */
  points: Point[];
  color: string;
  /** Copper layer in the PCB view. */
  layer: 'top' | 'bottom';
}

export interface Design {
  id: string;
  name: string;
  parts: Part[];
  wires: Wire[];
  code: string;
  created: number;
  updated: number;
}

export const GRID_MM = 2.54;
