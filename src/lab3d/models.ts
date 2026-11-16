/**
 * 3D models of each part, built from primitives in the part's local frame:
 * x = design x, z = design y (grid units, 1 = 2.54 mm), y = up. Pin 1 at the origin.
 * Each model returns `anchors` (where wires plug in) and `update` for simulation state.
 */
import * as THREE from 'three';
import { LED_COLORS, PARTS, resistorBands } from '../lab/parts';
import type { Part } from '../lab/types';

export interface Live {
  brightness?: number;
  burnt?: boolean;
  pressed?: boolean;
  sounding?: boolean;
  l13?: number;
  powered?: boolean;
  pot?: number;
  /** Sensor setting: LDR light 0..1, TMP36 °C, HC-SR04 cm. */
  input?: number;
  rgb?: [number, number, number];
  segs?: string;
  servo?: number | null;
  motor?: number;
  lcd?: string[] | null;
  pixels?: string[] | null;
}

export interface Model {
  group: THREE.Group;
  anchors: Record<string, THREE.Vector3>;
  update: (live: Live | undefined, t: number) => void;
}

const mats = new Map<string, THREE.Material>();
function mat(color: number, opts: { rough?: number; metal?: number } = {}): THREE.MeshStandardMaterial {
  const key = `${color}|${opts.rough ?? 0.6}|${opts.metal ?? 0}`;
  let m = mats.get(key) as THREE.MeshStandardMaterial | undefined;
  if (!m) {
    // CADEMY's body material: matte, with polygon offset so edge lines stay crisp on top
    m = new THREE.MeshStandardMaterial({ color, roughness: opts.rough ?? 0.6, metalness: opts.metal ?? 0.05, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    mats.set(key, m);
  }
  return m;
}
const METAL = () => mat(0xc3c9cf, { rough: 0.45, metal: 0.3 });
const BLACK = () => mat(0x1b1c1e, { rough: 0.7 });

function box(w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}
function cyl(r: number, h: number, m: THREE.Material, x: number, y: number, z: number, seg = 24) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), m);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  return mesh;
}
/** A wire lead: straight segments through points, as thin tubes. */
function lead(points: [number, number, number][], r = 0.06) {
  const g = new THREE.Group();
  for (let i = 0; i + 1 < points.length; i++) {
    const a = new THREE.Vector3(...points[i]!);
    const b = new THREE.Vector3(...points[i + 1]!);
    const len = a.distanceTo(b);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 8), METAL());
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    g.add(m);
  }
  return g;
}

function labelTexture(draw: (ctx: CanvasRenderingContext2D) => void, w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  draw(ctx);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

const PX = 40; // canvas pixels per grid unit for silkscreen textures
let arduinoSilk: THREE.Texture | null = null;

export function buildModel(part: Part): Model {
  switch (part.type) {
    case 'arduino':
      return arduino();
    case 'led':
      return led(part);
    case 'resistor':
      return resistor(part);
    case 'button':
      return button();
    case 'pot':
      return pot(part);
    case 'buzzer':
      return buzzer();
    case 'slide':
      return slide(part);
    case 'ldr':
      return ldr(part);
    case 'tmp36':
      return to92(part, 'TMP36');
    case 'npn':
      return to92(part, '2N2222');
    case 'hcsr04':
      return hcsr04(part);
    case 'pir':
      return pir(part);
    case 'tilt':
      return tilt(part);
    case 'rgbled':
      return rgbled(part);
    case 'servo':
      return servo(part);
    case 'motor':
      return motor(part);
    case 'seg7':
      return seg7(part);
    case 'lcd':
      return lcd(part);
    case 'neopixel':
      return neopixel(part);
    case 'capacitor':
      return capacitor(part);
    case 'diode':
      return diode(part);
    case 'battery':
      return battery(part);
    case 'rail':
      return rail(part);
    case 'via':
      return via(part);
  }
}

/* ───────────────────────── new parts ───────────────────────── */

const legs = (g: THREE.Group, part: Part, h = 0.6) => {
  for (const p of PARTS[part.type].pins) g.add(lead([[p.x, 0, p.y], [p.x, h, p.y]]));
};
const noUpdate = () => {};
function flatLabel(text: string, w: number, h: number, color = '#e8ecef', px = 40, font = '600') {
  const tex = labelTexture(
    (ctx) => {
      ctx.fillStyle = color;
      ctx.font = `${font} ${Math.round(h * px * 0.62)}px "IBM Plex Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, (w * px) / 2, (h * px) / 2);
    },
    Math.ceil(w * px),
    Math.ceil(h * px),
  );
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  return m;
}

function slide(part: Part): Model {
  const g = new THREE.Group();
  legs(g, part);
  g.add(box(3.4, 1.2, 1.6, mat(0x2b2f33), 1, 1.2, -0.8));
  g.add(box(3.5, 0.08, 1.7, METAL(), 1, 1.84, -0.8));
  const lever = box(0.8, 0.9, 0.7, mat(0x1b1c1e), 0.6, 2.3, -0.8);
  g.add(lever);
  const set = (on: number) => (lever.position.x = on ? 1.45 : 0.55);
  set(Number(part.props.on ?? 0));
  return { group: g, anchors: groundAnchors(part), update: (live) => set(live?.input ?? Number(part.props.on ?? 0)) };
}

function ldr(part: Part): Model {
  const g = new THREE.Group();
  legs(g, part, 1.6);
  const face = new THREE.MeshStandardMaterial({ color: 0xd9822b, roughness: 0.4, emissive: 0xffc46b, emissiveIntensity: 0 });
  const disc = cyl(1.2, 0.35, face, 1, 1.8, 0, 28);
  disc.rotation.x = Math.PI / 2;
  g.add(disc);
  const zig = labelTexture(
    (ctx) => {
      ctx.strokeStyle = '#5a2c0a';
      ctx.lineWidth = 6;
      ctx.beginPath();
      for (let i = 0; i <= 8; i++) ctx[i ? 'lineTo' : 'moveTo'](20 + i * 11, i % 2 ? 30 : 90);
      ctx.stroke();
    },
    128,
    120,
  );
  const zm = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.5), new THREE.MeshBasicMaterial({ map: zig, transparent: true }));
  zm.position.set(1, 1.8, 0.19);
  g.add(zm);
  return { group: g, anchors: groundAnchors(part), update: (live) => (face.emissiveIntensity = (live?.input ?? 0) * 0.8 * (live ? 1 : 0)) };
}

function to92(part: Part, text: string): Model {
  const g = new THREE.Group();
  legs(g, part, 1.4);
  const body = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.25, 2.2, 28, 1, false, -Math.PI / 2, Math.PI), mat(0x1b1c1e));
  body.position.set(1, 2.5, -0.2);
  body.rotation.y = Math.PI;
  g.add(body);
  const label = flatLabel(text, 2.4, 0.6, '#c9ced3');
  label.rotation.set(0, 0, 0);
  label.position.set(1, 2.6, -0.19);
  g.add(label);
  const glow = new THREE.MeshBasicMaterial({ color: 0xff6a3d, transparent: true, opacity: 0 });
  const heat = cyl(1.35, 2.3, glow, 1, 2.5, -0.2);
  g.add(heat);
  return {
    group: g,
    anchors: groundAnchors(part),
    update: (live) => (glow.opacity = part.type === 'tmp36' && live?.input !== undefined ? Math.max(0, Math.min(0.45, (live.input - 22) / 40)) : 0),
  };
}

function hcsr04(part: Part): Model {
  const g = new THREE.Group();
  legs(g, part, 0.9);
  g.add(box(15.6, 0.6, 7.6, mat(0x1f4f9a, { rough: 0.5 }), 1.5, 1.2, -4.6));
  for (const x of [-2.4, 5.4]) {
    g.add(cyl(2.6, 1.6, METAL(), x, 2.3, -4.6, 32));
    g.add(cyl(2.0, 0.05, mat(0x2a2d30), x, 3.12, -4.6, 32));
  }
  g.add(box(4, 0.8, 1.2, BLACK(), 1.5, 1.6, -0.6)); // header
  const tag = flatLabel('HC-SR04', 5, 1, '#e8ecef');
  tag.position.set(1.5, 1.52, -7.6);
  g.add(tag);
  const obj = box(10, 4, 1, mat(0xb9c0c6), 1.5, 2, -10);
  g.add(obj);
  const set = (cm: number) => (obj.position.z = -9.4 - Math.max(2, Math.min(200, cm)) / 6);
  set(Number(part.props.cm ?? 60));
  return { group: g, anchors: groundAnchors(part), update: (live) => set(live?.input ?? Number(part.props.cm ?? 60)) };
}

function pir(part: Part): Model {
  const g = new THREE.Group();
  legs(g, part, 0.9);
  g.add(box(9.6, 0.6, 9.6, mat(0x2f8a4a, { rough: 0.5 }), 1, 1.2, -4.9));
  const lens = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.75, emissive: 0xffd28a, emissiveIntensity: 0 });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(3.7, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), lens);
  dome.position.set(1, 1.5, -4.9);
  g.add(dome);
  return { group: g, anchors: groundAnchors(part), update: (live) => (lens.emissiveIntensity = live?.pressed ? 0.9 : 0) };
}

function tilt(part: Part): Model {
  const g = new THREE.Group();
  legs(g, part, 0.5);
  const can = new THREE.Group();
  const c = cyl(0.6, 2.2, METAL(), 0, 1.1, 0, 20);
  can.add(c);
  can.position.set(0.5, 0.5, -0.8);
  g.add(can);
  return { group: g, anchors: groundAnchors(part), update: (live) => (can.rotation.z = live?.pressed ? Math.PI / 2.2 : 0) };
}

function rgbled(part: Part): Model {
  const g = new THREE.Group();
  for (const p of PARTS.rgbled.pins) g.add(lead([[p.x, 0, 0], [p.x, p.id === 'K' ? 2.8 : 2.4, 0], [1.5, 2.7, 0]]));
  const lens = new THREE.MeshPhysicalMaterial({ color: 0xf4f4f4, roughness: 0.35, transmission: 0.2, thickness: 1, emissive: 0x000000, emissiveIntensity: 1, transparent: true, opacity: 0.94 });
  g.add(cyl(1.12, 0.28, lens, 1.5, 2.84, 0), cyl(0.98, 1.7, lens, 1.5, 3.83, 0));
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.98, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), lens);
  dome.position.set(1.5, 4.68, 0);
  g.add(dome);
  const light = new THREE.PointLight(0xffffff, 0, 14, 1.6);
  light.position.set(1.5, 4.3, 0);
  g.add(light);
  return {
    group: g,
    anchors: groundAnchors(part),
    update: (live) => {
      const [r, gg, b] = live?.rgb ?? [0, 0, 0];
      lens.emissive.setRGB(r, gg, b);
      light.color.setRGB(Math.max(r, 0.01), Math.max(gg, 0.01), Math.max(b, 0.01));
      light.intensity = Math.max(r, gg, b) * 18;
    },
  };
}

function servo(part: Part): Model {
  const g = new THREE.Group();
  const cable = [0x6b4423, 0xd83a32, 0xef8a1c];
  PARTS.servo.pins.forEach((p, i) => {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 4.2, 8), mat(cable[i]!));
    w.rotation.x = Math.PI / 2;
    w.position.set(p.x, 0.5, -2.1);
    g.add(w);
  });
  g.add(box(3.2, 0.8, 1.2, BLACK(), 1, 0.6, -0.4));
  g.add(box(9.2, 4.6, 4.8, mat(0x2f6fd8, { rough: 0.5 }), 1, 2.8, -9));
  g.add(box(12.4, 0.3, 4.8, mat(0x2f6fd8, { rough: 0.5 }), 1, 3.9, -9)); // mounting tabs
  g.add(cyl(1.1, 0.9, mat(0xf2f2f2), -1.2, 5.55, -9));
  const horn = new THREE.Group();
  horn.position.set(-1.2, 6.05, -9);
  horn.add(box(6, 0.35, 1.1, mat(0xf2f2f2), 2.2, 0, 0));
  g.add(horn);
  const set = (a: number) => (horn.rotation.y = ((a - 90) * Math.PI) / 180);
  set(90);
  return { group: g, anchors: groundAnchors(part), update: (live) => set(live?.servo ?? 90) };
}

function motor(part: Part): Model {
  const g = new THREE.Group();
  legs(g, part, 0.5);
  const can = cyl(1.9, 5.4, METAL(), 1, 2.4, -4.6, 32);
  can.rotation.x = Math.PI / 2;
  g.add(can);
  g.add(box(3, 0.4, 0.8, mat(0xd83a32), 0, 0.7, -1.5), box(3, 0.4, 0.8, mat(0x3a3f44), 2, 0.7, -1.5));
  const spin = new THREE.Group();
  spin.position.set(1, 2.4, -7.9);
  const shaft = cyl(0.2, 1.4, METAL(), 0, 0, -0.5);
  shaft.rotation.x = Math.PI / 2;
  spin.add(shaft);
  spin.add(box(4.6, 0.8, 0.25, mat(0xef8a1c), 0, 0, -1.1));
  g.add(spin);
  let angle = 0;
  let last = 0;
  return {
    group: g,
    anchors: groundAnchors(part),
    update: (live, t) => {
      const dt = Math.min(0.1, t - last);
      last = t;
      angle += (live?.motor ?? 0) * dt * 30;
      spin.rotation.z = angle;
    },
  };
}

const SEG_SHAPE: Record<string, [number, number, number, number]> = {
  // x, z, w, d (segment bar positions on a 3 × 5 face)
  a: [0, -2.2, 2, 0.45],
  b: [1.05, -1.1, 0.45, 1.9],
  c: [1.05, 1.1, 0.45, 1.9],
  d: [0, 2.2, 2, 0.45],
  e: [-1.05, 1.1, 0.45, 1.9],
  f: [-1.05, -1.1, 0.45, 1.9],
  g: [0, 0, 2, 0.45],
};
function seg7(part: Part): Model {
  const g = new THREE.Group();
  legs(g, part, 0.5);
  g.add(box(5.2, 2, 6.8, mat(0x1b1c1e), 2, 1.3, -3));
  const c = LED_COLORS[String(part.props.color)] ?? LED_COLORS.red!;
  const segs = new Map<string, THREE.MeshStandardMaterial>();
  for (const [k, [x, z, w, d]] of Object.entries(SEG_SHAPE)) {
    const m = new THREE.MeshStandardMaterial({ color: 0x3a2a2a, emissive: new THREE.Color(c.glow), emissiveIntensity: 0 });
    segs.set(k, m);
    const bar = box(w, 0.1, d, m, 1.8 + x - 0.3 * (z / 2.2), 2.33, -3 + z);
    bar.userData.noEdges = true;
    g.add(bar);
  }
  const dot = new THREE.MeshStandardMaterial({ color: 0x3a2a2a, emissive: new THREE.Color(c.glow), emissiveIntensity: 0 });
  segs.set('.', dot);
  g.add(cyl(0.3, 0.1, dot, 3.6, 2.33, -0.6));
  return {
    group: g,
    anchors: groundAnchors(part),
    update: (live) => {
      for (const [k, m] of segs) {
        const on = live?.segs?.includes(k) ?? false;
        m.emissiveIntensity = on ? 2.4 : 0;
        m.color.set(on ? c.fill : 0x3a2a2a);
      }
    },
  };
}

function lcd(part: Part): Model {
  const g = new THREE.Group();
  legs(g, part, 0.9);
  g.add(box(32, 0.6, 14.6, mat(0x2f8a4a, { rough: 0.5 }), 13.5, 1.2, -7.6));
  g.add(box(28.6, 1.6, 10.6, mat(0x1b1c1e), 13.5, 2.3, -7.6));
  g.add(box(4.6, 0.8, 1.2, BLACK(), 1.5, 1.6, -0.6)); // I2C header
  const c = document.createElement('canvas');
  c.width = 640;
  c.height = 200;
  const ctx = c.getContext('2d')!;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(25, 7.8), new THREE.MeshBasicMaterial({ map: tex }));
  screen.rotation.x = -Math.PI / 2;
  screen.position.set(13.5, 3.12, -7.6);
  g.add(screen);
  let key = '?';
  const draw = (lines: string[] | null) => {
    const k = lines ? lines.join('\n') : '';
    if (k === key) return;
    key = k;
    ctx.fillStyle = lines ? '#7fd2ff' : '#3c5a66';
    ctx.fillRect(0, 0, 640, 200);
    // character cells
    ctx.fillStyle = lines ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.08)';
    for (let r = 0; r < 2; r++) for (let col = 0; col < 16; col++) ctx.fillRect(14 + col * 38.5, 22 + r * 86, 34, 70);
    if (lines) {
      ctx.fillStyle = '#0d2a52';
      ctx.font = '600 62px "IBM Plex Mono", monospace';
      ctx.textBaseline = 'top';
      lines.slice(0, 2).forEach((line, r) => [...line.slice(0, 16)].forEach((ch, col) => ctx.fillText(ch, 16 + col * 38.5, 26 + r * 86)));
    }
    tex.needsUpdate = true;
  };
  draw(null);
  return { group: g, anchors: groundAnchors(part), update: (live) => draw(live?.lcd ?? null) };
}

function neopixel(part: Part): Model {
  const g = new THREE.Group();
  legs(g, part, 0.4);
  g.add(box(21.6, 0.4, 3.2, mat(0x1b1c1e), 10, 0.6, -1.7));
  const mats: THREE.MeshStandardMaterial[] = [];
  for (let i = 0; i < 8; i++) {
    g.add(box(2, 0.6, 2, mat(0xf4f4f4, { rough: 0.3 }), 1.8 + i * 2.5, 1.1, -1.7));
    const m = new THREE.MeshStandardMaterial({ color: 0x2a2a2a, emissive: 0x000000, emissiveIntensity: 3 });
    mats.push(m);
    const chip = box(1.3, 0.1, 1.3, m, 1.8 + i * 2.5, 1.45, -1.7);
    chip.userData.noEdges = true;
    g.add(chip);
  }
  return {
    group: g,
    anchors: groundAnchors(part),
    update: (live) => mats.forEach((m, i) => m.emissive.set(live?.pixels?.[i] ?? '#000000')),
  };
}

function capacitor(part: Part): Model {
  const g = new THREE.Group();
  legs(g, part, 0.4);
  g.add(cyl(0.95, 2.6, mat(0x1f3a6b, { rough: 0.4 }), 0.5, 1.7, -0.6, 28));
  g.add(box(0.5, 2.62, 0.2, mat(0xd8dde2), 1.2, 1.7, -0.05)); // − stripe
  g.add(cyl(0.9, 0.05, METAL(), 0.5, 3.02, -0.6, 28));
  return { group: g, anchors: groundAnchors(part), update: noUpdate };
}

function diode(part: Part): Model {
  const g = new THREE.Group();
  const y = 0.7;
  g.add(lead([[0, 0, 0], [0, y, 0], [4, y, 0], [4, 0, 0]]));
  const along = (mesh: THREE.Mesh) => ((mesh.rotation.z = Math.PI / 2), mesh);
  g.add(along(cyl(0.45, 2, mat(0x1b1c1e), 2, y, 0)));
  g.add(along(cyl(0.47, 0.3, mat(0xd8dde2), 2.75, y, 0))); // cathode stripe
  return { group: g, anchors: groundAnchors(part), update: noUpdate };
}

function battery(part: Part): Model {
  const g = new THREE.Group();
  g.add(box(10, 1.2, 12, mat(0x1b1c1e), 2.4, 0.9, -6.6));
  for (let i = 0; i < 4; i++) {
    const cell = cyl(1.05, 10.4, mat(i % 2 ? 0x2b2f33 : 0x3f7fe0, { rough: 0.4 }), -0.9 + i * 2.25, 2.4, -6.6);
    cell.rotation.x = Math.PI / 2;
    g.add(cell);
  }
  g.add(lead([[0, 0, 0], [0, 0.9, 0], [0, 0.9, -0.6]], 0.14));
  g.add(lead([[1, 0, 0], [1, 0.9, 0], [1, 0.9, -0.6]], 0.14));
  g.add(box(0.35, 0.35, 1.2, mat(0xd83a32), 0, 0.9, -0.9), box(0.35, 0.35, 1.2, mat(0x2b2f33), 1, 0.9, -0.9));
  const tag = flatLabel(`${Number(part.props.volts) || 6} V`, 4, 1.3, '#f2d21b');
  tag.position.set(2.4, 1.55, -11.6);
  g.add(tag);
  return { group: g, anchors: groundAnchors(part), update: noUpdate };
}

function rail(part: Part): Model {
  const g = new THREE.Group();
  g.add(box(10.6, 0.9, 2.6, mat(0xf2f0ea, { rough: 0.8 }), 4.5, 0.45, 0.5));
  g.add(box(10.4, 0.04, 0.12, mat(0xd83a32), 4.5, 0.92, -0.62), box(10.4, 0.04, 0.12, mat(0x2f6fd8), 4.5, 0.92, 1.62));
  const hole = mat(0x3a3d40);
  for (const p of PARTS.rail.pins) g.add(box(0.42, 0.04, 0.42, hole, p.x, 0.91, p.y));
  const anchors: Record<string, THREE.Vector3> = {};
  for (const p of PARTS.rail.pins) anchors[p.id] = new THREE.Vector3(p.x, 0.9, p.y);
  void part;
  return { group: g, anchors, update: noUpdate };
}

function via(part: Part): Model {
  const g = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.14, 8, 20), mat(0xd9a441, { metal: 0.7, rough: 0.3 }));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.15;
  g.add(ring);
  return { group: g, anchors: groundAnchors(part), update: noUpdate };
}

function groundAnchors(part: Part) {
  const a: Record<string, THREE.Vector3> = {};
  for (const p of PARTS[part.type].pins) a[p.id] = new THREE.Vector3(p.x, 0.08, p.y);
  return a;
}

function arduino(): Model {
  const g = new THREE.Group();
  const T = 0.63;
  const board = box(27, T, 21, mat(0x0f7d86, { rough: 0.55 }), 13.5, T / 2, 10.5);
  g.add(board);
  // silkscreen
  arduinoSilk ??= labelTexture(
    (ctx) => {
      ctx.fillStyle = '#e8f3f4';
      ctx.strokeStyle = '#e8f3f4';
      ctx.font = 'italic 800 120px "IBM Plex Sans", sans-serif';
      ctx.fillText('UNO', 6 * PX, 11.5 * PX);
      ctx.font = '700 46px "IBM Plex Sans", sans-serif';
      ctx.fillText('ARDUINO', 6.2 * PX, 8.3 * PX);
      ctx.font = '500 22px "IBM Plex Sans", sans-serif';
      ctx.fillText('DIGITAL (PWM ~)', 16.5 * PX, 3.2 * PX);
      ctx.fillText('POWER', 10 * PX, 18.3 * PX);
      ctx.fillText('ANALOG IN', 17.3 * PX, 18.3 * PX);
      ctx.font = '600 17px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      for (const p of PARTS.arduino.pins) ctx.fillText(p.label, p.x * PX, (p.y === 1 ? 2.25 : 18.95) * PX);
      ctx.font = '600 18px "IBM Plex Sans", sans-serif';
      ctx.fillText('L', 12.1 * PX, 4.35 * PX);
      ctx.fillText('ON', 23.6 * PX, 6.6 * PX);
      ctx.lineWidth = 3;
      for (const [x, y] of [[1.5, 1], [26, 3], [1.5, 20], [25, 20]]) {
        ctx.beginPath();
        ctx.arc(x! * PX, y! * PX, 0.45 * PX, 0, Math.PI * 2);
        ctx.stroke();
      }
    },
    27 * PX,
    21 * PX,
  );
  const silk = new THREE.Mesh(new THREE.PlaneGeometry(27, 21), new THREE.MeshBasicMaterial({ map: arduinoSilk, transparent: true, depthWrite: false }));
  silk.rotation.x = -Math.PI / 2;
  silk.position.set(13.5, T + 0.01, 10.5);
  g.add(silk);
  const H = 3.3;
  const headers: [number, number, number][] = [
    [10, 16, 1],
    [18, 25, 1],
    [10, 14, 20],
    [17, 22, 20],
  ];
  for (const [x0, x1, z] of headers) {
    g.add(box(x1 - x0 + 1, H, 1, BLACK(), (x0 + x1) / 2, T + H / 2, z));
  }
  const hole = mat(0x050505);
  for (const p of PARTS.arduino.pins) g.add(box(0.42, 0.04, 0.42, hole, p.x, T + H + 0.01, p.y));
  g.add(box(4.6, 4, 3.6, METAL(), 1.2, T + 2, 5.2)); // USB-B
  g.add(box(3.6, 4.2, 3.4, BLACK(), 1.0, T + 2.1, 15.5)); // barrel jack
  g.add(box(12, 0.5, 2.8, mat(0x18191b), 18.5, T + 0.25, 13.9)); // ATmega328P
  g.add(box(2.4, 1.4, 1.2, METAL(), 4.6, T + 0.7, 12.8)); // crystal
  const ledL = new THREE.MeshStandardMaterial({ color: 0x6b5a33, emissive: 0xffb22e, emissiveIntensity: 0 });
  const ledOn = new THREE.MeshStandardMaterial({ color: 0x2d5a3a, emissive: 0x5dff86, emissiveIntensity: 0 });
  g.add(box(0.7, 0.3, 0.4, ledL, 11.4, T + 0.15, 4.2));
  g.add(box(0.7, 0.3, 0.4, ledOn, 23.6, T + 0.15, 5.6));
  const anchors: Record<string, THREE.Vector3> = {};
  for (const p of PARTS.arduino.pins) anchors[p.id] = new THREE.Vector3(p.x, T + H, p.y);
  return {
    group: g,
    anchors,
    update: (live) => {
      ledL.emissiveIntensity = (live?.l13 ?? 0) * 3;
      ledOn.emissiveIntensity = live?.powered ? 2.5 : 0;
    },
  };
}

function led(part: Part): Model {
  const g = new THREE.Group();
  const c = LED_COLORS[String(part.props.color)] ?? LED_COLORS.red!;
  const color = new THREE.Color(c.fill);
  const glow = new THREE.Color(c.glow);
  g.add(lead([[0, 0, 0], [0, 1.8, 0], [0.18, 2.2, 0], [0.18, 2.6, 0]]));
  g.add(lead([[1, 0, 0], [1, 2.6, 0]]));
  const lens = new THREE.MeshPhysicalMaterial({ color, roughness: 0.15, transmission: 0.35, thickness: 1, emissive: glow, emissiveIntensity: 0, transparent: true, opacity: 0.92 });
  const flange = cyl(1.12, 0.28, lens, 0.5, 2.74, 0);
  const body = cyl(0.98, 1.7, lens, 0.5, 3.73, 0);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.98, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), lens);
  dome.position.set(0.5, 4.58, 0);
  g.add(flange, body, dome);
  const light = new THREE.PointLight(glow, 0, 14, 1.6);
  light.position.set(0.5, 4.2, 0);
  g.add(light);
  const smoke = cyl(0.5, 0.05, mat(0x111111), 0.5, 5.6, 0);
  smoke.visible = false;
  g.add(smoke);
  return {
    group: g,
    anchors: groundAnchors(part),
    update: (live) => {
      const b = live?.burnt ? 0 : live?.brightness ?? 0;
      lens.emissiveIntensity = b * 2.2;
      light.intensity = b * 18;
      lens.color.set(live?.burnt ? 0x2b2b2b : color);
      smoke.visible = Boolean(live?.burnt);
    },
  };
}

function resistor(part: Part): Model {
  const g = new THREE.Group();
  const y = 0.7;
  g.add(lead([[0, 0, 0], [0, y, 0], [4, y, 0], [4, 0, 0]]));
  const along = (mesh: THREE.Mesh) => {
    mesh.rotation.z = Math.PI / 2;
    return mesh;
  };
  g.add(along(cyl(0.42, 2.1, mat(0xd8c193), 1.95, y, 0)));
  g.add(along(cyl(0.48, 0.32, mat(0xd8c193), 1.0, y, 0)));
  g.add(along(cyl(0.48, 0.32, mat(0xd8c193), 2.9, y, 0)));
  resistorBands(Number(part.props.ohms) || 0).forEach((hex, i) => g.add(along(cyl(0.445, 0.16, mat(new THREE.Color(hex).getHex()), 1.35 + i * 0.32, y, 0))));
  g.add(along(cyl(0.445, 0.16, mat(0xc9a43a, { metal: 0.3, rough: 0.45 }), 2.62, y, 0)));
  return { group: g, anchors: groundAnchors(part), update: () => {} };
}

function button(): Model {
  const g = new THREE.Group();
  g.add(lead([[0, 0, 0], [0, 0.5, 0]]));
  g.add(lead([[3, 0, 0], [3, 0.5, 0]]));
  g.add(box(3.2, 1.3, 3.2, mat(0x2a2d30), 1.5, 1.15, -1.45));
  g.add(box(3.3, 0.12, 3.3, METAL(), 1.5, 1.86, -1.45));
  const cap = cyl(0.85, 0.8, mat(0x16181a), 1.5, 2.3, -1.45);
  g.add(cap);
  return {
    group: g,
    anchors: groundAnchors({ type: 'button' } as Part),
    update: (live) => {
      cap.position.y = live?.pressed ? 2.02 : 2.3;
      cap.material = live?.pressed ? mat(0x5a5f64) : mat(0x16181a);
    },
  };
}

function pot(part: Part): Model {
  const g = new THREE.Group();
  for (const x of [0, 1, 2]) g.add(lead([[x, 0, 0], [x, 0.6, 0]]));
  g.add(box(3.4, 1.6, 3.4, mat(0x2a5fa8, { rough: 0.5 }), 1, 1.4, -1.65));
  g.add(cyl(0.5, 0.6, METAL(), 1, 2.5, -1.65));
  const knob = new THREE.Group();
  knob.position.set(1, 2.8, -1.65);
  const k = cyl(1.15, 1.2, mat(0xe9eaec, { rough: 0.4 }), 0, 0.6, 0, 32);
  const mark = box(0.18, 0.06, 0.9, mat(0x2a2d30), 0, 1.22, -0.55);
  knob.add(k, mark);
  g.add(knob);
  const set = (pos: number) => (knob.rotation.y = -((-135 + 270 * pos) * Math.PI) / 180);
  set(Number(part.props.position ?? 0.5));
  return {
    group: g,
    anchors: groundAnchors(part),
    update: (live) => set(live?.pot ?? Number(part.props.position ?? 0.5)),
  };
}

function buzzer(): Model {
  const g = new THREE.Group();
  g.add(lead([[0, 0, 0], [0, 0.5, 0]]));
  g.add(lead([[2, 0, 0], [2, 0.5, 0]]));
  g.add(cyl(1.5, 1.7, mat(0x1b1d1f), 1, 1.35, -1.5, 32));
  g.add(cyl(0.25, 0.05, mat(0x050505), 1, 2.22, -1.5));
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.9, 0.07, 8, 40), new THREE.MeshBasicMaterial({ color: 0xe09a55, transparent: true, opacity: 0 }));
  ring.rotation.x = Math.PI / 2;
  ring.position.set(1, 2.4, -1.5);
  g.add(ring);
  const plus = labelTexture(
    (ctx) => {
      ctx.fillStyle = '#c9ced3';
      ctx.font = '700 48px sans-serif';
      ctx.fillText('+', 6, 44);
    },
    64,
    64,
  );
  const pl = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.8), new THREE.MeshBasicMaterial({ map: plus, transparent: true }));
  pl.rotation.x = -Math.PI / 2;
  pl.position.set(0.1, 2.21, -1.3);
  g.add(pl);
  return {
    group: g,
    anchors: groundAnchors({ type: 'buzzer' } as Part),
    update: (live, t) => {
      const on = Boolean(live?.sounding);
      ring.visible = on;
      if (on) {
        const k = (t * 3) % 1;
        ring.scale.setScalar(0.8 + k * 0.8);
        (ring.material as THREE.MeshBasicMaterial).opacity = 1 - k;
      }
    },
  };
}

/** CAD-style outlines (as in CADEMY): feature edges over 20° drawn as thin dark lines. */
const edgeMats = new Map<string, THREE.LineBasicMaterial>();
export function outline(group: THREE.Object3D, color: string) {
  let m = edgeMats.get(color);
  if (!m) {
    m = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.85 });
    edgeMats.set(color, m);
  }
  const meshes: THREE.Mesh[] = [];
  group.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || mesh.userData.noEdges) return;
    const mt = mesh.material as THREE.Material;
    if (mt.transparent || (mt as THREE.MeshBasicMaterial).isMeshBasicMaterial) return;
    meshes.push(mesh);
  });
  for (const mesh of meshes) {
    const lines = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, 20), m);
    lines.raycast = () => {};
    mesh.add(lines);
  }
}
