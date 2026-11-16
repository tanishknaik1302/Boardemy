'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { Button, Segmented, Tag } from '@/components/ui';
import { IconCheck, IconTrash } from '@/components/icons';
import { ThemeToggle } from '@/components/shell/ThemeToggle';
import { boardOutline, bom, buildNets, checkDesign, evaluate, netlistText, type Evaluation, type IoState, type Issue, type Netlist } from './circuit';
import { G, PartGraphic, partCaption, type PartLive, type View } from './Graphics';
import { LED_COLORS, PALETTE, PARTS, formatOhms, partBox, pinKey, pinLabel, pinWorld, refDes } from './parts';
import { Sketch } from './sim';
import { downloadText, loadDesign, newId, saveDesign } from './storage';
import type { Design, Part, PartType, PinRef, Point, Rotation, Wire } from './types';
import { GRID_MM } from './types';
import s from './editor.module.css';

type Sel = { kind: 'part' | 'wire'; id: string } | null;
type Tab = 'code' | 'checks' | 'parts';
type Drag =
  | { kind: 'part'; id: string; dx: number; dy: number; before: Design; moved: boolean }
  | { kind: 'pan'; sx: number; sy: number; cx: number; cy: number }
  | { kind: 'bend'; wire: string; index: number; before: Design; moved: boolean }
  | { kind: 'pot'; id: string; sy: number; start: number }
  | { kind: 'press'; id: string };

const WIRE_COLORS = ['#e2533c', '#3a3f44', '#34a853', '#3f7fe0', '#e5b522', '#9b59b6', '#e8ecef'];
const RESISTOR_VALUES = [100, 150, 220, 330, 470, 1000, 2200, 4700, 10000, 47000, 100000];

export function Editor({ id }: { id: string }) {
  const [design, setDesign] = useState<Design | null | undefined>(undefined);
  useEffect(() => setDesign(loadDesign(id)), [id]);
  if (design === undefined) return <div className={s.loading}>Opening design…</div>;
  if (design === null)
    return (
      <div className={s.loading}>
        <p>This design is not in this browser.</p>
        <Link href="/">Back to your designs</Link>
      </div>
    );
  return <Workbench initial={design} />;
}

function Workbench({ initial }: { initial: Design }) {
  const [design, setDesign] = useState<Design>(initial);
  const designRef = useRef(design);
  designRef.current = design;
  const past = useRef<Design[]>([]);
  const future = useRef<Design[]>([]);
  const [, bump] = useState(0);

  const [sel, setSel] = useState<Sel>(null);
  const [view, setView] = useState<View>('circuit');
  const [tab, setTab] = useState<Tab>('code');
  const [wiring, setWiring] = useState<{ from: PinRef; points: Point[] } | null>(null);
  const [mouse, setMouse] = useState<Point>({ x: 0, y: 0 });
  const [hover, setHover] = useState<string>('');
  const [cam, setCam] = useState({ x: -100, y: -300, scale: 1 });
  const [size, setSize] = useState({ w: 800, h: 600 });
  const svgRef = useRef<SVGSVGElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);

  // ── history and saving ──
  const apply = useCallback((next: Design, record = true) => {
    if (record) {
      past.current.push(designRef.current);
      if (past.current.length > 150) past.current.shift();
      future.current = [];
    }
    const d = { ...next, updated: Date.now() };
    designRef.current = d;
    setDesign(d);
    bump((n) => n + 1);
  }, []);
  const undo = useCallback(() => {
    const prev = past.current.pop();
    if (!prev) return;
    future.current.push(designRef.current);
    apply({ ...prev, code: designRef.current.code }, false);
    setSel(null);
  }, [apply]);
  const redo = useCallback(() => {
    const next = future.current.pop();
    if (!next) return;
    past.current.push(designRef.current);
    apply({ ...next, code: designRef.current.code }, false);
  }, [apply]);
  useEffect(() => {
    const t = setTimeout(() => saveDesign(design), 300);
    return () => clearTimeout(t);
  }, [design]);

  // ── derived ──
  const refs = useMemo(() => refDes(design.parts), [design.parts]);
  const netlist = useMemo(() => buildNets(design), [design]);
  const issues = useMemo(() => checkDesign(design, netlist), [design, netlist]);
  const partById = useMemo(() => new Map(design.parts.map((p) => [p.id, p])), [design.parts]);
  const errors = issues.filter((i) => i.level === 'error').length;
  const warnings = issues.filter((i) => i.level === 'warning').length;

  // ── camera ──
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => e && setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const fit = useCallback(() => {
    const b = boardOutline(designRef.current);
    const el = wrapRef.current;
    if (!el) return;
    const w = el.clientWidth;
    const h = el.clientHeight;
    if (!b) return setCam({ x: -w / 2, y: -h / 2, scale: 1 });
    const scale = Math.min(2.2, Math.max(0.2, Math.min(w / ((b.w + 4) * G), h / ((b.h + 6) * G))));
    setCam({ x: (b.x + b.w / 2) * G - w / scale / 2, y: (b.y + b.h / 2) * G - h / scale / 2, scale });
  }, []);
  useEffect(() => {
    fit();
  }, [fit]);

  const toWorld = useCallback(
    (cx: number, cy: number): Point => {
      const r = svgRef.current!.getBoundingClientRect();
      return { x: ((cx - r.left) / cam.scale + cam.x) / G, y: ((cy - r.top) / cam.scale + cam.y) / G };
    },
    [cam],
  );

  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const potEl = (e.target as Element).closest('[data-part]');
      const sim = simRef.current;
      if (sim && potEl) {
        const id = potEl.getAttribute('data-part')!;
        if (partById.get(id)?.type === 'pot') {
          sim.io.pot[id] = Math.max(0, Math.min(1, (sim.io.pot[id] ?? 0.5) - Math.sign(e.deltaY) * 0.05));
          sim.recompute();
          return;
        }
      }
      const r = el.getBoundingClientRect();
      setCam((c) => {
        const scale = Math.max(0.2, Math.min(4, c.scale * Math.exp(-e.deltaY * 0.0015)));
        const px = e.clientX - r.left;
        const py = e.clientY - r.top;
        const wx = px / c.scale + c.x;
        const wy = py / c.scale + c.y;
        return { scale, x: wx - px / scale, y: wy - py / scale };
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [partById]);

  // ── editing operations ──
  const snap = (p: Point): Point => ({ x: Math.round(p.x), y: Math.round(p.y) });

  const addPart = useCallback(
    (type: PartType, at?: Point) => {
      const d = designRef.current;
      const center = at ?? snap({ x: (cam.x + size.w / cam.scale / 2) / G, y: (cam.y + size.h / cam.scale / 2) / G });
      const part: Part = { id: newId(), type, x: Math.round(center.x), y: Math.round(center.y), rot: 0, props: { ...PARTS[type].defaults } };
      apply({ ...d, parts: [...d.parts, part] });
      setSel({ kind: 'part', id: part.id });
    },
    [apply, cam, size],
  );

  const deleteSel = useCallback(() => {
    const d = designRef.current;
    if (!sel) return;
    if (sel.kind === 'part') apply({ ...d, parts: d.parts.filter((p) => p.id !== sel.id), wires: d.wires.filter((w) => w.a.part !== sel.id && w.b.part !== sel.id) });
    else apply({ ...d, wires: d.wires.filter((w) => w.id !== sel.id) });
    setSel(null);
  }, [apply, sel]);

  const rotateSel = useCallback(() => {
    if (sel?.kind !== 'part') return;
    const d = designRef.current;
    apply({ ...d, parts: d.parts.map((p) => (p.id === sel.id ? { ...p, rot: (((p.rot + 90) % 360) as Rotation) } : p)) });
  }, [apply, sel]);

  const duplicateSel = useCallback(() => {
    if (sel?.kind !== 'part') return;
    const d = designRef.current;
    const src = d.parts.find((p) => p.id === sel.id);
    if (!src || src.type === 'arduino') return;
    const copy: Part = { ...src, id: newId(), x: src.x + 3, y: src.y + 3, props: { ...src.props } };
    apply({ ...d, parts: [...d.parts, copy] });
    setSel({ kind: 'part', id: copy.id });
  }, [apply, sel]);

  const setProps = (id: string, patch: Record<string, string | number>) => {
    const d = designRef.current;
    apply({ ...d, parts: d.parts.map((p) => (p.id === id ? { ...p, props: { ...p.props, ...patch } } : p)) });
  };
  const updateWire = (id: string, patch: Partial<Wire>) => {
    const d = designRef.current;
    apply({ ...d, wires: d.wires.map((w) => (w.id === id ? { ...w, ...patch } : w)) });
  };

  const finishWire = (to: PinRef) => {
    if (!wiring) return;
    if (wiring.from.part === to.part && wiring.from.pin === to.pin) return setWiring(null);
    const d = designRef.current;
    const names = [wiring.from, to].map((r) => netlist.nets.find((n) => n.id === netlist.netOf.get(pinKey(r)))?.name ?? '');
    const color = names.some((n) => n.split('/').includes('GND')) ? '#3a3f44' : names.some((n) => /5V|3V3/.test(n)) ? '#e2533c' : '#34a853';
    const wire: Wire = { id: newId(), a: wiring.from, b: to, points: wiring.points, color, layer: 'top' };
    apply({ ...d, wires: [...d.wires, wire] });
    setWiring(null);
    setSel({ kind: 'wire', id: wire.id });
  };

  // ── simulation ──
  const [running, setRunning] = useState(false);
  const [live, setLive] = useState<{ ev: Evaluation; io: IoState } | null>(null);
  const [serial, setSerial] = useState('');
  const serialBuf = useRef('');
  const [simError, setSimError] = useState<string | null>(null);
  const [sound, setSound] = useState(false);
  const soundRef = useRef(sound);
  soundRef.current = sound;
  const audio = useRef<{ ctx: AudioContext; osc: OscillatorNode; gain: GainNode } | null>(null);
  const simRef = useRef<{ sketch: Sketch | null; io: IoState; netlist: Netlist; ev: Evaluation | null; raf: number; recompute: () => void } | null>(null);

  const setTone = (freq: number) => {
    if (!freq || !soundRef.current) {
      if (audio.current) audio.current.gain.gain.value = 0;
      return;
    }
    if (!audio.current) {
      const ctx = new AudioContext();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      gain.gain.value = 0;
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      audio.current = { ctx, osc, gain };
    }
    audio.current.osc.frequency.value = freq;
    audio.current.gain.gain.value = 0.03;
  };

  const stopSim = useCallback(() => {
    const sim = simRef.current;
    if (sim) {
      sim.sketch?.stop();
      cancelAnimationFrame(sim.raf);
    }
    simRef.current = null;
    if (audio.current) audio.current.gain.gain.value = 0;
    setRunning(false);
    setLive(null);
  }, []);

  const startSim = () => {
    setWiring(null);
    const d = designRef.current;
    const nl = buildNets(d);
    const io: IoState = {
      pins: {},
      pressed: new Set(),
      pot: Object.fromEntries(d.parts.filter((p) => p.type === 'pot').map((p) => [p.id, Number(p.props.position ?? 0.5)])),
    };
    const sim = {
      sketch: null as Sketch | null,
      io,
      netlist: nl,
      ev: null as Evaluation | null,
      raf: 0,
      recompute: () => {
        sim.ev = evaluate(d, nl, io, true);
        if (!sim.raf)
          sim.raf = requestAnimationFrame(() => {
            sim.raf = 0;
            if (simRef.current !== sim || !sim.ev) return;
            setLive({ ev: sim.ev, io: { pins: { ...io.pins }, pressed: new Set(io.pressed), pot: { ...io.pot } } });
            const tone = Object.values(sim.ev.buzzers).find((b) => b.on)?.freq ?? 0;
            setTone(tone);
            if (serialBuf.current) {
              const add = serialBuf.current;
              serialBuf.current = '';
              setSerial((prev) => (prev + add).slice(-20000));
            }
          });
      },
    };
    simRef.current = sim;
    serialBuf.current = '';
    setSerial('');
    setSimError(null);
    setRunning(true);
    sim.recompute();
    const ard = d.parts.find((p) => p.type === 'arduino');
    if (ard) {
      const sketch = new Sketch({
        pins: io.pins,
        read: (pin) => sim.ev?.voltage({ part: ard.id, pin }) ?? null,
        onChange: sim.recompute,
        serial: (t) => {
          serialBuf.current += t;
          sim.recompute();
        },
      });
      sim.sketch = sketch;
      sketch.run(d.code).catch((err: Error) => {
        if (simRef.current === sim) setSimError(sketch.error ?? err.message);
      });
    }
  };
  useEffect(() => () => {
    simRef.current?.sketch?.stop();
    audio.current?.ctx.close();
  }, []);

  // ── keyboard ──
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT' || t.tagName === 'SELECT') return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (running) return;
        if (e.shiftKey) redo();
        else undo();
      } else if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        if (!running) redo();
      } else if (mod && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        if (!running) duplicateSel();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && !running) {
        deleteSel();
      } else if (e.key.toLowerCase() === 'r' && !mod && !running) {
        rotateSel();
      } else if (e.key === 'Escape') {
        if (wiring) setWiring(null);
        else setSel(null);
      } else if (e.key.toLowerCase() === 'f' && !mod) {
        fit();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [deleteSel, rotateSel, duplicateSel, undo, redo, fit, wiring, running]);

  // ── pointer ──
  const onPointerDown = (e: RPointerEvent<SVGSVGElement>) => {
    if (e.button === 2) {
      setWiring(null);
      return;
    }
    const target = (e.target as Element).closest('[data-bend],[data-pin],[data-part],[data-wire]');
    const w = toWorld(e.clientX, e.clientY);
    const d = designRef.current;
    const capture = () => svgRef.current?.setPointerCapture(e.pointerId);

    if (e.button === 1 || !target) {
      if (wiring && e.button === 0) {
        setWiring({ ...wiring, points: [...wiring.points, snap(w)] });
        return;
      }
      if (e.button === 0) setSel(null);
      drag.current = { kind: 'pan', sx: e.clientX, sy: e.clientY, cx: cam.x, cy: cam.y };
      capture();
      return;
    }
    const bend = target.getAttribute('data-bend');
    const pin = target.getAttribute('data-pin');
    const partId = target.getAttribute('data-part');
    const wireId = target.getAttribute('data-wire');

    if (running) {
      if (partId) {
        const part = partById.get(partId);
        setSel({ kind: 'part', id: partId });
        const sim = simRef.current;
        if (part?.type === 'button' && sim) {
          sim.io.pressed.add(partId);
          sim.recompute();
          drag.current = { kind: 'press', id: partId };
          capture();
        } else if (part?.type === 'pot' && sim) {
          drag.current = { kind: 'pot', id: partId, sy: e.clientY, start: sim.io.pot[partId] ?? 0.5 };
          capture();
        }
      } else if (wireId) setSel({ kind: 'wire', id: wireId });
      return;
    }

    if (bend) {
      const [wid, idx] = bend.split(':') as [string, string];
      drag.current = { kind: 'bend', wire: wid, index: Number(idx), before: d, moved: false };
      capture();
    } else if (pin) {
      const [part, pinId] = pin.split(':') as [string, string];
      if (wiring) finishWire({ part, pin: pinId });
      else setWiring({ from: { part, pin: pinId }, points: [] });
    } else if (partId) {
      if (wiring) return;
      const part = partById.get(partId)!;
      setSel({ kind: 'part', id: partId });
      drag.current = { kind: 'part', id: partId, dx: w.x - part.x, dy: w.y - part.y, before: d, moved: false };
      capture();
    } else if (wireId) {
      if (wiring) {
        setWiring({ ...wiring, points: [...wiring.points, snap(w)] });
        return;
      }
      setSel({ kind: 'wire', id: wireId });
    }
  };

  const onPointerMove = (e: RPointerEvent<SVGSVGElement>) => {
    const w = toWorld(e.clientX, e.clientY);
    if (wiring) setMouse(snap(w));
    const pinEl = (e.target as Element).closest('[data-pin]');
    const h = pinEl ? describePin(pinEl.getAttribute('data-pin')!) : '';
    if (h !== hover) setHover(h);
    const dr = drag.current;
    if (!dr) return;
    const d = designRef.current;
    if (dr.kind === 'pan') {
      setCam((c) => ({ ...c, x: dr.cx - (e.clientX - dr.sx) / c.scale, y: dr.cy - (e.clientY - dr.sy) / c.scale }));
    } else if (dr.kind === 'part') {
      const nx = Math.round(w.x - dr.dx);
      const ny = Math.round(w.y - dr.dy);
      const p = d.parts.find((x) => x.id === dr.id);
      if (p && (p.x !== nx || p.y !== ny)) {
        dr.moved = true;
        apply({ ...d, parts: d.parts.map((x) => (x.id === dr.id ? { ...x, x: nx, y: ny } : x)) }, false);
      }
    } else if (dr.kind === 'bend') {
      const sp = snap(w);
      dr.moved = true;
      apply({ ...d, wires: d.wires.map((x) => (x.id === dr.wire ? { ...x, points: x.points.map((p, i) => (i === dr.index ? sp : p)) } : x)) }, false);
    } else if (dr.kind === 'pot') {
      const sim = simRef.current;
      if (sim) {
        sim.io.pot[dr.id] = Math.max(0, Math.min(1, dr.start + (dr.sy - e.clientY) / 150));
        sim.recompute();
      }
    }
  };

  const onPointerUp = () => {
    const dr = drag.current;
    drag.current = null;
    if (!dr) return;
    if ((dr.kind === 'part' || dr.kind === 'bend') && dr.moved) {
      past.current.push(dr.before);
      future.current = [];
      bump((n) => n + 1);
    }
    if (dr.kind === 'press') {
      const sim = simRef.current;
      if (sim) {
        sim.io.pressed.delete(dr.id);
        sim.recompute();
      }
    }
  };

  const onDoubleClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (running) return;
    const target = (e.target as Element).closest('[data-wire]');
    if (!target) return;
    const wid = target.getAttribute('data-wire')!;
    const d = designRef.current;
    const wire = d.wires.find((x) => x.id === wid);
    if (!wire) return;
    const p = snap(toWorld(e.clientX, e.clientY));
    const pts = wirePoints(d, wire);
    let best = 0;
    let bestDist = Infinity;
    for (let i = 0; i + 1 < pts.length; i++) {
      const dist = distToSeg(p, pts[i]!, pts[i + 1]!);
      if (dist < bestDist) {
        bestDist = dist;
        best = i;
      }
    }
    const points = [...wire.points];
    points.splice(best, 0, p);
    updateWire(wid, { points });
  };

  const describePin = (key: string) => {
    const [partId, pin] = key.split(':') as [string, string];
    const part = partById.get(partId);
    if (!part) return '';
    const net = netlist.nets.find((n) => n.id === netlist.netOf.get(key));
    const v = live?.ev.voltage({ part: partId, pin });
    return `${refs[partId]} · ${pinLabel(part, pin)}${net && net.pins.length > 1 ? ` · net ${net.name}` : ' · not connected'}${running ? ` · ${v == null ? 'floating' : `${v.toFixed(2)} V`}` : ''}`;
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const type = e.dataTransfer.getData('text/x-part') as PartType;
    if (!type || !PARTS[type] || running) return;
    addPart(type, snap(toWorld(e.clientX, e.clientY)));
  };

  // ── render helpers ──
  const partLive = (p: Part): PartLive | undefined => {
    if (!live) return p.type === 'pot' ? undefined : undefined;
    switch (p.type) {
      case 'led':
        return { brightness: live.ev.leds[p.id]?.brightness, burnt: live.ev.leds[p.id]?.burnt };
      case 'button':
        return { pressed: live.io.pressed.has(p.id) };
      case 'pot':
        return { pot: live.io.pot[p.id] };
      case 'buzzer':
        return { sounding: live.ev.buzzers[p.id]?.on };
      case 'arduino': {
        const st = live.io.pins.D13;
        return { powered: true, l13: st?.mode === 'OUTPUT' ? (st.level ? st.duty : 0) : 0 };
      }
    }
  };

  const outline = view === 'pcb' ? boardOutline(design) : null;
  const selectedPart = sel?.kind === 'part' ? partById.get(sel.id) : undefined;
  const selectedWire = sel?.kind === 'wire' ? design.wires.find((w) => w.id === sel.id) : undefined;

  const wiringPath = wiring
    ? (() => {
        const from = partById.get(wiring.from.part);
        if (!from) return '';
        const pts = [pinWorld(from, wiring.from.pin), ...wiring.points, mouse];
        return pts.map((p, i) => `${i ? 'L' : 'M'} ${p.x * G} ${p.y * G}`).join(' ');
      })()
    : '';

  const exportJson = () => downloadText(`${slug(design.name)}.boardemy.json`, JSON.stringify(design, null, 2), 'application/json');
  const exportBom = () =>
    downloadText(`${slug(design.name)}-bom.csv`, ['Qty,Item,Value,References', ...bom(design).map((r) => `${r.refs.length},${r.item},${r.value},"${r.refs.join(' ')}"`)].join('\n'), 'text/csv');
  const exportNetlist = () => downloadText(`${slug(design.name)}-netlist.txt`, netlistText(design, netlist));

  const selectIssue = (i: Issue) => {
    if (i.target) setSel(i.target);
  };

  return (
    <div className={s.root}>
      {/* ── toolbar ── */}
      <header className={s.top}>
        <Link href="/" className={s.brand} title="All designs">
          <BrandMark />
          <span>BOARDEMY</span>
        </Link>
        <input className={s.name} value={design.name} aria-label="Design name" onChange={(e) => apply({ ...design, name: e.target.value }, false)} />
        <Segmented<View>
          label="View"
          value={view}
          onChange={setView}
          options={[
            { value: 'circuit', label: 'Circuit' },
            { value: 'pcb', label: 'PCB' },
          ]}
        />
        <div className={s.tools}>
          <button className={s.tool} onClick={undo} disabled={running || !past.current.length} title="Undo (Ctrl+Z)">
            ↶
          </button>
          <button className={s.tool} onClick={redo} disabled={running || !future.current.length} title="Redo (Ctrl+Y)">
            ↷
          </button>
          <button className={s.tool} onClick={rotateSel} disabled={running || sel?.kind !== 'part'} title="Rotate (R)">
            ⟳
          </button>
          <button className={s.tool} onClick={deleteSel} disabled={running || !sel} title="Delete (Del)">
            <IconTrash size={16} />
          </button>
          <button className={s.tool} onClick={fit} title="Fit to screen (F)">
            ⤢
          </button>
          <button className={s.tool} onClick={() => setSound((v) => !v)} aria-pressed={sound} title="Buzzer sound">
            {sound ? '🔊' : '🔈'}
          </button>
        </div>
        <div className={s.spacer} />
        <Button size="sm" variant="ghost" onClick={exportJson} title="Download the design as a file you can import later">
          Export
        </Button>
        <Button variant="primary" size="sm" onClick={running ? stopSim : startSim} className={running ? s.stopBtn : undefined}>
          {running ? '■ Stop simulation' : '▶ Start simulation'}
        </Button>
        <ThemeToggle className={s.tool} />
      </header>

      <div className={s.body}>
        {/* ── left: parts and properties ── */}
        <aside className={s.left}>
          <h2 className={s.h}>Components</h2>
          <p className={s.hint}>Drag onto the board or click to add.</p>
          <div className={s.palette}>
            {PALETTE.map((type) => (
              <button
                key={type}
                className={s.paletteItem}
                draggable={!running}
                disabled={running}
                onDragStart={(e) => e.dataTransfer.setData('text/x-part', type)}
                onClick={() => addPart(type)}
                title={PARTS[type].blurb}
              >
                <PartThumb type={type} />
                <span>{PARTS[type].name}</span>
              </button>
            ))}
          </div>

          <h2 className={s.h}>Properties</h2>
          {selectedPart ? (
            <div className={s.props}>
              <div className={s.propHead}>
                <strong>{refs[selectedPart.id]}</strong> {PARTS[selectedPart.type].name}
              </div>
              <p className={s.hint}>{PARTS[selectedPart.type].blurb}</p>
              {selectedPart.type === 'led' ? (
                <label className={s.row}>
                  Colour
                  <select value={String(selectedPart.props.color)} disabled={running} onChange={(e) => setProps(selectedPart.id, { color: e.target.value })}>
                    {Object.keys(LED_COLORS).map((c) => (
                      <option key={c} value={c}>
                        {c} (≈{LED_COLORS[c]!.vf} V)
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              {selectedPart.type === 'resistor' ? (
                <label className={s.row}>
                  Resistance
                  <select value={String(selectedPart.props.ohms)} disabled={running} onChange={(e) => setProps(selectedPart.id, { ohms: Number(e.target.value) })}>
                    {[...new Set([...RESISTOR_VALUES, Number(selectedPart.props.ohms)])].sort((a, b) => a - b).map((v) => (
                      <option key={v} value={v}>
                        {formatOhms(v)}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              {selectedPart.type === 'pot' ? (
                <>
                  <label className={s.row}>
                    Resistance
                    <select value={String(selectedPart.props.ohms)} disabled={running} onChange={(e) => setProps(selectedPart.id, { ohms: Number(e.target.value) })}>
                      {[1000, 10000, 100000].map((v) => (
                        <option key={v} value={v}>
                          {formatOhms(v)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className={s.row}>
                    Knob
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.01}
                      value={running ? live?.io.pot[selectedPart.id] ?? 0.5 : Number(selectedPart.props.position ?? 0.5)}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        const sim = simRef.current;
                        if (sim) {
                          sim.io.pot[selectedPart.id] = v;
                          sim.recompute();
                        } else setProps(selectedPart.id, { position: v });
                      }}
                    />
                  </label>
                </>
              ) : null}
              {running && selectedPart.type === 'led' && live?.ev.leds[selectedPart.id] ? (
                <p className={s.measure}>
                  Current: <b>{live.ev.leds[selectedPart.id]!.mA.toFixed(1)} mA</b>
                  {live.ev.leds[selectedPart.id]!.burnt ? ' — too much, it burned out' : ''}
                </p>
              ) : null}
              <div className={s.pins}>
                {PARTS[selectedPart.type].pins
                  .filter((p) => selectedPart.type !== 'arduino' || netlist.nets.find((n) => n.id === netlist.netOf.get(`${selectedPart.id}:${p.id}`))!.pins.some((q) => q.part !== selectedPart.id))
                  .map((p) => {
                    const net = netlist.nets.find((n) => n.id === netlist.netOf.get(`${selectedPart.id}:${p.id}`));
                    const v = live?.ev.voltage({ part: selectedPart.id, pin: p.id });
                    return (
                      <div key={p.id} className={s.pinRow}>
                        <span>{p.label}</span>
                        <span className={s.mono}>
                          {net && net.pins.length > 1 ? net.name : '—'}
                          {running ? ` · ${v == null ? 'float' : `${v.toFixed(2)} V`}` : ''}
                        </span>
                      </div>
                    );
                  })}
              </div>
              {!running ? (
                <div className={s.propActions}>
                  <Button size="sm" onClick={rotateSel}>
                    Rotate
                  </Button>
                  {selectedPart.type !== 'arduino' ? (
                    <Button size="sm" onClick={duplicateSel}>
                      Duplicate
                    </Button>
                  ) : null}
                  <Button size="sm" variant="danger" onClick={deleteSel}>
                    Delete
                  </Button>
                </div>
              ) : null}
            </div>
          ) : selectedWire ? (
            <div className={s.props}>
              <div className={s.propHead}>
                <strong>Wire</strong> {refs[selectedWire.a.part]}.{pinLabel(partById.get(selectedWire.a.part)!, selectedWire.a.pin)} → {refs[selectedWire.b.part]}.
                {pinLabel(partById.get(selectedWire.b.part)!, selectedWire.b.pin)}
              </div>
              <div className={s.row}>
                Colour
                <div className={s.swatches}>
                  {WIRE_COLORS.map((c) => (
                    <button key={c} className={s.swatch} style={{ background: c }} aria-pressed={selectedWire.color === c} onClick={() => updateWire(selectedWire.id, { color: c })} aria-label={c} disabled={running} />
                  ))}
                </div>
              </div>
              <div className={s.row}>
                PCB layer
                <Segmented<'top' | 'bottom'>
                  label="PCB layer"
                  value={selectedWire.layer}
                  onChange={(layer) => !running && updateWire(selectedWire.id, { layer })}
                  options={[
                    { value: 'top', label: 'Top' },
                    { value: 'bottom', label: 'Bottom' },
                  ]}
                />
              </div>
              <p className={s.hint}>Double-click the wire to add a bend; drag the round handles to move bends.</p>
              {!running ? (
                <div className={s.propActions}>
                  <Button size="sm" onClick={() => updateWire(selectedWire.id, { points: [] })} disabled={!selectedWire.points.length}>
                    Straighten
                  </Button>
                  <Button size="sm" variant="danger" onClick={deleteSel}>
                    Delete
                  </Button>
                </div>
              ) : null}
            </div>
          ) : (
            <ul className={s.tips}>
              <li>Click a pin, then another pin, to wire them. Click empty space on the way to add bends.</li>
              <li>Drag parts to move. R rotates, Del deletes, Ctrl+D duplicates, Ctrl+Z undoes.</li>
              <li>Scroll to zoom, drag empty space to pan, F to fit.</li>
              <li>PCB view shows the same design as a shield board: footprints, copper traces and outline.</li>
            </ul>
          )}
        </aside>

        {/* ── canvas ── */}
        <div ref={wrapRef} className={s.canvas} data-view={view} data-wiring={wiring ? '' : undefined} onDragOver={(e) => e.preventDefault()} onDrop={onDrop}>
          <svg
            ref={svgRef}
            className={s.svg}
            viewBox={`${cam.x} ${cam.y} ${size.w / cam.scale} ${size.h / cam.scale}`}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onDoubleClick={onDoubleClick}
            onContextMenu={(e) => e.preventDefault()}
          >
            <defs>
              <filter id="glow" x="-100%" y="-100%" width="300%" height="300%">
                <feGaussianBlur stdDeviation="7" />
              </filter>
              <pattern id="dots" width={G} height={G} patternUnits="userSpaceOnUse">
                <circle cx={0} cy={0} r={1.2} fill="var(--mat-dot)" />
              </pattern>
            </defs>
            {view === 'circuit' ? <rect x={cam.x} y={cam.y} width={size.w / cam.scale} height={size.h / cam.scale} fill="url(#dots)" pointerEvents="none" /> : null}

            {outline ? (
              <g pointerEvents="none">
                <rect x={outline.x * G} y={outline.y * G} width={outline.w * G} height={outline.h * G} rx={12} fill="#17583a" stroke="#e5c94a" strokeWidth={2} />
                <text x={outline.x * G} y={outline.y * G - 10} fill="#e5c94a" fontSize={14} fontFamily="var(--font-mono)">
                  {(outline.w * GRID_MM).toFixed(1)} × {(outline.h * GRID_MM).toFixed(1)} mm · 2 layers
                </text>
              </g>
            ) : null}

            {/* parts below wires in the circuit view, above traces' layer on the PCB */}
            {view === 'pcb' ? design.wires.map((w) => <WireShape key={w.id} d={design} w={w} view={view} selected={sel?.id === w.id} />) : null}
            {design.parts.map((p) => (
              <g key={p.id} transform={`translate(${p.x * G} ${p.y * G}) rotate(${p.rot})`} data-part={p.id} className={s.part}>
                <PartGraphic part={p} view={view} live={partLive(p)} />
                <PartHit part={p} />
              </g>
            ))}
            {view === 'circuit' ? design.wires.map((w) => <WireShape key={w.id} d={design} w={w} view={view} selected={sel?.id === w.id} />) : null}

            {/* captions */}
            {design.parts
              .filter((p) => p.type !== 'arduino' || view === 'pcb')
              .map((p) => {
                const b = partBox(p);
                return (
                  <text key={p.id} x={b.x0 * G} y={b.y0 * G - 6} className={s.caption} data-view={view} pointerEvents="none">
                    {partCaption(p, refs[p.id]!)}
                  </text>
                );
              })}

            {/* selection */}
            {selectedPart
              ? (() => {
                  const b = partBox(selectedPart);
                  return <rect x={b.x0 * G - 6} y={b.y0 * G - 6} width={(b.x1 - b.x0) * G + 12} height={(b.y1 - b.y0) * G + 12} className={s.selBox} pointerEvents="none" />;
                })()
              : null}
            {selectedWire && !running
              ? selectedWire.points.map((p, i) => <circle key={i} cx={p.x * G} cy={p.y * G} r={6} className={s.bend} data-bend={`${selectedWire.id}:${i}`} />)
              : null}

            {/* pins */}
            {!running
              ? design.parts.flatMap((p) =>
                  PARTS[p.type].pins.map((pin) => {
                    const at = pinWorld(p, pin.id);
                    const isFrom = wiring?.from.part === p.id && wiring.from.pin === pin.id;
                    return <circle key={`${p.id}:${pin.id}`} cx={at.x * G} cy={at.y * G} r={7} className={s.pin} data-pin={`${p.id}:${pin.id}`} data-from={isFrom || undefined} />;
                  }),
                )
              : null}

            {wiring ? <path d={wiringPath} className={s.wiring} pointerEvents="none" /> : null}
          </svg>

          {running ? (
            <div className={s.banner}>
              Simulating{design.parts.some((p) => p.type === 'button') ? ' · hold a button to press it' : ''}
              {design.parts.some((p) => p.type === 'pot') ? ' · drag or scroll a knob' : ''} · stop to edit
            </div>
          ) : wiring ? (
            <div className={s.banner}>Wiring from {refs[wiring.from.part]}.{pinLabel(partById.get(wiring.from.part)!, wiring.from.pin)} — click a pin to finish, empty space to bend, Esc to cancel</div>
          ) : null}
          {live?.ev.shorts.length ? <div className={s.shortBanner}>⚠ {live.ev.shorts[0]}</div> : null}
        </div>

        {/* ── right: code, checks, parts list ── */}
        <aside className={s.right}>
          <div className={s.tabs} role="tablist">
            <button role="tab" aria-selected={tab === 'code'} onClick={() => setTab('code')}>
              Code
            </button>
            <button role="tab" aria-selected={tab === 'checks'} onClick={() => setTab('checks')}>
              Checks {errors ? <Tag tone="bad">{errors}</Tag> : warnings ? <Tag tone="amber">{warnings}</Tag> : <Tag tone="ok">✓</Tag>}
            </button>
            <button role="tab" aria-selected={tab === 'parts'} onClick={() => setTab('parts')}>
              Parts list
            </button>
          </div>

          {tab === 'code' ? (
            <div className={s.codePane}>
              <CodeEditor value={design.code} onChange={(code) => apply({ ...designRef.current, code }, false)} />
              {simError ? <div className={s.simError}>{simError}</div> : null}
              <div className={s.serialHead}>
                <span>Serial monitor</span>
                <button className={s.link} onClick={() => setSerial('')}>
                  Clear
                </button>
              </div>
              <SerialOut text={serial} />
            </div>
          ) : tab === 'checks' ? (
            <div className={s.scroll}>
              {issues.filter((i) => i.level !== 'info').length === 0 ? (
                <p className={s.allGood}>
                  <IconCheck size={16} /> No problems found.
                </p>
              ) : null}
              <ul className={s.issues}>
                {issues.map((i, n) => (
                  <li key={n} data-level={i.level}>
                    <button onClick={() => selectIssue(i)} disabled={!i.target}>
                      <span className={s.lvl}>{i.level === 'error' ? 'Error' : i.level === 'warning' ? 'Warning' : 'Info'}</span>
                      {i.text}
                    </button>
                  </li>
                ))}
              </ul>
              <p className={s.hint}>
                Checks are re-run on every change: unconnected pins, LEDs without a resistor, short circuits, floating button inputs, crossing PCB traces and overlapping parts.
              </p>
            </div>
          ) : (
            <div className={s.scroll}>
              <table className={s.table}>
                <thead>
                  <tr>
                    <th>Qty</th>
                    <th>Item</th>
                    <th>Value</th>
                    <th>Refs</th>
                  </tr>
                </thead>
                <tbody>
                  {bom(design).map((r, i) => (
                    <tr key={i}>
                      <td>{r.refs.length}</td>
                      <td>{r.item}</td>
                      <td>{r.value}</td>
                      <td className={s.mono}>{r.refs.join(' ')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <h3 className={s.h}>Nets</h3>
              <pre className={s.netlist}>{netlistText(design, netlist).split('\n').slice(2).join('\n') || 'No connections yet.'}</pre>
              <div className={s.propActions}>
                <Button size="sm" onClick={exportBom}>
                  Download BOM (CSV)
                </Button>
                <Button size="sm" onClick={exportNetlist}>
                  Download netlist
                </Button>
              </div>
            </div>
          )}
        </aside>
      </div>

      <footer className={s.status}>
        <span>{hover || (sel ? (sel.kind === 'part' ? `${refs[sel.id]} selected` : 'Wire selected') : `${design.parts.length} parts · ${design.wires.length} wires`)}</span>
        <span>
          {Math.round(cam.scale * 100)}% · grid 2.54 mm · saved in this browser
        </span>
      </footer>
    </div>
  );
}

/* ───────────── small pieces ───────────── */

function wirePoints(d: Design, w: Wire): Point[] {
  const a = d.parts.find((p) => p.id === w.a.part);
  const b = d.parts.find((p) => p.id === w.b.part);
  if (!a || !b) return [];
  return [pinWorld(a, w.a.pin), ...w.points, pinWorld(b, w.b.pin)];
}

function distToSeg(p: Point, a: Point, b: Point) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const t = dx || dy ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy))) : 0;
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function WireShape({ d, w, view, selected }: { d: Design; w: Wire; view: View; selected: boolean }) {
  const pts = wirePoints(d, w);
  if (pts.length < 2) return null;
  const path = pts.map((p, i) => `${i ? 'L' : 'M'} ${p.x * G} ${p.y * G}`).join(' ');
  if (view === 'pcb') {
    const color = w.layer === 'top' ? '#c8793a' : '#4d86d6';
    return (
      <g data-wire={w.id} className={s.wireG}>
        <path d={path} stroke="transparent" strokeWidth={16} fill="none" />
        {selected ? <path d={path} stroke="#fff" strokeWidth={12} fill="none" strokeLinejoin="round" strokeLinecap="round" opacity={0.5} /> : null}
        <path d={path} stroke={color} strokeWidth={7} fill="none" strokeLinejoin="round" strokeLinecap="round" opacity={w.layer === 'top' ? 0.95 : 0.75} />
      </g>
    );
  }
  return (
    <g data-wire={w.id} className={s.wireG}>
      <path d={path} stroke="transparent" strokeWidth={14} fill="none" />
      {selected ? <path d={path} stroke="var(--accent-text)" strokeWidth={10} fill="none" strokeLinejoin="round" strokeLinecap="round" opacity={0.55} /> : null}
      <path d={path} stroke="rgba(0,0,0,0.35)" strokeWidth={6} fill="none" strokeLinejoin="round" strokeLinecap="round" />
      <path d={path} stroke={w.color} strokeWidth={4} fill="none" strokeLinejoin="round" strokeLinecap="round" />
    </g>
  );
}

/** Invisible box that makes the whole part grabbable. */
function PartHit({ part }: { part: Part }) {
  const b = PARTS[part.type].box;
  return <rect x={b.x * G} y={b.y * G} width={b.w * G} height={b.h * G} fill="transparent" />;
}

function PartThumb({ type }: { type: PartType }) {
  const part: Part = { id: 't', type, x: 0, y: 0, rot: 0, props: { ...PARTS[type].defaults } };
  const b = PARTS[type].box;
  const pad = 0.4;
  return (
    <svg viewBox={`${(b.x - pad) * G} ${(b.y - pad) * G} ${(b.w + pad * 2) * G} ${(b.h + pad * 2) * G}`} className={s.thumb} aria-hidden="true">
      <PartGraphic part={part} view="circuit" />
    </svg>
  );
}

function CodeEditor({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const lines = value.split('\n').length;
  const gutter = useRef<HTMLDivElement>(null);
  return (
    <div className={s.code}>
      <div ref={gutter} className={s.gutter} aria-hidden="true">
        {Array.from({ length: lines }, (_, i) => (
          <div key={i}>{i + 1}</div>
        ))}
      </div>
      <textarea
        spellCheck={false}
        value={value}
        aria-label="Arduino sketch"
        onScroll={(e) => {
          if (gutter.current) gutter.current.scrollTop = e.currentTarget.scrollTop;
        }}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Tab') {
            e.preventDefault();
            const t = e.currentTarget;
            const { selectionStart: a, selectionEnd: b } = t;
            const next = value.slice(0, a) + '  ' + value.slice(b);
            onChange(next);
            requestAnimationFrame(() => t.setSelectionRange(a + 2, a + 2));
          }
        }}
      />
    </div>
  );
}

function SerialOut({ text }: { text: string }) {
  const ref = useRef<HTMLPreElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.scrollTop = ref.current.scrollHeight;
  }, [text]);
  return (
    <pre ref={ref} className={s.serial}>
      {text || 'Serial.print output appears here while simulating.'}
    </pre>
  );
}

export function BrandMark({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect x="3" y="3" width="26" height="26" rx="5" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M9 10h6v6h8M9 22h5l4-6" fill="none" stroke="var(--accent-text)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="9" cy="10" r="2.2" fill="var(--accent-text)" />
      <circle cx="23" cy="16" r="2.2" fill="var(--accent-text)" />
      <circle cx="9" cy="22" r="2.2" fill="var(--accent-text)" />
    </svg>
  );
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'design';
