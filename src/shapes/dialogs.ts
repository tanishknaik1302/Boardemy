/** Small UI helpers shared by the screens: toast, in-page dialog (never alert / confirm / prompt) and confetti. */

export const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document): T => {
  const el = root.querySelector<T>(sel);
  if (!el) throw new Error(`Missing element ${sel}`);
  return el;
};

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
  ...kids: (Node | string | null | undefined)[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') el.className = v;
    else el.setAttribute(k, v);
  }
  for (const kid of kids) if (kid != null) el.append(kid);
  return el;
}

export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ───────── toast ───────── */

let toastTimer = 0;
export function toast(msg: string): void {
  const el = document.getElementById('s-toast');
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
  el.classList.remove('in');
  void el.offsetWidth; // restart the little slide-in
  el.classList.add('in');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (el.hidden = true), 3200);
}

/* ───────── dialog ───────── */

export interface DialogAction { label: string; value: string; primary?: boolean; danger?: boolean }
export interface DialogOptions { title: string; body?: string | Node; actions: DialogAction[]; className?: string }

let pending: ((v: string) => void) | null = null;

export function showDialog(opts: DialogOptions): Promise<string> {
  const dlg = document.getElementById('s-dialog') as HTMLDialogElement | null;
  if (!dlg) return Promise.resolve('cancel');
  if (pending) pending('cancel');
  const body = h('div', { class: 'dlg-body' });
  if (typeof opts.body === 'string') body.textContent = opts.body;
  else if (opts.body) body.append(opts.body);
  const row = h('div', { class: 'actions dlg-actions' });
  const wrap = h('div', { class: `dlg ${opts.className ?? ''}` }, h('h2', { id: 's-dialog-title' }, opts.title), body, row);
  dlg.replaceChildren(wrap);
  dlg.setAttribute('aria-labelledby', 's-dialog-title');
  return new Promise((resolve) => {
    const done = (v: string) => {
      pending = null;
      dlg.removeEventListener('close', onClose);
      if (dlg.open) dlg.close();
      resolve(v);
    };
    const onClose = () => done('cancel');
    pending = done;
    for (const a of opts.actions) {
      const b = h('button', { class: `btn${a.primary ? ' primary' : ''}${a.danger ? ' danger' : ''}`, type: 'button' }, a.label);
      b.addEventListener('click', () => done(a.value));
      row.append(b);
    }
    dlg.addEventListener('close', onClose);
    if (!dlg.open) dlg.showModal();
    (row.querySelector('.primary') as HTMLElement | null)?.focus();
  });
}

export function closeDialog(value = 'cancel'): void {
  pending?.(value);
}

export async function confirmDialog(message: string, okLabel: string): Promise<boolean> {
  return (await showDialog({ title: message, actions: [{ label: 'Not now', value: 'cancel' }, { label: okLabel, value: 'ok', primary: true }] })) === 'ok';
}

/* ───────── confetti ───────── */

const CONFETTI = ['#e8453c', '#f39c34', '#f7d23e', '#5bba47', '#2fb5a5', '#3c8de0', '#8e5cc8', '#ee6fa8'];
export function confetti(root: HTMLElement): void {
  if (reducedMotion()) return;
  const box = h('div', { class: 'confetti', 'aria-hidden': 'true' });
  for (let i = 0; i < 36; i++) {
    const p = h('i');
    p.style.left = `${Math.random() * 100}%`;
    p.style.background = CONFETTI[i % CONFETTI.length]!;
    p.style.animationDelay = `${Math.random() * 0.5}s`;
    p.style.animationDuration = `${1.6 + Math.random() * 1.2}s`;
    p.style.setProperty('--dx', `${(Math.random() - 0.5) * 120}px`);
    p.style.transform = `rotate(${Math.random() * 360}deg)`;
    box.append(p);
  }
  root.append(box);
  setTimeout(() => box.remove(), 3400);
}

/** Copy text; falls back to selecting a textarea when the clipboard is blocked. */
export async function copyText(text: string, ta: HTMLTextAreaElement): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    ta.focus();
    ta.select();
    return false;
  }
}
