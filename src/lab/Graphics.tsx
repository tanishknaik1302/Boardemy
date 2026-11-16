/**
 * Part drawings in local coordinates (px, 20 px = one 0.1-inch grid step, pin 1 at the origin).
 * The editor positions and rotates each one. Two looks: "circuit" (the parts as they look on a
 * desk) and "pcb" (footprints: copper pads, drill holes and white silkscreen).
 */
import { memo } from 'react';
import { LED_COLORS, PARTS, formatOhms, resistorBands } from './parts';
import type { Part } from './types';

export const G = 20;

export type View = 'circuit' | 'pcb';

export interface PartLive {
  brightness?: number;
  burnt?: boolean;
  pressed?: boolean;
  sounding?: boolean;
  /** Arduino only: built-in LED on D13, power LED. */
  l13?: number;
  powered?: boolean;
  pot?: number;
}

const SILK = '#f2f2ee';
const PAD = '#d9a441';
const HOLE = '#0b0f0d';

function Pad({ x, y, square, r = 7 }: { x: number; y: number; square?: boolean; r?: number }) {
  return (
    <g>
      {square ? <rect x={x - r} y={y - r} width={r * 2} height={r * 2} fill={PAD} /> : <circle cx={x} cy={y} r={r} fill={PAD} />}
      <circle cx={x} cy={y} r={r * 0.45} fill={HOLE} />
    </g>
  );
}

function Leg({ x, y1, y2 }: { x: number; y1: number; y2: number }) {
  return <line x1={x} y1={y1} x2={x} y2={y2} stroke="#9aa3ab" strokeWidth={3} strokeLinecap="round" />;
}

export const PartGraphic = memo(function PartGraphic({ part, view, live }: { part: Part; view: View; live?: PartLive }) {
  const pcb = view === 'pcb';
  switch (part.type) {
    case 'arduino':
      return pcb ? <ArduinoPcb /> : <ArduinoCircuit live={live} />;
    case 'led': {
      const c = LED_COLORS[String(part.props.color)] ?? LED_COLORS.red!;
      if (pcb)
        return (
          <g>
            <path d="M 26 -12 A 20 20 0 1 0 26 12 Z" fill="none" stroke={SILK} strokeWidth={1.6} />
            <text x={-14} y={-16} fill={SILK} fontSize={12} fontFamily="var(--font-mono)">+</text>
            <Pad x={0} y={0} />
            <Pad x={20} y={0} square />
          </g>
        );
      const b = live?.burnt ? 0 : live?.brightness ?? 0;
      return (
        <g>
          {b > 0.02 ? <circle cx={10} cy={-54} r={34} fill={c.glow} opacity={0.25 + b * 0.5} filter="url(#glow)" /> : null}
          <path d="M 0 0 L 0 -26 L -3 -32 L -3 -40" fill="none" stroke="#9aa3ab" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
          <Leg x={20} y1={0} y2={-40} />
          <rect x={-5} y={-43} width={30} height={5} rx={1.5} fill={live?.burnt ? '#3a3a3a' : c.fill} />
          <path d="M -2 -42 L -2 -60 A 12 12 0 0 1 22 -60 L 22 -42 Z" fill={live?.burnt ? '#2b2b2b' : c.fill} opacity={0.82 + b * 0.18} stroke="rgba(0,0,0,0.35)" strokeWidth={1} />
          <path d="M 3 -58 A 6 6 0 0 1 9 -64" stroke="rgba(255,255,255,0.65)" strokeWidth={2} fill="none" strokeLinecap="round" />
          {b > 0.02 ? <circle cx={10} cy={-54} r={6} fill="#fff" opacity={b * 0.85} /> : null}
          <text x={-14} y={-10} fontSize={11} fill="var(--text-3)" fontFamily="var(--font-mono)">+</text>
          {live?.burnt ? <text x={10} y={-72} textAnchor="middle" fontSize={16} fill="#f28b82">✕</text> : null}
        </g>
      );
    }
    case 'resistor': {
      const ohms = Number(part.props.ohms) || 0;
      if (pcb)
        return (
          <g>
            <rect x={14} y={-8} width={52} height={16} fill="none" stroke={SILK} strokeWidth={1.6} />
            <line x1={7} y1={0} x2={14} y2={0} stroke={SILK} strokeWidth={1.6} />
            <line x1={66} y1={0} x2={73} y2={0} stroke={SILK} strokeWidth={1.6} />
            <Pad x={0} y={0} square />
            <Pad x={80} y={0} />
          </g>
        );
      const bands = resistorBands(ohms);
      return (
        <g>
          <line x1={0} y1={0} x2={80} y2={0} stroke="#9aa3ab" strokeWidth={3} strokeLinecap="round" />
          <rect x={16} y={-9} width={48} height={18} rx={8} fill="#d8c193" stroke="rgba(0,0,0,0.25)" />
          {bands.map((c, i) => (
            <rect key={i} x={24 + i * 8} y={-9} width={4.5} height={18} fill={c} />
          ))}
          <rect x={54} y={-9} width={4.5} height={18} fill="#c9a43a" />
        </g>
      );
    }
    case 'button':
      if (pcb)
        return (
          <g>
            <rect x={-6} y={-58} width={72} height={64} fill="none" stroke={SILK} strokeWidth={1.6} />
            <circle cx={30} cy={-30} r={16} fill="none" stroke={SILK} strokeWidth={1.6} />
            <Pad x={0} y={0} />
            <Pad x={60} y={0} />
          </g>
        );
      return (
        <g>
          <Leg x={0} y1={0} y2={-8} />
          <Leg x={60} y1={0} y2={-8} />
          <rect x={-4} y={-62} width={68} height={56} rx={4} fill="#2a2d30" stroke="rgba(0,0,0,0.4)" />
          {[[4, -54], [56, -54], [4, -14], [56, -14]].map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r={3} fill="#151617" />
          ))}
          <circle cx={30} cy={-34} r={live?.pressed ? 14 : 17} fill={live?.pressed ? '#5a5f64' : '#16181a'} stroke="#3f4448" strokeWidth={3} />
        </g>
      );
    case 'pot': {
      const pos = live?.pot ?? Number(part.props.position ?? 0.5);
      const ang = ((-135 + 270 * pos) * Math.PI) / 180;
      if (pcb)
        return (
          <g>
            <rect x={-16} y={-70} width={72} height={66} fill="none" stroke={SILK} strokeWidth={1.6} />
            <circle cx={20} cy={-40} r={20} fill="none" stroke={SILK} strokeWidth={1.6} />
            <Pad x={0} y={0} square />
            <Pad x={20} y={0} />
            <Pad x={40} y={0} />
          </g>
        );
      return (
        <g>
          <Leg x={0} y1={0} y2={-8} />
          <Leg x={20} y1={0} y2={-8} />
          <Leg x={40} y1={0} y2={-8} />
          <rect x={-14} y={-70} width={68} height={64} rx={6} fill="#2a5fa8" stroke="rgba(0,0,0,0.3)" />
          <circle cx={20} cy={-38} r={21} fill="#e9eaec" stroke="#b8bcc2" strokeWidth={2} />
          <line x1={20} y1={-38} x2={20 + Math.sin(ang) * 17} y2={-38 - Math.cos(ang) * 17} stroke="#2a2d30" strokeWidth={4} strokeLinecap="round" />
        </g>
      );
    }
    case 'buzzer':
      if (pcb)
        return (
          <g>
            <circle cx={20} cy={-30} r={32} fill="none" stroke={SILK} strokeWidth={1.6} />
            <text x={-12} y={-6} fill={SILK} fontSize={12}>+</text>
            <Pad x={0} y={0} square />
            <Pad x={40} y={0} />
          </g>
        );
      return (
        <g>
          <Leg x={0} y1={0} y2={-8} />
          <Leg x={40} y1={0} y2={-8} />
          {live?.sounding ? (
            <g className="buzz" stroke="var(--accent-text)" strokeWidth={2.5} fill="none" strokeLinecap="round">
              <path d="M 58 -48 A 22 22 0 0 1 58 -16" />
              <path d="M 66 -56 A 32 32 0 0 1 66 -8" />
            </g>
          ) : null}
          <circle cx={20} cy={-32} r={30} fill="#1b1d1f" stroke="rgba(0,0,0,0.5)" />
          <circle cx={20} cy={-32} r={22} fill="none" stroke="#2c2f32" strokeWidth={2} />
          <circle cx={20} cy={-32} r={5} fill="#0a0a0a" />
          <text x={-2} y={-46} fontSize={12} fill="#c9ced3">+</text>
        </g>
      );
    default:
      return <GenericPart part={part} pcb={pcb} />;
  }
});

/** Body colour of the newer parts in the 2D editor (the 3D app has a full model of each). */
const BODY: Partial<Record<Part['type'], string>> = {
  slide: '#2b2f33', ldr: '#d9822b', tmp36: '#1b1c1e', hcsr04: '#1f4f9a', pir: '#2f8a4a', tilt: '#c3c9cf',
  rgbled: '#e8ecef', servo: '#2f6fd8', motor: '#c3c9cf', seg7: '#1b1c1e', lcd: '#2f8a4a', neopixel: '#1b1c1e',
  capacitor: '#1f3a6b', diode: '#1b1c1e', npn: '#1b1c1e', battery: '#1b1c1e', rail: '#f2f0ea', via: '#d9a441',
};

/** A simple drawing for the newer parts: their outline, their name, and a leg or pad at every pin. */
function GenericPart({ part, pcb }: { part: Part; pcb: boolean }) {
  const def = PARTS[part.type];
  const b = def.box;
  const fill = BODY[part.type] ?? '#2a2d30';
  const light = ['rail', 'rgbled', 'tilt', 'motor', 'via'].includes(part.type);
  const label = def.name.replace(/\s*\(.*\)$/, '');
  if (pcb)
    return (
      <g>
        <rect x={b.x * G} y={b.y * G} width={b.w * G} height={b.h * G} rx={4} fill="none" stroke={SILK} strokeWidth={1.4} />
        {def.pins.map((p, i) => <Pad key={p.id} x={p.x * G} y={p.y * G} square={i === 0} />)}
      </g>
    );
  return (
    <g>
      {def.pins.map((p) => (p.y === 0 ? <Leg key={p.id} x={p.x * G} y1={0} y2={-8} /> : null))}
      <rect x={b.x * G} y={b.y * G} width={b.w * G} height={(b.h - 0.35) * G} rx={5} fill={fill} stroke="rgba(0,0,0,0.45)" />
      <text x={(b.x + b.w / 2) * G} y={(b.y + (b.h - 0.35) / 2) * G + 4} textAnchor="middle" fontSize={Math.min(12, (b.w * G) / Math.max(4, label.length * 0.62))} fill={light ? '#1b1c1e' : '#e8ecef'} fontFamily="var(--font-sans)">
        {label}
      </text>
      {def.pins.map((p) => <circle key={p.id} cx={p.x * G} cy={p.y * G} r={3} fill="#9aa3ab" />)}
    </g>
  );
}

function headerStrip(x0: number, x1: number, y: number) {
  return <rect x={(x0 - 0.5) * G} y={(y - 0.5) * G} width={(x1 - x0 + 1) * G} height={G} rx={2} fill="#1c1d1f" />;
}

function ArduinoCircuit({ live }: { live?: PartLive }) {
  const l13 = live?.l13 ?? 0;
  return (
    <g>
      <rect x={0} y={0} width={540} height={420} rx={14} fill="#0f7d86" stroke="#0a5d64" strokeWidth={2} />
      {[[30, 20], [520, 60], [30, 400], [500, 400]].map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={8} fill="var(--mat)" stroke="#c8d0d4" strokeWidth={2} />
      ))}
      <rect x={-14} y={70} width={76} height={70} rx={3} fill="#b9c0c6" stroke="#8a9198" />
      <rect x={-10} y={280} width={64} height={64} rx={4} fill="#1d1e20" />
      {headerStrip(10, 16, 1)}
      {headerStrip(18, 25, 1)}
      {headerStrip(10, 14, 20)}
      {headerStrip(17, 22, 20)}
      <rect x={250} y={250} width={240} height={56} rx={3} fill="#1b1c1e" />
      <text x={370} y={284} textAnchor="middle" fontSize={13} fill="#8a8f94" fontFamily="var(--font-mono)">ATMEGA328P</text>
      <text x={150} y={230} fontSize={44} fontWeight={800} fill="#e8f3f4" fontStyle="italic">UNO</text>
      <text x={150} y={176} fontSize={18} fontWeight={700} fill="#e8f3f4" letterSpacing={2}>ARDUINO</text>
      <text x={330} y={64} fontSize={11} fill="#d6eef0" letterSpacing={1.5}>DIGITAL (PWM ~)</text>
      <text x={196} y={372} fontSize={11} fill="#d6eef0" letterSpacing={1.5}>POWER</text>
      <text x={340} y={372} fontSize={11} fill="#d6eef0" letterSpacing={1.5}>ANALOG IN</text>
      {/* built-in L LED on pin 13 and the power LED */}
      <rect x={210} y={78} width={16} height={9} rx={1.5} fill={l13 > 0.02 ? '#ffb22e' : '#6b5a33'} />
      {l13 > 0.02 ? <circle cx={218} cy={82} r={14} fill="#ffb22e" opacity={0.45 * l13} filter="url(#glow)" /> : null}
      <text x={232} y={87} fontSize={10} fill="#d6eef0">L</text>
      <rect x={470} y={120} width={16} height={9} rx={1.5} fill={live?.powered ? '#5dff86' : '#2d5a3a'} />
      {live?.powered ? <circle cx={478} cy={124} r={12} fill="#5dff86" opacity={0.4} filter="url(#glow)" /> : null}
      <text x={448} y={129} fontSize={10} fill="#d6eef0">ON</text>
      {PARTS.arduino.pins.map((p) => (
        <g key={p.id}>
          <rect x={p.x * G - 4} y={p.y * G - 4} width={8} height={8} fill="#050505" />
          <text
            x={p.x * G}
            y={p.y === 1 ? p.y * G + 22 : p.y * G - 16}
            fontSize={8.5}
            fill="#e8f3f4"
            textAnchor="end"
            transform={`rotate(-90 ${p.x * G} ${p.y === 1 ? p.y * G + 22 : p.y * G - 16})`}
            dominantBaseline="middle"
            style={{ textAnchor: p.y === 1 ? 'end' : 'start' }}
          >
            {p.label}
          </text>
        </g>
      ))}
    </g>
  );
}

function ArduinoPcb() {
  return (
    <g>
      <rect x={0} y={0} width={540} height={420} rx={14} fill="none" stroke={SILK} strokeWidth={1.4} strokeDasharray="10 6" opacity={0.7} />
      <text x={270} y={210} textAnchor="middle" fontSize={16} fill={SILK} opacity={0.75} letterSpacing={2}>ARDUINO UNO SHIELD</text>
      <text x={270} y={232} textAnchor="middle" fontSize={11} fill={SILK} opacity={0.55}>headers plug into the Uno below</text>
      {PARTS.arduino.pins.map((p) => (
        <g key={p.id}>
          <Pad x={p.x * G} y={p.y * G} square={p.id === 'D0' || p.id === '3V3'} />
          <text x={p.x * G} y={p.y === 1 ? p.y * G + 22 : p.y * G - 14} fontSize={8} fill={SILK} textAnchor="middle">
            {p.label}
          </text>
        </g>
      ))}
    </g>
  );
}

/** Short label shown beside a part: reference designator and value. */
export function partCaption(part: Part, ref: string): string {
  if (part.type === 'resistor' || part.type === 'pot') return `${ref} ${formatOhms(Number(part.props.ohms) || 0)}`;
  if (part.type === 'led') return `${ref} ${part.props.color}`;
  return ref;
}
