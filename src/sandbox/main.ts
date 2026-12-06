/**
 * SANDBOX: the BOARDEMY 3D designer as a free sandbox, plus a Blocks panel (Google Blockly) that builds
 * designs from code-like blocks, and 3D tutorials (BOARDEMY's Rocket ship and Birdhouse plus the sandbox's own) one click away.
 * Everything 3D is reused as it is: createEditor, mountPanels, LessonRunner, the Manifold shape engine.
 */
import { closeDialog, confirmDialog, h, showDialog, toast } from '../shapes/dialogs';
import { createEditor } from '../shapes/editor';
import { shapeEngineSettled, shapeEngineState, startShapeEngine } from '../shapes/engine';
import { LessonRunner } from '../shapes/lessons';
import { mountPanels } from '../shapes/panels';
import { kv, lastDocId, listDocs, loadDoc, newDoc } from '../shapes/store';
import { TUTORIALS } from '../shapes/tutorials';
import { mountBlocks } from './blocks';
import { EXAMPLES } from './examples';
import { renderDesignThumb } from '../shapes/thumbs';
import { openSimulation } from './simulate';
import { SANDBOX_TUTORIALS } from './tutorials';

/** BOARDEMY's tutorials first, then the sandbox-only ones. */
const ALL_TUTORIALS = [...TUTORIALS, ...SANDBOX_TUTORIALS];

// The white-and-blue look (see template.html), light or dark. Set before the editor reads its colours.
// A saved choice wins; otherwise the page follows the computer's light/dark setting.
const KEY_THEME = 'sandbox:theme';
const root = document.documentElement;
root.classList.add('sb');
const savedTheme = kv.get<string>(KEY_THEME, '');
if (savedTheme === 'light' || savedTheme === 'dark') root.dataset.theme = savedTheme;
const isDark = () => root.dataset.theme === 'dark' || (root.dataset.theme !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);

// Manifold (the solid-maths engine, WebAssembly) starts loading straight away, in the background.
void startShapeEngine();

const lessons = new LessonRunner();
const editor = createEditor(document.getElementById('s-stage')!);
const panels = mountPanels(editor, lessons, {
  toast,
  confirm: confirmDialog,
  goHome: () => openDesign(),
  startLesson: (id) => openDesign(id),
});

/** Open a fresh design (for a tutorial / lesson when id is given), or the last saved one at start-up. */
function openDesign(lessonId?: string, resume = false) {
  const go = () => {
    const last = resume ? lastDocId() : null;
    const tut = ALL_TUTORIALS.find((t) => t.id === lessonId);
    const doc = (last && loadDoc(last)) || newDoc(tut ? tut.title : `Sandbox ${listDocs().length + 1}`);
    if (editor.doc.shapes.length > 0) editor.flush();
    try {
      editor.open(doc);
    } catch (err) {
      console.error(err);
      editor.open(newDoc('Sandbox'));
    }
    editor.show();
    lessons.stop();
    if (lessonId) {
      lessons.start(lessonId);
      // LessonRunner only knows BOARDEMY's lessons; a sandbox tutorial is handed to it directly
      if (!lessons.current && tut) lessons.current = tut;
    }
    panels.refreshLesson();
  };
  // a saved design may hold groups, which are rebuilt by the shape engine: wait for it first
  if (shapeEngineState() === 'loading') void shapeEngineSettled().then(go);
  else go();
}

/* ───────── top bar: brand, Shapes | Blocks, Tutorials, New ───────── */
const top = document.querySelector<HTMLElement>('#screen-shapes .s-top')!;
const body = document.querySelector<HTMLElement>('#screen-shapes .s-body')!;
document.getElementById('s-home')?.replaceWith(h('span', { class: 'sb-brand' }, 'SANDBOX'));

const segShapes = h('button', { type: 'button', 'aria-pressed': 'true' }, 'Shapes');
const segBlocks = h('button', { type: 'button', 'aria-pressed': 'false' }, 'Blocks');
const seg = h('div', { class: 'sb-seg', role: 'group', 'aria-label': 'Build with' }, segShapes, segBlocks);
const tutBtn = h('button', { class: 'btn', type: 'button' }, 'Tutorials');
const simBtn = h('button', { class: 'btn primary', type: 'button', title: 'Bring your design to life with real physics: drive it, push it, drop it on ramps, and see it from the top, front and side' }, '▶ Simulate');
const newBtn = h('button', { class: 'btn', type: 'button', title: 'Start a new empty design' }, 'New');
const themeBtn = h('button', { class: 'btn sb-theme', type: 'button' });
const exBtn = h('button', { class: 'btn', type: 'button', title: 'Open a ready-made design to simulate: a car, a rover, dominoes…' }, 'Examples');
top.querySelector('[data-sact="lessons"]')!.before(seg, newBtn, exBtn, tutBtn, simBtn);
// Assemble sits next to Group / Ungroup: Group makes one solid part, Assemble makes a machine of parts
const assembleBtn = h('button', { class: 'tool', type: 'button', title: 'Join the picked parts into an assembly: they move together in Simulate, and wheels still turn. Ungroup takes it apart.' }, 'Assemble');
top.querySelector('[data-sact="ungroup"]')?.after(assembleBtn);
top.querySelector('[data-sact="export"]')!.before(themeBtn);

/* ───────── light / dark ───────── */
function paintThemeBtn() {
  const dark = isDark();
  themeBtn.textContent = dark ? '☀ Light' : '☾ Dark';
  themeBtn.title = dark ? 'Switch to light mode' : 'Switch to dark mode';
  themeBtn.setAttribute('aria-pressed', String(dark));
}
themeBtn.addEventListener('click', () => {
  const next = isDark() ? 'light' : 'dark';
  root.dataset.theme = next; // the editor, shape tiles and Blockly all watch this attribute
  kv.set(KEY_THEME, next);
  paintThemeBtn();
});
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', paintThemeBtn);
paintThemeBtn();

/* ───────── blocks panel ───────── */
const blocksHost = h('aside', { id: 'sb-blocks', 'aria-label': 'Blocks' });
body.append(blocksHost);
let blocks: ReturnType<typeof mountBlocks> | null = null;

function setMode(mode: 'shapes' | 'blocks') {
  const on = mode === 'blocks';
  body.classList.toggle('blocks-on', on);
  segShapes.setAttribute('aria-pressed', String(!on));
  segBlocks.setAttribute('aria-pressed', String(on));
  if (on) {
    blocks ??= mountBlocks(blocksHost, editor);
    blocks.resize();
  }
}
segShapes.addEventListener('click', () => setMode('shapes'));
segBlocks.addEventListener('click', () => setMode('blocks'));

newBtn.addEventListener('click', async () => {
  if (editor.doc.shapes.length > 0 && !(await confirmDialog('Start a new empty design? This one stays saved.', 'New design'))) return;
  openDesign();
});

/* ───────── tutorials ───────── */
tutBtn.addEventListener('click', async () => {
  let chosen = '';
  const list = h('div', { class: 'lesson-pick' });
  for (const t of ALL_TUTORIALS) {
    const b = h('button', { class: 'pick', type: 'button' }, h('b', {}, `${t.title} · ${t.level}`), h('span', {}, t.blurb));
    b.addEventListener('click', () => {
      chosen = t.id;
      closeDialog('pick');
    });
    list.append(b);
  }
  await showDialog({ title: 'Pick a tutorial', body: list, actions: [{ label: 'Close', value: 'cancel' }] });
  if (!chosen) return;
  setMode('shapes');
  openDesign(chosen);
});

/* ───────── simulate: drive the design round a track ───────── */
let sim: { close(): void } | null = null;
function startSim(glue?: boolean) {
  if (sim) return;
  if (!editor.doc.shapes.some((s) => !s.hole)) return toast('Add some shapes first: a car, a robot, a block, anything. Round parts turned on their side become wheels.');
  editor.flush();
  editor.hide();
  let rebuilding = false;
  const opening = openSimulation(document.body, editor.doc.shapes, {
    glue,
    onRebuild: (g) => {
      rebuilding = true;
      sim = null;
      startSim(g);
    },
    onClose: () => {
      if (rebuilding) return;
      sim = null;
      editor.show();
      simBtn.focus();
    },
  });
  sim = { close: () => void opening.then((x) => x.close()) };
  opening.catch((err) => {
    console.error(err);
    sim = null;
    editor.show();
    toast('The physics engine could not start in this browser.');
  });
}
simBtn.addEventListener('click', () => startSim());

/* ───────── assemble: parts that move together as one machine ───────── */
assembleBtn.addEventListener('click', async () => {
  const picked = editor.selected();
  const one = picked.length === 1 ? picked[0]! : null;
  if (one?.kind === 'group') {
    // a group you already made: turn it into an assembly (or back)
    editor.update(one.id, { assembly: !one.assembly });
    return toast(one.assembly ? 'That is a plain group again: one solid part.' : 'Assembled! In Simulate its parts move together and its wheels turn.');
  }
  if (picked.length < 2) return toast('Pick two or more parts (drag a box round them), then press Assemble.');
  const before = new Set(editor.doc.shapes.map((s) => s.id));
  editor.actions.group();
  // grouping may wait for the shape engine: look for the new group for up to 5 s
  for (let i = 0; i < 50; i++) {
    const g = editor.doc.shapes.find((s) => s.kind === 'group' && !before.has(s.id));
    if (g) {
      editor.update(g.id, { assembly: true });
      editor.select([g.id]);
      return toast(`Assembled ${picked.length} parts. In Simulate they move together and wheels still turn. Ungroup takes them apart.`);
    }
    await new Promise((r) => setTimeout(r, 100));
  }
});

/* ───────── examples ───────── */
exBtn.addEventListener('click', async () => {
  let chosen: (typeof EXAMPLES)[number] | null = null;
  await shapeEngineSettled();
  const list = h('div', { class: 'sb-examples' });
  for (const ex of EXAMPLES) {
    const pic = renderDesignThumb(`sb-ex-${ex.id}`, ex.shapes(), 240, 150);
    const b = h(
      'button',
      { class: 'sb-example', type: 'button' },
      pic ? h('img', { src: pic, alt: '', width: '240', height: '150' }) : h('span', {}),
      h('b', {}, ex.title),
      h('span', {}, ex.blurb),
    );
    b.addEventListener('click', () => {
      chosen = ex;
      closeDialog('pick');
    });
    list.append(b);
  }
  await showDialog({ title: 'Open an example', body: list, actions: [{ label: 'Close', value: 'cancel' }] });
  const ex = chosen as (typeof EXAMPLES)[number] | null;
  if (!ex) return;
  if (editor.doc.shapes.length > 0) editor.flush();
  const doc = newDoc(ex.title);
  doc.shapes = ex.shapes();
  setMode('shapes');
  lessons.stop();
  panels.refreshLesson();
  editor.open(doc);
  editor.show();
  editor.views.fit();
  toast(ex.tryThis);
});

/* ───────── save on leave ───────── */
const save = () => {
  if (editor.doc.shapes.length > 0) editor.flush();
};
window.addEventListener('pagehide', save);
document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && save());

openDesign(undefined, true);
