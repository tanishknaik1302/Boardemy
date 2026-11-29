/**
 * The panels around the 3D stage: top bar, shape library, inspector, lesson card and export.
 * The markup lives in template.html; this file fills it and wires it to the editor.
 */
import type { Axis, Editor } from './editor';
import { $, closeDialog, confetti, copyText, h, showDialog, toast as showToast } from './dialogs';
import { shapeEngineSettled } from './engine';
import { BEDS, exportForPrint, printParts, printReport, stlAscii, type PrintFormat } from './exporter';

const KEY_PRINT = 'boardemy3d-shapes:print';
import { textAspect } from './geometry';
import { LESSONS, type LessonRunner } from './lessons';
import { isTutorial } from './tutorials';
import { KEY_DONE, kv } from './store';
import { renderDesignThumb, renderTileThumbs, type TileSpec } from './thumbs';
import { KIND_LABEL, PALETTE, type Shape, type ShapeKind } from './types';

export interface PanelUi {
  toast(msg: string): void;
  confirm(msg: string, ok: string): Promise<boolean>;
  goHome(): void;
  /** Open a fresh design for the lesson (used when the current design is not empty). */
  startLesson(id: string): void;
}
export interface PanelsApi {
  /** Re-read the current lesson and redraw its card (call after LessonRunner.start / stop). */
  refreshLesson(): void;
}

const BASIC: ShapeKind[] = ['box', 'cylinder', 'sphere', 'roof', 'cone', 'pyramid', 'wedge', 'torus', 'tube', 'halfsphere', 'star', 'heart', 'text'];
const HOLES: { kind: ShapeKind; label: string }[] = [
  { kind: 'box', label: 'Box hole' },
  { kind: 'cylinder', label: 'Round hole' },
];
const tileKey = (kind: ShapeKind, hole: boolean) => (hole ? `hole-${kind}` : kind);
const num = (n: number) => String(Math.round(n * 100) / 100);

export function mountPanels(ed: Editor, lessons: LessonRunner, ui: PanelUi): PanelsApi {
  const root = document.getElementById('screen-shapes')!;
  const act = (name: string) => root.querySelector<HTMLButtonElement>(`[data-sact="${name}"]`);

  /* ───────── top bar ───────── */
  const bind = (name: string, fn: () => void) => act(name)?.addEventListener('click', fn);
  bind('undo', () => ed.actions.undo());
  bind('redo', () => ed.actions.redo());
  bind('copy', () => ed.actions.copy());
  bind('paste', () => ed.actions.paste());
  bind('duplicate', () => ed.actions.duplicate());
  bind('delete', () => ed.actions.remove());
  bind('group', () => ed.actions.group());
  bind('ungroup', () => ed.actions.ungroup());
  bind('drop', () => ed.actions.drop());
  bind('v-home', () => ed.views.home());
  bind('v-fit', () => ed.views.fit());
  bind('v-top', () => ed.views.top());
  bind('v-front', () => ed.views.front());
  bind('v-side', () => ed.views.side());
  bind('v-in', () => ed.views.zoom(0.75));
  bind('v-out', () => ed.views.zoom(1.33));
  bind('export', () => void doExport());
  bind('lessons', () => void pickLesson());

  const nameInput = $<HTMLInputElement>('#s-name');
  let nameTimer = 0;
  nameInput.addEventListener('input', () => {
    clearTimeout(nameTimer);
    nameTimer = window.setTimeout(() => ed.rename(nameInput.value.trim() || 'My design'), 300);
  });
  nameInput.addEventListener('blur', () => {
    if (!nameInput.value.trim()) nameInput.value = ed.doc.name;
  });

  const snapSel = $<HTMLSelectElement>('#s-snap');
  const SNAPS = [0, 0.5, 1, 2, 5, 10];
  snapSel.replaceChildren(...SNAPS.map((v) => h('option', { value: String(v) }, v === 0 ? 'Snap: off' : `Snap: ${v} mm`)));
  snapSel.value = String(SNAPS.includes(ed.snap) ? ed.snap : 1);
  snapSel.addEventListener('change', () => {
    ed.setSnap(Number(snapSel.value));
    structureKey = ''; // step sizes of the number boxes follow the grid
    renderInspector();
  });

  function refreshBar() {
    const has = ed.selection.size > 0;
    const sel = ed.selected();
    const set = (name: string, on: boolean) => {
      const b = act(name);
      if (b) b.disabled = !on;
    };
    set('undo', ed.history.canUndo);
    set('redo', ed.history.canRedo);
    set('copy', has);
    set('duplicate', has);
    set('delete', has);
    set('drop', has);
    set('group', sel.length > 1);
    set('ungroup', sel.some((s) => s.kind === 'group'));
    if (document.activeElement !== nameInput) nameInput.value = ed.doc.name;
    $('#s-empty').hidden = ed.doc.shapes.length > 0;
  }

  /* ───────── export ───────── */
  async function doExport() {
    try {
      // the print solids come from Manifold: if it is still loading, wait for it (or its fallback)
      await shapeEngineSettled(() => ui.toast('Getting the shape tools ready…'));
      await doExportInner();
    } catch (err) {
      console.error(err);
      const why = err instanceof Error ? err.message.slice(0, 80) : 'unknown problem';
      ui.toast(`Could not make the 3D-printer file: ${why}`);
    }
  }
  async function doExportInner() {
    const picked = ed.selected();
    const pref = kv.get<{ bed?: string; format?: PrintFormat; place?: boolean }>(KEY_PRINT, {});
    let which: 'all' | 'picked' = picked.some((s) => !s.hole) ? 'picked' : 'all';
    let format: PrintFormat = pref.format ?? 'stl';
    let bed = BEDS.find((b) => b.id === pref.bed) ?? BEDS[1]!;
    let place = pref.place ?? true;
    const shapesFor = () => (which === 'picked' ? picked : ed.doc.shapes);

    const radio = (name: string, value: string, label: string, note: string, checked: boolean, disabled = false) => {
      const input = h('input', { type: 'radio', name, value }) as HTMLInputElement;
      input.checked = checked;
      input.disabled = disabled;
      return h('label', { class: `choice${disabled ? ' off' : ''}` }, input, h('span', {}, h('b', {}, label), h('small', {}, note)));
    };
    const whatRow = h('fieldset', { class: 'print-set' }, h('legend', {}, 'What to print'),
      radio('p-what', 'all', 'The whole design', ((n) => `${n} solid ${n === 1 ? 'shape' : 'shapes'}`)(ed.doc.shapes.filter((s) => !s.hole).length), which === 'all'),
      radio('p-what', 'picked', 'Only the shapes I picked', picked.length ? `${picked.length} picked` : 'Pick shapes first', which === 'picked', !picked.some((s) => !s.hole)));
    const formatRow = h('fieldset', { class: 'print-set' }, h('legend', {}, 'File type'),
      radio('p-format', 'stl', 'STL', 'Opens in every slicer. Shape only.', format === 'stl'),
      radio('p-format', '3mf', '3MF', 'Also keeps the colours. Bambu Studio, PrusaSlicer, Cura, OrcaSlicer.', format === '3mf'),
      radio('p-format', 'both', 'Both', 'A ZIP with the 3MF and the STL.', format === 'both'));
    const bedSel = h('select', { id: 'p-bed', 'aria-label': 'Your printer' }) as HTMLSelectElement;
    for (const b of BEDS) bedSel.append(h('option', { value: b.id }, b.label));
    bedSel.value = bed.id;
    const placeBox = h('input', { type: 'checkbox', id: 'p-place' }) as HTMLInputElement;
    placeBox.checked = place;
    const printerRow = h('fieldset', { class: 'print-set' }, h('legend', {}, 'Your printer'), bedSel,
      h('label', { class: 'check' }, placeBox, h('span', {}, 'Lay it flat in the middle of the printer bed')));
    const checkList = h('ul', { class: 'print-checks', 'aria-live': 'polite' });
    const sizeLine = h('p', { class: 'print-size' });

    const refresh = () => {
      const r = printReport(shapesFor(), bed);
      sizeLine.textContent = r.triangles ? `Size ${r.size.x.toFixed(1)} × ${r.size.y.toFixed(1)} × ${r.size.z.toFixed(1)} mm (width × depth × height) · ${r.triangles.toLocaleString()} triangles` : '';
      checkList.replaceChildren(...r.checks.map((c) => h('li', { 'data-level': c.level }, h('span', { class: 'mark', 'aria-hidden': 'true' }, c.level === 'ok' ? '✓' : c.level === 'warn' ? '!' : '✕'), h('span', {}, c.text))));
      const go = document.querySelector<HTMLButtonElement>('#s-dialog .dlg-actions .primary');
      if (go) go.disabled = r.triangles === 0;
    };
    const body = h('div', { class: 'print-form' }, whatRow, formatRow, printerRow, h('h3', { class: 'h' }, 'Print check'), sizeLine, checkList);
    body.addEventListener('change', (e) => {
      const t = e.target as HTMLInputElement;
      if (t.name === 'p-what') which = t.value as typeof which;
      else if (t.name === 'p-format') format = t.value as PrintFormat;
      else if (t.id === 'p-bed') bed = BEDS.find((b) => b.id === bedSel.value) ?? bed;
      else if (t.id === 'p-place') place = placeBox.checked;
      refresh();
    });
    const p = showDialog({ title: 'Print your design', body, className: 'print-dlg', actions: [{ label: 'Cancel', value: 'cancel' }, { label: 'Download print file', value: 'go', primary: true }] });
    refresh();
    if ((await p) !== 'go') return;
    kv.set(KEY_PRINT, { bed: bed.id, format, place });

    const res = await exportForPrint(shapesFor(), ed.doc.name, { format, bed, placeOnBed: place });
    const msg: Record<string, string> = {
      zip: 'Saved! Unzip it, then open the .3mf or .stl in your slicer. "How to print.txt" inside shows the steps.',
      file: format === 'stl' ? 'Saved! Open the .stl in your slicer to print it.' : format === '3mf' ? 'Saved! Open the .3mf in your slicer to print it in colour.' : 'Saved! Unzip it and open the .3mf or .stl in your slicer.',
      declined: 'Export cancelled.',
      empty: 'Add a solid shape first. Holes are only for cutting, so they are not printed.',
    };
    if (res !== 'fallback') return ui.toast(msg[res] ?? 'Done.');
    const ta = h('textarea', { class: 'stl-text', readonly: 'true', 'aria-label': 'STL file text', spellcheck: 'false' });
    const text = stlAscii(printParts(shapesFor(), place ? bed : undefined), ed.doc.name);
    ta.value = text;
    const copyBody = h('div', { class: 'stack' }, h('p', { class: 'hint' }, 'This page cannot save files here, so copy the text below into a file called design.stl. Your 3D printer slicer can open it.'), ta);
    const shown = showDialog({ title: 'Your 3D model is ready', body: copyBody, actions: [{ label: 'Copy the text', value: 'copy', primary: true }, { label: 'Close', value: 'cancel' }] });
    ta.focus();
    ta.select();
    const v = await shown;
    if (v === 'copy') ui.toast((await copyText(text, ta)) ? 'Copied! Paste it into a text file and save it as design.stl.' : 'Select all the text and copy it.');
  }

  /* ───────── library ───────── */
  const lib = $('#s-library');
  const tiles: { img: HTMLImageElement; key: string }[] = [];
  let ghost: HTMLElement | null = null;

  function tile(kind: ShapeKind, hole: boolean, label: string): HTMLElement {
    const img = h('img', { alt: '', draggable: 'false', width: '56', height: '56' });
    tiles.push({ img, key: tileKey(kind, hole) });
    const b = h('button', { class: `tile${hole ? ' hole' : ''}`, type: 'button', title: `Add a ${label.toLowerCase()}` }, h('span', { class: 'tile-pic' }, img), h('span', { class: 'tile-name' }, label));
    let start: { x: number; y: number; id: number } | null = null;
    let dragged = false;
    let swallow = false;
    b.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      start = { x: e.clientX, y: e.clientY, id: e.pointerId };
      dragged = false;
    });
    b.addEventListener('pointermove', (e) => {
      if (!start || e.pointerId !== start.id) return;
      if (!dragged && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 6) {
        dragged = true;
        b.setPointerCapture(e.pointerId);
        ghost = img.cloneNode() as HTMLElement;
        ghost.className = 'ghost';
        document.body.append(ghost);
      }
      if (ghost) {
        ghost.style.transform = `translate(${e.clientX - 28}px, ${e.clientY - 28}px)`;
        const over = ed.pointAt(e.clientX, e.clientY) !== null;
        ghost.classList.toggle('over', over);
      }
    });
    const finish = (e: PointerEvent, drop: boolean) => {
      if (!start) return;
      const was = dragged;
      start = null;
      dragged = false;
      ghost?.remove();
      ghost = null;
      if (was) {
        swallow = true;
        setTimeout(() => (swallow = false), 0);
        const p = drop ? ed.pointAt(e.clientX, e.clientY) : null;
        if (p) ed.add(kind, { x: p.x, z: p.z, y: p.y }, { hole });
        else if (drop) ui.toast('Drop it on the blue grid to place it.');
      }
    };
    b.addEventListener('pointerup', (e) => finish(e, true));
    b.addEventListener('pointercancel', (e) => finish(e, false));
    b.addEventListener('click', () => {
      if (swallow) return;
      ed.add(kind, undefined, { hole });
      // On phones the library sits below the 3D view: bring the new shape into sight.
      if (window.matchMedia('(max-width: 900px)').matches) $('#s-stage').scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    });
    return b;
  }

  lib.replaceChildren(
    h('h2', { class: 'h' }, 'Basic shapes'),
    h('p', { class: 'hint' }, 'Click to add, or drag one onto the grid.'),
    h('div', { class: 'tiles' }, ...BASIC.map((k) => tile(k, false, KIND_LABEL[k]))),
    h('h2', { class: 'h' }, 'Holes'),
    h('p', { class: 'hint' }, 'A hole cuts away whatever it overlaps when you press Group.'),
    h('div', { class: 'tiles' }, ...HOLES.map((x) => tile(x.kind, true, x.label))),
  );

  function paintTiles() {
    const specs: TileSpec[] = tiles.map((t) => ({ key: t.key, kind: t.key.replace('hole-', '') as ShapeKind, hole: t.key.startsWith('hole-') }));
    const urls = renderTileThumbs(specs);
    for (const t of tiles) {
      const u = urls[t.key];
      if (u) t.img.src = u;
      else t.img.removeAttribute('src');
    }
  }
  paintTiles();
  new MutationObserver(paintTiles).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', paintTiles);

  /* ───────── inspector ───────── */
  const body = $('#s-insp-body');
  const inspector = $('#s-inspector');
  const toggle = $<HTMLButtonElement>('#s-insp-toggle');
  toggle.addEventListener('click', () => {
    const collapsed = inspector.classList.toggle('collapsed');
    toggle.setAttribute('aria-expanded', String(!collapsed));
    toggle.textContent = collapsed ? 'Show' : 'Hide';
  });

  let structureKey = '';
  let updaters: (() => void)[] = [];

  function field(label: string, unit: string, get: (s: Shape) => number, set: (s: Shape, v: number) => Partial<Shape>, opts: { min?: number; max?: number; step?: number; wrap?: boolean } = {}): HTMLElement {
    const id = ed.selected()[0]!.id;
    const input = h('input', { type: 'number', step: String(opts.step ?? (ed.snap > 0 ? ed.snap : 0.1)), inputmode: 'decimal', 'aria-label': `${label} in ${unit}` }) as HTMLInputElement;
    const upd = () => {
      const s = ed.doc.shapes.find((x) => x.id === id);
      if (s && document.activeElement !== input) input.value = num(get(s));
    };
    updaters.push(upd);
    upd();
    input.addEventListener('change', () => {
      const s = ed.doc.shapes.find((x) => x.id === id);
      let v = parseFloat(input.value);
      if (!s || !Number.isFinite(v)) return upd();
      if (opts.wrap) v %= 360; // keeps turns inside (-360, 360)
      if (opts.min !== undefined) v = Math.max(opts.min, v);
      if (opts.max !== undefined) v = Math.min(opts.max, v);
      ed.update(id, set(s, v));
      input.value = num(v);
    });
    return h('label', { class: 'fld' }, h('span', {}, label), input, h('em', {}, unit));
  }

  const vecSet = (key: 'size' | 'pos' | 'rot', axis: Axis) => (s: Shape, v: number): Partial<Shape> => ({ [key]: { ...s[key], [axis]: v } }) as Partial<Shape>;

  function slider(label: string, min: number, max: number, step: number, get: (s: Shape) => number, set: (s: Shape, v: number) => Partial<Shape>, fmt = (v: number) => String(v)): HTMLElement {
    const id = ed.selected()[0]!.id;
    const input = h('input', { type: 'range', min: String(min), max: String(max), step: String(step), 'aria-label': label }) as HTMLInputElement;
    const out = h('output', {});
    const upd = () => {
      const s = ed.doc.shapes.find((x) => x.id === id);
      if (s && document.activeElement !== input) {
        input.value = String(get(s));
        out.textContent = fmt(get(s));
      }
    };
    updaters.push(upd);
    upd();
    input.addEventListener('input', () => (out.textContent = fmt(Number(input.value))));
    input.addEventListener('change', () => {
      const s = ed.doc.shapes.find((x) => x.id === id);
      if (s) ed.update(id, set(s, Number(input.value)));
    });
    return h('label', { class: 'fld wide' }, h('span', {}, label), input, out);
  }

  function section(title: string, ...kids: (HTMLElement | null)[]): HTMLElement {
    return h('section', { class: 'insp-sec' }, h('h3', { class: 'h' }, title), ...kids);
  }

  const COLOUR_NAMES: Record<string, string> = {
    '#e8453c': 'Red', '#f39c34': 'Orange', '#f7d23e': 'Yellow', '#5bba47': 'Green', '#2fb5a5': 'Teal', '#3c8de0': 'Blue',
    '#8e5cc8': 'Purple', '#ee6fa8': 'Pink', '#f2f2f2': 'White', '#8b939b': 'Grey', '#2b2f33': 'Black', '#8b5a36': 'Brown',
  };

  function swatches(sel: Shape[]): HTMLElement {
    const row = h('div', { class: 'swatches', role: 'group', 'aria-label': 'Colour' });
    for (const c of PALETTE) {
      const b = h('button', { class: 'swatch', type: 'button', style: `background:${c}`, 'aria-label': COLOUR_NAMES[c] ?? c, title: COLOUR_NAMES[c] ?? c, 'aria-pressed': String(sel.every((s) => s.color.toLowerCase() === c)) });
      b.addEventListener('click', () => {
        const ids = new Set(sel.map((s) => s.id));
        const next = structuredClone(ed.doc);
        for (const s of next.shapes) if (ids.has(s.id)) s.color = c;
        ed.commit(next);
      });
      row.append(b);
    }
    return row;
  }

  function alignGrid(): HTMLElement {
    const rows: { axis: Axis; names: [string, string, string]; label: string }[] = [
      { axis: 'x', label: 'Left-right', names: ['Left', 'Middle', 'Right'] },
      { axis: 'z', label: 'Back-front', names: ['Back', 'Middle', 'Front'] },
      { axis: 'y', label: 'Down-up', names: ['Bottom', 'Middle', 'Top'] },
    ];
    const grid = h('div', { class: 'align' });
    for (const r of rows) {
      grid.append(h('span', { class: 'align-l' }, r.label));
      (['min', 'mid', 'max'] as const).forEach((mode, i) => {
        const b = h('button', { class: 'btn small', type: 'button', title: `Line up ${r.label.toLowerCase()}: ${r.names[i]}`, 'aria-label': `Line up ${r.label.toLowerCase()}: ${r.names[i]}` }, r.names[i]!);
        b.addEventListener('click', () => ed.actions.align(r.axis, mode));
        grid.append(b);
      });
    }
    return grid;
  }

  function mirrorRow(): HTMLElement {
    const row = h('div', { class: 'actions' });
    for (const [axis, label] of [['x', 'Flip left-right'], ['z', 'Flip back-front'], ['y', 'Flip upside down']] as const) {
      const b = h('button', { class: 'btn small', type: 'button' }, label);
      b.addEventListener('click', () => ed.actions.mirror(axis));
      row.append(b);
    }
    return row;
  }

  function renderInspector() {
    const sel = ed.selected();
    const key = `${sel.map((s) => `${s.id}${s.kind}${s.hole}${s.color}${s.multicolor ?? ''}${(s.params.colors ?? []).length}`).join(',')}|${ed.snap}`;
    if (key === structureKey) {
      updaters.forEach((u) => u());
      return;
    }
    structureKey = key;
    updaters = [];
    if (sel.length === 0) {
      body.replaceChildren(h('p', { class: 'insp-empty' }, 'Pick a shape from the Shapes list, or drag one onto the workplane.'));
      $('#s-insp-title').textContent = 'Nothing picked yet';
      return;
    }
    const one = sel.length === 1 ? sel[0]! : null;
    $('#s-insp-title').textContent = one ? (one.hole ? `${KIND_LABEL[one.kind]} (hole)` : KIND_LABEL[one.kind]) : `${sel.length} shapes picked`;
    const kids: HTMLElement[] = [];

    const holeBtn = h('button', { class: 'switch', type: 'button', role: 'switch', 'aria-label': 'Make it a hole', 'aria-checked': String(sel.every((s) => s.hole)) }, h('span', { class: 'knob' }), h('span', {}, 'Hole'));
    holeBtn.addEventListener('click', () => ed.actions.toggleHole());
    const allHole = sel.every((s) => s.hole);
    kids.push(section('Look', allHole ? h('p', { class: 'hint' }, 'Holes are grey and see-through. Group a hole with a solid to cut it out.') : swatches(sel), holeBtn));

    if (one) {
      const p: HTMLElement[] = [];
      if (one.kind === 'cylinder' || one.kind === 'cone') p.push(slider('Sides', 3, 64, 1, (s) => s.params.sides ?? 32, (s, v) => ({ params: { ...s.params, sides: v } }), (v) => (v >= 64 ? '64 (smooth)' : String(v))));
      if (one.kind === 'star') p.push(slider('Points', 3, 12, 1, (s) => s.params.points ?? 5, (s, v) => ({ params: { ...s.params, points: v } })));
      if (one.kind === 'tube') p.push(slider('Wall', 0.1, 0.8, 0.05, (s) => s.params.wall ?? 0.3, (s, v) => ({ params: { ...s.params, wall: v } }), (v) => `${Math.round(v * 100)}%`));
      if (one.kind === 'torus') p.push(slider('Thickness', 0.1, 0.5, 0.05, (s) => s.params.thickness ?? 0.25, (s, v) => ({ params: { ...s.params, thickness: v } }), (v) => `${Math.round(v * 100)}%`));
      if (one.kind === 'text') {
        const input = h('input', { type: 'text', maxlength: '24', 'aria-label': 'Words', spellcheck: 'false' }) as HTMLInputElement;
        input.value = one.params.text ?? 'Hi';
        let t = 0;
        input.addEventListener('input', () => {
          clearTimeout(t);
          t = window.setTimeout(() => {
            const s = ed.doc.shapes.find((x) => x.id === one.id);
            if (!s) return;
            const text = input.value.trim() ? input.value : 'Hi';
            ed.update(s.id, { params: { ...s.params, text }, size: { ...s.size, x: Math.min(160, Math.round(s.size.z * textAspect(text) * 10) / 10) } });
          }, 350);
        });
        p.push(h('label', { class: 'fld wide' }, h('span', {}, 'Words'), input));
      }
      if (one.kind === 'group') {
        if ((one.params.colors?.length ?? 0) > 1) {
          const cb = h('input', { type: 'checkbox' }) as HTMLInputElement;
          cb.checked = !!one.multicolor;
          cb.addEventListener('change', () => ed.update(one.id, { multicolor: cb.checked }));
          p.push(h('label', { class: 'check' }, cb, h('span', {}, 'Keep each part its own colour')));
        }
        const un = h('button', { class: 'btn small', type: 'button' }, 'Ungroup');
        un.addEventListener('click', () => ed.actions.ungroup());
        p.push(un);
      }
      if (p.length) kids.push(section('Shape', ...p));
      kids.push(
        section(
          'Size (mm)',
          h('div', { class: 'flds' }, field('W', 'mm', (s) => s.size.x, vecSet('size', 'x'), { min: 0.1, max: 1000 }), field('D', 'mm', (s) => s.size.z, vecSet('size', 'z'), { min: 0.1, max: 1000 }), field('H', 'mm', (s) => s.size.y, vecSet('size', 'y'), { min: 0.1, max: 1000 }), field('Lift', 'mm', (s) => s.pos.y, vecSet('pos', 'y'), { min: -500, max: 1000 })),
        ),
        section('Turn (degrees)', h('div', { class: 'flds' }, field('X', '°', (s) => s.rot.x, vecSet('rot', 'x'), { step: 15, wrap: true }), field('Y', '°', (s) => s.rot.y, vecSet('rot', 'y'), { step: 15, wrap: true }), field('Z', '°', (s) => s.rot.z, vecSet('rot', 'z'), { step: 15, wrap: true }))),
      );
    } else {
      kids.push(section('Line up', alignGrid()));
    }
    kids.push(section('Flip', mirrorRow()));
    body.replaceChildren(...kids);
  }

  /* ───────── lessons ───────── */
  const card = $('#s-lesson');
  const doneIds = () => kv.get<string[]>(KEY_DONE, []);
  let hintOpen = false;
  let shownStep = -1;

  function refreshLesson() {
    const l = lessons.current;
    if (!l) {
      card.hidden = true;
      return;
    }
    const st = lessons.evaluate(ed.doc);
    if (st.stepIndex !== shownStep) {
      hintOpen = false;
      shownStep = st.stepIndex;
    }
    card.hidden = false;
    const list = h('ol', { class: 'steps' });
    l.steps.forEach((s, i) => {
      const done = st.doneFlags[i] === true;
      const cur = i === st.stepIndex;
      const li = h('li', { class: `${done ? 'done' : ''} ${cur ? 'current' : ''}`.trim() }, h('span', { class: 'tick', 'aria-hidden': 'true' }), h('span', { class: 'step-text' }, s.text));
      if (done) li.append(h('span', { class: 'sr' }, ' (done)'));
      if (cur) {
        const more = h('button', { class: 'link', type: 'button', 'aria-expanded': String(hintOpen) }, hintOpen ? 'Hide the hint' : 'Show me how');
        more.addEventListener('click', () => {
          hintOpen = !hintOpen;
          refreshLesson();
        });
        li.append(more);
        if (hintOpen) li.append(h('div', { class: 'hintbox' }, s.hint));
        if (isTutorial(l)) {
          const show = h('button', { class: 'link', type: 'button' }, 'Show me this step');
          show.addEventListener('click', () => {
            const stage = l.stages()[i];
            if (!stage) return;
            ed.commit({ ...ed.doc, shapes: stage });
            ed.select([]);
            ui.toast(`Built up to step ${i + 1}. Press Undo (Ctrl+Z) to get your own version back.`);
          });
          li.append(show);
        }
      }
      list.append(li);
    });
    const close = h('button', { class: 'x', type: 'button', 'aria-label': 'Close lesson' }, '×');
    close.addEventListener('click', () => {
      lessons.stop();
      refreshLesson();
    });
    const head = h('div', { class: 'lesson-head' }, h('div', {}, h('span', { class: 'tag' }, isTutorial(l) ? `Tutorial · ${l.level}` : 'Lesson'), h('h2', {}, l.title)), close);
    const goal: HTMLElement[] = [];
    if (isTutorial(l)) {
      const stages = l.stages();
      const pic = renderDesignThumb(l.id, stages[stages.length - 1] ?? [], 300, 170);
      if (pic) goal.push(h('figure', { class: 'goal' }, h('img', { src: pic, alt: `The finished ${l.title.toLowerCase()}`, width: '300', height: '170' }), h('figcaption', {}, 'What you are building')));
    }
    const prog = h('div', { class: 'bar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(l.steps.length), 'aria-valuenow': String(st.doneFlags.filter(Boolean).length) }, h('i', { style: `width:${(st.doneFlags.filter(Boolean).length / l.steps.length) * 100}%` }));
    card.replaceChildren(head, ...goal, prog, list);
    card.classList.toggle('finished', st.finished);
  }

  lessons.onDone = (l) => {
    const done = new Set(doneIds());
    done.add(l.id);
    kv.set(KEY_DONE, [...done]);
    const shown = showDialog({
      title: `You finished "${l.title}"!`,
      body: 'Nice building. Your design is saved, so you can come back to it any time.',
      className: 'celebrate',
      actions: [{ label: 'Keep building', value: 'stay' }, { label: 'Back to Home', value: 'home', primary: true }],
    });
    const dlgEl = document.getElementById('s-dialog');
    if (dlgEl) confetti(dlgEl);
    void shown.then((v) => {
      if (v === 'home') ui.goHome();
    });
  };

  async function pickLesson() {
    const done = new Set(doneIds());
    const list = h('div', { class: 'lesson-pick' });
    let chosen = '';
    for (const l of LESSONS) {
      const b = h('button', { class: 'pick', type: 'button' }, h('b', {}, l.title + (done.has(l.id) ? '  (done)' : '')), h('span', {}, l.blurb));
      b.addEventListener('click', () => {
        chosen = l.id;
        closeDialog('pick');
      });
      list.append(b);
    }
    await showDialog({ title: 'Pick a lesson', body: list, actions: [{ label: 'Close', value: 'cancel' }] });
    if (chosen) {
      if (ed.doc.shapes.length > 0) return ui.startLesson(chosen);
      lessons.start(chosen);
      shownStep = -1;
      refreshLesson();
    }
  }

  /* ───────── wiring ───────── */
  ed.on('toast', (m) => showToast(String(m)));
  const refreshAll = () => {
    refreshBar();
    renderInspector();
    refreshLesson();
  };
  ed.on('selection', () => {
    refreshBar();
    renderInspector();
  });
  ed.on('change', refreshAll);
  ed.on('history', refreshBar);
  refreshAll();

  return { refreshLesson: () => { shownStep = -1; structureKey = ''; refreshAll(); } };
}
