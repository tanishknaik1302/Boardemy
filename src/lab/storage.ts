/** Designs live only in this browser's localStorage. Nothing is sent anywhere. */
import type { Design } from './types';

const INDEX = 'boardemy:designs';
const KEY = (id: string) => `boardemy:design:${id}`;

export interface DesignMeta {
  id: string;
  name: string;
  updated: number;
  parts: number;
}

export const newId = () => Math.random().toString(36).slice(2, 10);

export function listDesigns(): DesignMeta[] {
  try {
    const list = JSON.parse(localStorage.getItem(INDEX) ?? '[]') as DesignMeta[];
    return Array.isArray(list) ? list.sort((a, b) => b.updated - a.updated) : [];
  } catch {
    return [];
  }
}

export function loadDesign(id: string): Design | null {
  try {
    const raw = localStorage.getItem(KEY(id));
    return raw ? (JSON.parse(raw) as Design) : null;
  } catch {
    return null;
  }
}

export function saveDesign(d: Design) {
  try {
    localStorage.setItem(KEY(d.id), JSON.stringify(d));
    const list = listDesigns().filter((m) => m.id !== d.id);
    list.push({ id: d.id, name: d.name, updated: d.updated, parts: d.parts.length });
    localStorage.setItem(INDEX, JSON.stringify(list));
  } catch {
    // storage full or blocked: the design stays open in this tab
  }
}

export function deleteDesign(id: string) {
  try {
    localStorage.removeItem(KEY(id));
    localStorage.setItem(INDEX, JSON.stringify(listDesigns().filter((m) => m.id !== id)));
  } catch {
    /* ignore */
  }
}

export function createDesign(base: Omit<Design, 'id' | 'created' | 'updated'>): Design {
  const now = Date.now();
  const d: Design = { ...structuredClone(base), id: newId(), created: now, updated: now };
  saveDesign(d);
  return d;
}

/** Accepts a design exported earlier (JSON file). */
export function importDesign(text: string): Design {
  const data = JSON.parse(text) as Partial<Design>;
  if (!Array.isArray(data.parts) || !Array.isArray(data.wires)) throw new Error('This file is not a BOARDEMY design.');
  return createDesign({ name: String(data.name ?? 'Imported design'), parts: data.parts, wires: data.wires, code: String(data.code ?? '') });
}

export function downloadText(filename: string, text: string, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
