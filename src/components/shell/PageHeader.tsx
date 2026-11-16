import { isValidElement, type ReactNode } from 'react';
import { splitSentences } from '@/lib/points';
import s from './page.module.css';

/** Page header: an optional breadcrumb, the title, an optional lede and actions. A lede of several sentences is shown as points. */
const plain = (n: ReactNode) => (typeof n === 'string' ? n : isValidElement<{ children?: ReactNode }>(n) && typeof n.props.children === 'string' ? n.props.children : null);

export function PageHeader({ eyebrow, title, lede, actions, children }: { eyebrow?: ReactNode; title: ReactNode; lede?: ReactNode; actions?: ReactNode; children?: ReactNode }) {
  return (
    <header className={s.header}>
      <div className={s.titles}>
        {eyebrow && plain(eyebrow)?.toLowerCase() !== plain(title)?.toLowerCase() ? <div className={s.eyebrow}>{eyebrow}</div> : null}
        <h1>{title}</h1>
        {lede ? <Lede lede={lede} /> : null}
        {children}
      </div>
      {actions ? <div className={s.actions}>{actions}</div> : null}
    </header>
  );
}

function Lede({ lede }: { lede: ReactNode }) {
  const sentences = typeof lede === 'string' ? splitSentences(lede) : [];
  if (sentences.length <= 1) return <p className={s.lede}>{lede}</p>;
  return (
    <ul className={`points ${s.lede}`}>
      {sentences.map((x, i) => (
        <li key={i}>{x}</li>
      ))}
    </ul>
  );
}

export function PageBody({ children, narrow }: { children: ReactNode; narrow?: boolean }) {
  return <div className={narrow ? s.bodyNarrow : s.body}>{children}</div>;
}
