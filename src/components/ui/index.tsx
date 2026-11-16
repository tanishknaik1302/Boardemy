import Link from 'next/link';
import type { ComponentProps, ReactNode } from 'react';
import { SketchSpinner } from '../shell/CadLoader';
import { asPoints } from '../PointList';
import s from './ui.module.css';

type ButtonVariant = 'default' | 'primary' | 'ghost' | 'danger';

function buttonClass(variant: ButtonVariant = 'default', size: 'md' | 'sm' = 'md', block = false, extra?: string) {
  // drafted*: the drawing-frame look shared by every button (globals.css)
  const frame = variant === 'primary' ? 'drafted drafted-fill' : variant === 'ghost' ? 'drafted drafted-quiet' : 'drafted';
  return [s.btn, frame, variant !== 'default' && s[variant], size === 'sm' && s.sm, block && s.block, extra].filter(Boolean).join(' ');
}

export function Button({
  variant,
  size,
  block,
  className,
  busy,
  children,
  ...props
}: ComponentProps<'button'> & { variant?: ButtonVariant; size?: 'md' | 'sm'; block?: boolean; busy?: boolean }) {
  return (
    <button type="button" className={buttonClass(variant, size, block, className)} aria-busy={busy || undefined} disabled={props.disabled || busy} {...props}>
      {busy ? <SketchSpinner /> : null}
      {children}
    </button>
  );
}

export function ButtonLink({
  variant,
  size,
  block,
  className,
  href,
  children,
  external,
  download,
  ...props
}: Omit<ComponentProps<typeof Link>, 'href'> & { href: string; variant?: ButtonVariant; size?: 'md' | 'sm'; block?: boolean; external?: boolean; download?: boolean }) {
  if (external) {
    return (
      <a href={href} className={buttonClass(variant, size, block, className)} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    );
  }
  if (download) {
    // a file from an API route: a plain link, so Next.js does not try to prefetch or route it
    return (
      <a href={href} className={buttonClass(variant, size, block, className)} download>
        {children}
      </a>
    );
  }
  return (
    <Link href={href} className={buttonClass(variant, size, block, className)} {...props}>
      {children}
    </Link>
  );
}

export function Panel({
  title,
  meta,
  children,
  flush,
  accent,
  primary,
  className,
  id,
  as: Tag = 'section',
  labelledBy,
}: {
  title?: ReactNode;
  meta?: ReactNode;
  children: ReactNode;
  flush?: boolean;
  accent?: boolean;
  /** The page's main element: gets the drawing-sheet corner ticks. Use once per page at most. */
  primary?: boolean;
  className?: string;
  id?: string;
  as?: 'section' | 'div' | 'aside';
  labelledBy?: string;
}) {
  const headingId = id ? `${id}-title` : undefined;
  return (
    <Tag className={[s.panel, primary && 'ticks', accent && s.accentPanel, className].filter(Boolean).join(' ')} id={id} aria-labelledby={title ? labelledBy ?? headingId : undefined}>
      {title || meta ? (
        <div className={s.panelHead}>
          {title ? (
            <h2 className={s.panelTitle} id={headingId}>
              {title}
            </h2>
          ) : (
            <span />
          )}
          {meta ? <div className={s.panelMeta}>{meta}</div> : null}
        </div>
      ) : null}
      <div className={flush ? s.panelFlush : s.panelBody}>{children}</div>
    </Tag>
  );
}

export function Tag({ children, tone }: { children: ReactNode; tone?: 'accent' | 'amber' | 'ok' | 'bad' }) {
  const toneClass = tone === 'accent' ? s.tagAccent : tone === 'amber' ? s.tagAmber : tone === 'ok' ? s.tagOk : tone === 'bad' ? s.tagBad : '';
  return <span className={[s.tag, toneClass].join(' ')}>{children}</span>;
}

export function DifficultyGauge({ value, max = 10 }: { value: number; max?: number }) {
  return (
    <span className={s.gauge} role="img" aria-label={`Difficulty ${value} of ${max}`} title={`Difficulty ${value}/${max}`}>
      {Array.from({ length: max }, (_, i) => (
        <i key={i} className={i < value ? s.on : undefined} style={{ height: `${6 + i * 0.8}px` }} />
      ))}
    </span>
  );
}

/** Progress: a rounded bar with the percentage beside it. */
export function ProgressRule({ value, label, done }: { value: number; label?: string; done?: boolean }) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <div className={s.progress} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v)} aria-label={label ?? 'Progress'}>
      <div className={s.track}>
        <div className={[s.fill, done && s.done].filter(Boolean).join(' ')} style={{ width: `${v}%` }} />
      </div>
      <span className={s.pct}>{Math.round(v)}%</span>
    </div>
  );
}

export const STATE_LABEL: Record<string, string> = {
  locked: 'Locked',
  learning: 'Learning',
  practicing: 'Practicing',
  competent: 'Competent',
  advanced: 'Advanced',
  mastered: 'Mastered',
};

export function StateBadge({ state, available }: { state: string; available?: boolean }) {
  const label = state === 'locked' && available ? 'Available' : STATE_LABEL[state] ?? state;
  return (
    <span className={[s.state, s[`s-${state}`]].join(' ')}>
      <span className={s.stateDot} aria-hidden="true" />
      {label}
    </span>
  );
}

export function EmptyState({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className={s.empty}>
      {icon}
      <div className="stack" style={{ gap: 8 }}>
        <div>
          <strong>{title}</strong>
          {children ? <div>{asPoints(children)}</div> : null}
        </div>
        {action}
      </div>
    </div>
  );
}

export function Alert({ tone = 'error', children }: { tone?: 'error' | 'ok' | 'info'; children: ReactNode }) {
  return (
    <div className={[s.alert, tone === 'ok' && s.alertOk, tone === 'info' && s.alertInfo].filter(Boolean).join(' ')} role={tone === 'error' ? 'alert' : 'status'}>
      {children}
    </div>
  );
}

export function Field({ label, hint, error, children, htmlFor }: { label: string; hint?: ReactNode; error?: string; children: ReactNode; htmlFor: string }) {
  return (
    <div className={s.field}>
      <label className={s.fieldLabel} htmlFor={htmlFor}>
        {label}
      </label>
      {children}
      {hint ? <span className={s.fieldHint}>{hint}</span> : null}
      {error ? (
        <span className={s.fieldError} role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className={s.segmented} role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function KeyValues({ items }: { items: [ReactNode, ReactNode][] }) {
  return (
    <dl className={s.kv}>
      {items.map(([k, v], i) => (
        <div key={i} style={{ display: 'contents' }}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Small busy indicator: a sketch rectangle being traced (see shell/CadLoader). */
export function Spinner() {
  return <SketchSpinner />;
}

/**
 * A short explanation for something that may look odd at first ("Why can't it see my
 * model?"), closed until asked for so it never adds to the page's reading load.
 */
export function Why({ children, label = 'Why?', className }: { children: ReactNode; label?: string; className?: string }) {
  return (
    <details className={[s.why, className].filter(Boolean).join(' ')}>
      <summary>{label}</summary>
      <span className={s.whyBody}>{asPoints(children)}</span>
    </details>
  );
}
