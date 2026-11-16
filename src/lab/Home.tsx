'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { PageHeader } from '@/components/shell/PageHeader';
import { ThemeToggle } from '@/components/shell/ThemeToggle';
import { Button, Tag } from '@/components/ui';
import { IconPlus, IconTrash, IconUpload } from '@/components/icons';
import { boardOutline } from './circuit';
import { BrandMark } from './Editor';
import { EXAMPLES, blankDesign } from './examples';
import { G, PartGraphic } from './Graphics';
import { pinWorld } from './parts';
import { createDesign, deleteDesign, importDesign, listDesigns, loadDesign, type DesignMeta } from './storage';
import type { Design } from './types';
import s from './home.module.css';

export function Home() {
  const router = useRouter();
  const [designs, setDesigns] = useState<DesignMeta[] | null>(null);
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => setDesigns(listDesigns()), []);

  const open = (d: Design) => router.push(`/editor/${d.id}`);

  return (
    <div className={s.page}>
      <header className={s.bar}>
        <span className={s.brand}>
          <BrandMark size={30} />
          <span>
            <b>BOARDEMY</b>
            <small>circuits · PCBs · Arduino</small>
          </span>
        </span>
        <ThemeToggle className={s.theme} />
      </header>

      <main className={s.main}>
        <PageHeader
          title="Your designs"
          lede="Place parts, wire them, write the Arduino sketch and press Start simulation. Switch to the PCB view to lay the same circuit out as a shield board. Everything is saved in this browser only."
          actions={
            <>
              <Button variant="primary" onClick={() => open(createDesign(blankDesign()))}>
                <IconPlus size={16} /> New design
              </Button>
              <Button onClick={() => fileRef.current?.click()}>
                <IconUpload size={16} /> Import
              </Button>
              <input
                ref={fileRef}
                type="file"
                accept=".json,application/json"
                hidden
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (!f) return;
                  try {
                    open(importDesign(await f.text()));
                  } catch (err) {
                    setError((err as Error).message);
                  }
                }}
              />
            </>
          }
        />
        {error ? <p className={s.error}>{error}</p> : null}

        {designs === null ? null : designs.length === 0 ? (
          <p className={s.empty}>No designs yet. Start a new one, or open a starter project below.</p>
        ) : (
          <div className={s.grid}>
            {designs.map((m) => {
              const d = loadDesign(m.id);
              return (
                <div key={m.id} className={s.card}>
                  <Link href={`/editor/${m.id}`} className={s.cardLink}>
                    <div className={s.preview}>{d ? <Preview design={d} /> : null}</div>
                    <div className={s.cardBody}>
                      <strong>{m.name}</strong>
                      <span>
                        {m.parts} parts · edited {new Date(m.updated).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
                      </span>
                    </div>
                  </Link>
                  <button
                    className={s.del}
                    title="Delete design"
                    onClick={() => {
                      if (!confirm(`Delete "${m.name}"? This cannot be undone.`)) return;
                      deleteDesign(m.id);
                      setDesigns(listDesigns());
                    }}
                  >
                    <IconTrash size={15} />
                    <span className="visually-hidden">Delete</span>
                  </button>
                </div>
              );
            })}
          </div>
        )}

        <h2 className={s.h2}>Starter projects</h2>
        <p className={s.sub}>Each opens as your own copy: a finished circuit and sketch to run, change and break.</p>
        <div className={s.grid}>
          {EXAMPLES.map((ex) => (
            <button key={ex.slug} className={`${s.card} ${s.example}`} onClick={() => open(createDesign(ex.design))}>
              <div className={s.preview}>
                <Preview design={{ ...ex.design, id: ex.slug, created: 0, updated: 0 }} />
              </div>
              <div className={s.cardBody}>
                <Tag tone="accent">{ex.level}</Tag>
                <strong>{ex.title}</strong>
                <span>{ex.summary}</span>
                <ul>
                  {ex.learn.map((l) => (
                    <li key={l}>{l}</li>
                  ))}
                </ul>
              </div>
            </button>
          ))}
        </div>
      </main>
    </div>
  );
}

function Preview({ design }: { design: Design }) {
  const b = boardOutline(design);
  if (!b) return null;
  return (
    <svg viewBox={`${b.x * G} ${b.y * G} ${b.w * G} ${b.h * G}`} className={s.svg} aria-hidden="true">
      {design.parts.map((p) => (
        <g key={p.id} transform={`translate(${p.x * G} ${p.y * G}) rotate(${p.rot})`}>
          <PartGraphic part={p} view="circuit" />
        </g>
      ))}
      {design.wires.map((w) => {
        const a = design.parts.find((p) => p.id === w.a.part);
        const z = design.parts.find((p) => p.id === w.b.part);
        if (!a || !z) return null;
        const pts = [pinWorld(a, w.a.pin), ...w.points, pinWorld(z, w.b.pin)];
        return <polyline key={w.id} points={pts.map((p) => `${p.x * G},${p.y * G}`).join(' ')} fill="none" stroke={w.color} strokeWidth={5} strokeLinejoin="round" strokeLinecap="round" />;
      })}
    </svg>
  );
}
