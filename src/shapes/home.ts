/** The Home dashboard: create something new, follow a lesson, or pick up where you left off. */
import { $, h } from './dialogs';
import { LESSONS } from './lessons';
import { COURSE, LEVELS } from '../lab/curriculum';
import { KEY_CIRCUIT_DONE, KEY_DONE, deleteDoc, kv, listDocs } from './store';
import { renderDesignThumb } from './thumbs';
import { TUTORIALS } from './tutorials';

/** Which Home tab is open: Lessons or Tutorials. */
const KEY_TAB = 'boardemy3d-home:tab';

export interface CircuitInfo { id: string; name: string; updated: number }
export interface StarterInfo { slug: string; title: string; level: string; summary: string }

export interface HomeNav {
  newDesign(): void;
  openDesign(id: string): void;
  startLesson(id: string): void;
  startCircuitLesson(id: string): void;
  newCircuit(): void;
  openStarter(slug: string): void;
  openCircuit(id: string): void;
  circuits(): CircuitInfo[];
  starters: StarterInfo[];
}

const SVG = 'http://www.w3.org/2000/svg';
function svg(markup: string, cls = ''): SVGElement {
  const el = document.createElementNS(SVG, 'svg');
  el.setAttribute('viewBox', '0 0 160 110');
  el.setAttribute('aria-hidden', 'true');
  if (cls) el.setAttribute('class', cls);
  el.innerHTML = markup;
  return el;
}

const ART_3D = `
<g stroke="var(--ws-edge)" stroke-width="1.6" stroke-linejoin="round">
  <path d="M30 70 L58 56 L86 70 L58 84Z" fill="#f2c0bc"/><path d="M30 70 L58 84 L58 100 L30 86Z" fill="#e8453c"/><path d="M86 70 L58 84 L58 100 L86 86Z" fill="#c9332b"/>
  <path d="M86 70 L114 56 L142 70 L114 84Z" fill="#b9d6f5"/><path d="M86 70 L114 84 L114 100 L86 86Z" fill="#3c8de0"/><path d="M142 70 L114 84 L114 100 L142 86Z" fill="#2c6fb8"/>
  <path d="M58 40 L86 26 L114 40 L86 54Z" fill="#fbe9a3"/><path d="M58 40 L86 54 L86 70 L58 56Z" fill="#f7d23e"/><path d="M114 40 L86 54 L86 70 L114 56Z" fill="#d9b21f"/>
</g>`;

const ART_CIRCUIT = `
<g fill="none" stroke-linecap="round" stroke-linejoin="round">
  <rect x="14" y="14" width="132" height="82" rx="8" stroke="var(--ws-edge)" stroke-width="1.6" fill="var(--surface-2)"/>
  <path d="M30 70 H56 L62 58 L70 82 L78 58 L86 82 L92 70 H112" stroke="var(--copper)" stroke-width="3"/>
  <path d="M30 70 V38 H58 M112 70 V38 H98" stroke="var(--copper)" stroke-width="3"/>
  <circle cx="78" cy="38" r="14" fill="#f39c34" stroke="var(--ws-edge)" stroke-width="1.6"/>
  <path d="M72 34 L78 44 L84 34" stroke="var(--ws-edge)" stroke-width="1.6"/>
  <circle cx="30" cy="70" r="4" fill="var(--copper)"/><circle cx="112" cy="70" r="4" fill="var(--copper)"/>
</g>`;

const CHECK = `<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3 8.5l3.2 3.2L13 4.8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const ARROW = `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M3 8h9M8.5 4l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

function ago(ms: number): string {
  const s = Math.max(0, (Date.now() - ms) / 1000);
  if (s < 45) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  if (s < 172800) return 'yesterday';
  if (s < 86400 * 14) return `${Math.round(s / 86400)} days ago`;
  return new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function greeting(): string {
  const hr = new Date().getHours();
  return hr < 5 ? 'Up late, maker?' : hr < 12 ? 'Good morning, maker!' : hr < 18 ? 'Good afternoon, maker!' : 'Good evening, maker!';
}

const html = (markup: string, tag: 'span' | 'div' = 'span') => {
  const el = h(tag);
  el.innerHTML = markup;
  return el;
};

export function mountHome(nav: HomeNav): { render(): void } {
  const root = $('#screen-home');
  let confirming: string | null = null;

  function createCard(title: string, text: string, art: SVGElement, cls: string, onClick: () => void): HTMLElement {
    const b = h('button', { class: `create ${cls}`, type: 'button' }, h('span', { class: 'create-art' }, art), h('span', { class: 'create-text' }, h('b', {}, title), h('span', {}, text)), html(ARROW));
    b.addEventListener('click', onClick);
    return b;
  }

  function designCard(m: { id: string; name: string; updated: number; thumb?: string }): HTMLElement {
    const open = h('button', { class: 'design-open', type: 'button', 'aria-label': `Open ${m.name}` });
    const pic = m.thumb ? h('img', { src: m.thumb, alt: '', width: '160', height: '120' }) : svg(ART_3D, 'ph');
    open.append(h('span', { class: 'design-pic' }, pic), h('b', {}, m.name), h('small', {}, `Changed ${ago(m.updated)}`));
    open.addEventListener('click', () => nav.openDesign(m.id));
    const foot = h('div', { class: 'design-foot' });
    if (confirming === m.id) {
      const yes = h('button', { class: 'btn small danger', type: 'button' }, 'Yes, delete it');
      const no = h('button', { class: 'btn small', type: 'button' }, 'Keep it');
      yes.addEventListener('click', () => {
        deleteDoc(m.id);
        confirming = null;
        render();
      });
      no.addEventListener('click', () => {
        confirming = null;
        render();
      });
      foot.append(h('span', { class: 'ask' }, 'Delete this design for good?'), yes, no);
    } else {
      const del = h('button', { class: 'link', type: 'button', 'aria-label': `Delete ${m.name}` }, 'Delete');
      del.addEventListener('click', () => {
        confirming = m.id;
        render();
        root.querySelector<HTMLElement>('.design .btn.small:last-child')?.focus();
      });
      foot.append(del);
    }
    return h('article', { class: `design${confirming === m.id ? ' confirming' : ''}` }, open, foot);
  }

  function render() {
    const done = new Set(kv.get<string[]>(KEY_DONE, []));
    const designs = listDocs();
    const circuits = nav.circuits();

    const lessonCards = LESSONS.filter((l) => l.id !== 'enclosure').map((l, i) => {
      const isDone = done.has(l.id);
      const b = h(
        'button',
        { class: `lesson${isDone ? ' is-done' : ''}`, type: 'button' },
        h('span', { class: 'num' }, isDone ? html(CHECK) : String(i + 1)),
        h('b', {}, l.title),
        h('span', { class: 'blurb' }, l.blurb),
        h('small', {}, isDone ? 'Done. Try it again?' : `${l.steps.length} steps`),
      );
      b.addEventListener('click', () => nav.startLesson(l.id));
      return b;
    });

    const cdone = new Set(kv.get<string[]>(KEY_CIRCUIT_DONE, []));
    const courseLevels = LEVELS.map(({ level, blurb }) => {
      const cards = COURSE.map((item, i) => ({ item, n: i + 1 }))
        .filter(({ item }) => (item.kind === 'circuit' ? item.lesson.level : item.level) === level)
        .map(({ item, n }) => {
          const is3d = item.kind === '3d';
          const id = is3d ? item.id : item.lesson.id;
          const isDone = is3d ? done.has(id) : cdone.has(id);
          const title = is3d ? item.title : item.lesson.title;
          const blurbText = is3d ? item.blurb : item.lesson.blurb;
          const meta = is3d ? 'In the 3D workspace' : `${item.lesson.steps.length} steps · ${item.lesson.parts.filter((p) => p !== 'arduino').map((p) => PART_NAMES[p] ?? p).join(', ')}`;
          const b = h(
            'button',
            { class: `lesson${isDone ? ' is-done' : ''}`, type: 'button' },
            h('span', { class: 'num' }, isDone ? html(CHECK) : String(n)),
            ...(is3d ? [h('span', { class: 'tag three-d' }, '3D capstone')] : []),
            h('b', {}, title),
            h('span', { class: 'blurb' }, blurbText),
            h('small', {}, isDone ? 'Done. Try it again?' : meta),
          );
          b.addEventListener('click', () => (is3d ? nav.startLesson(id) : nav.startCircuitLesson(id)));
          return b;
        });
      return h('div', { class: 'course-level' }, h('h3', {}, level), h('p', { class: 'hint' }, blurb), h('div', { class: 'lessons' }, ...cards));
    });

    const starters = nav.starters.map((e) => {
      const b = h('button', { class: 'starter', type: 'button' }, h('span', { class: 'tag' }, e.level), h('b', {}, e.title), h('span', { class: 'blurb' }, e.summary));
      b.addEventListener('click', () => nav.openStarter(e.slug));
      return b;
    });

    const designArea = designs.length
      ? h('div', { class: 'designs' }, ...designs.map(designCard))
      : h(
          'div',
          { class: 'empty-card' },
          svg(ART_3D, 'ph'),
          h('div', {}, h('b', {}, 'Nothing here yet'), h('p', {}, 'The first thing you make will show up here. Start with a lesson, or just play with the shapes.')),
        );

    const circuitArea = circuits.length
      ? h('div', { class: 'chips' }, ...circuits.map((c) => {
          const b = h('button', { class: 'chip', type: 'button' }, h('b', {}, c.name), h('small', {}, ago(c.updated)));
          b.addEventListener('click', () => nav.openCircuit(c.id));
          return b;
        }))
      : h('p', { class: 'hint' }, 'No circuits saved yet. Try one of the starters above.');

    root.replaceChildren(
      h('div', { class: 'home-wrap' },
        h('header', { class: 'home-head' },
          h('span', { class: 'brand' }, 'BOARDEMY'),
          h('h1', {}, greeting()),
          h('p', { class: 'sub' }, 'What will you make today?'),
        ),
        h('section', { class: 'create-row', 'aria-label': 'Start something new' },
          createCard('New 3D design', 'Snap shapes together and print them.', svg(ART_3D), 'c3d', () => nav.newDesign()),
          createCard('New circuit', 'Wire up lights and code for an Arduino.', svg(ART_CIRCUIT), 'cc', () => nav.newCircuit()),
        ),
        tabBar(),
        ...(tab === 'tutorials'
          ? [h('section', { id: 'home-panel', role: 'tabpanel', 'aria-labelledby': 'tab-tutorials' }, h('h2', { class: 'sec' }, 'Tutorials'), h('p', { class: 'hint' }, 'Bigger builds, a step up from the lessons. Build each design in the 3D space step by step: every step ticks off by itself, and "Show me this step" builds it for you if you get stuck.'), h('div', { class: 'tutorials' }, ...tutorialCards(done)))]
          : [
              h('section', { id: 'home-panel', role: 'tabpanel', 'aria-labelledby': 'tab-lessons' }, h('h2', { class: 'sec' }, 'Learn 3D design'), h('p', { class: 'hint' }, 'Short guided lessons. Each step ticks off by itself when you get it right.'), h('div', { class: 'lessons' }, ...lessonCards)),
              h('section', {}, h('h2', { class: 'sec' }, 'Learn circuits, Arduino and PCBs'), h('p', { class: 'hint' }, 'A course in three levels. Each lesson adds one new part, explains why it works and ticks off every step by itself.'), ...courseLevels),
              h('section', {}, h('h2', { class: 'sec' }, 'Example circuits'), h('p', { class: 'hint' }, 'Ready-made projects to open, run and change.'), h('div', { class: 'starters' }, ...starters)),
            ]),
        h('section', {}, h('h2', { class: 'sec' }, 'Your 3D designs'), designArea),
        h('section', {}, h('h2', { class: 'sec' }, 'Your circuits'), circuitArea),
      ),
    );
  }

  /* ── Lessons | Tutorials tabs ── */
  let tab: 'lessons' | 'tutorials' = kv.get<string>(KEY_TAB, 'lessons') === 'tutorials' ? 'tutorials' : 'lessons';

  function tabBar(): HTMLElement {
    const make = (id: typeof tab, label: string, count: string) => {
      const b = h('button', { class: 'home-tab', type: 'button', role: 'tab', id: `tab-${id}`, 'aria-selected': String(tab === id), 'aria-controls': 'home-panel', tabindex: tab === id ? '0' : '-1' }, label, h('small', {}, count));
      b.addEventListener('click', () => {
        if (tab === id) return;
        tab = id;
        kv.set(KEY_TAB, id);
        render();
        root.querySelector<HTMLElement>(`#tab-${id}`)?.focus();
      });
      b.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault();
        (root.querySelector<HTMLElement>(`#tab-${id === 'lessons' ? 'tutorials' : 'lessons'}`) as HTMLButtonElement | null)?.click();
      });
      return b;
    };
    return h('div', { class: 'home-tabs', role: 'tablist', 'aria-label': 'Learn' }, make('lessons', 'Lessons', `${LESSONS.length - 1 + COURSE.length}`), make('tutorials', 'Tutorials', `${TUTORIALS.length}`));
  }

  function tutorialCards(done: Set<string>): HTMLElement[] {
    return TUTORIALS.map((t) => {
      const stages = t.stages();
      const pic = renderDesignThumb(t.id, stages[stages.length - 1] ?? [], 360, 220);
      const isDone = done.has(t.id);
      const b = h(
        'button',
        { class: `tutorial${isDone ? ' is-done' : ''}`, type: 'button', 'aria-label': `Start the ${t.title} tutorial` },
        h('span', { class: 'tutorial-pic' }, pic ? h('img', { src: pic, alt: '', width: '360', height: '220' }) : svg(ART_3D, 'ph')),
        h(
          'span',
          { class: 'tutorial-body' },
          h('span', { class: 'tag' }, isDone ? 'Done · build it again?' : `${t.level} · ${t.steps.length} steps · about ${t.minutes} min`),
          h('b', {}, t.title),
          h('span', { class: 'blurb' }, t.blurb),
          h('span', { class: 'skills' }, ...t.skills.map((s) => h('span', { class: 'skill' }, s))),
          h('span', { class: 'go' }, isDone ? 'Build it again' : 'Start building', html(ARROW)),
        ),
      );
      b.addEventListener('click', () => nav.startLesson(t.id));
      return b;
    });
  }

  render();
  return { render };
}

/** Short names of parts for the course cards. */
const PART_NAMES: Record<string, string> = {
  led: 'LED', resistor: 'resistor', button: 'button', pot: 'knob', buzzer: 'buzzer', ldr: 'light sensor', tmp36: 'temperature sensor',
  hcsr04: 'distance sensor', servo: 'servo', rgbled: 'RGB LED', motor: 'motor', npn: 'transistor', diode: 'diode', via: 'via',
};
