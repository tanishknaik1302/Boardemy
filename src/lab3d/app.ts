/**
 * BOARDEMY: the app shell. Three screens live in one page: Home, 3D Designs (shapes) and Circuits.
 * Only one is visible at a time; the circuit editor (main.ts) and the shapes editor each own their
 * own renderer and only draw while their screen is showing.
 */
import { EXAMPLES } from '../lab/examples';
import * as circuits from './main';
import { confirmDialog, toast } from '../shapes/dialogs';
import { createEditor } from '../shapes/editor';
import { mountHome } from '../shapes/home';
import { LessonRunner, LESSONS } from '../shapes/lessons';
import { TUTORIALS } from '../shapes/tutorials';
import { shapeEngineSettled, shapeEngineState, startShapeEngine } from '../shapes/engine';
import { mountPanels, type PanelsApi } from '../shapes/panels';
import { KEY_BOARD, KEY_CIRCUIT_DONE, kv, listDocs, loadDoc, newDoc } from '../shapes/store';

// Manifold (the solid-maths engine, WebAssembly) starts loading straight away, in the background.
void startShapeEngine();

// a finished circuit lesson is ticked on Home; the PCB lesson also remembers the board size for the case lesson
circuits.onLessonDone((id, board) => {
  kv.set(KEY_CIRCUIT_DONE, [...new Set([...kv.get<string[]>(KEY_CIRCUIT_DONE, []), id])]);
  if (board) kv.set(KEY_BOARD, board);
});

type Screen = 'home' | 'shapes' | 'circuits';
interface GoArg { designId?: string; lesson?: string; starter?: string; circuitId?: string; newCircuit?: boolean; circuitLesson?: string }

const screens: Record<Screen, HTMLElement> = {
  home: document.getElementById('screen-home')!,
  shapes: document.getElementById('screen-shapes')!,
  circuits: document.getElementById('screen-circuits')!,
};
let current: Screen = 'home';

const lessons = new LessonRunner();
const editor = createEditor(document.getElementById('s-stage')!);
const panels: PanelsApi = mountPanels(editor, lessons, { toast, confirm: confirmDialog, goHome: () => go('home'), startLesson: (id) => go('shapes', { lesson: id }) });

const home = mountHome({
  newDesign: () => go('shapes'),
  openDesign: (id) => go('shapes', { designId: id }),
  startLesson: (id) => go('shapes', { lesson: id }),
  startCircuitLesson: (id) => go('circuits', { circuitLesson: id }),
  newCircuit: () => go('circuits', { newCircuit: true }),
  openStarter: (slug) => go('circuits', { starter: slug }),
  openCircuit: (id) => go('circuits', { circuitId: id }),
  circuits: () => circuits.listCircuits(),
  starters: EXAMPLES.map((e) => ({ slug: e.slug, title: e.title, level: e.level, summary: e.summary })),
});

function leave(from: Screen) {
  if (from === 'shapes') {
    // do not litter Home with empty designs that were never touched
    if (editor.doc.shapes.length > 0 || listDocs().some((m) => m.id === editor.doc.id)) editor.flush();
    editor.hide();
    lessons.stop();
    panels.refreshLesson();
  } else if (from === 'circuits') circuits.onHide();
}

/** Bumped on every go(), so a screen change that waited for the engine is dropped if another came after it. */
let goSeq = 0;

function go(to: Screen, arg: GoArg = {}) {
  const seq = ++goSeq;
  // A saved design may hold groups, which are rebuilt by the shape engine: wait for it to settle first.
  if (to === 'shapes' && shapeEngineState() === 'loading') {
    toast('Getting the shape tools ready…');
    void shapeEngineSettled().then(() => {
      if (seq === goSeq) show(to, arg);
    });
    return;
  }
  show(to, arg);
}

function show(to: Screen, arg: GoArg) {
  leave(current);
  for (const s of Object.keys(screens) as Screen[]) screens[s].hidden = true;
  screens[to].hidden = false;
  current = to;
  window.scrollTo(0, 0);

  if (to === 'home') {
    home.render();
  } else if (to === 'shapes') {
    let doc = arg.designId ? loadDoc(arg.designId) : null;
    if (!doc) {
      const lesson = LESSONS.find((l) => l.id === arg.lesson) ?? TUTORIALS.find((t) => t.id === arg.lesson);
      doc = newDoc(lesson ? lesson.title : `Design ${listDocs().length + 1}`);
    }
    try {
      editor.open(doc);
    } catch (err) {
      console.error(err);
      toast('That design could not be opened, so we went back Home.');
      go('home');
      return;
    }
    editor.show();
    if (arg.lesson) lessons.start(arg.lesson);
    else lessons.stop();
    panels.refreshLesson();
  } else {
    if (arg.circuitLesson) circuits.startCircuitLesson(arg.circuitLesson);
    else if (arg.starter) circuits.openStarter(arg.starter);
    else if (arg.circuitId) circuits.openCircuitById(arg.circuitId);
    else if (arg.newCircuit) circuits.newCircuit();
    circuits.onShow();
  }
}

document.getElementById('s-home')?.addEventListener('click', () => go('home'));
document.getElementById('go-home')?.addEventListener('click', () => go('home'));
// the page can be closed from any screen: make sure the design being edited is saved
window.addEventListener('pagehide', () => {
  if (current === 'shapes' && editor.doc.shapes.length > 0) editor.flush();
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && current === 'shapes' && editor.doc.shapes.length > 0) editor.flush();
});

go('home');
