/**
 * Plain text in point form: one bullet per sentence, or a paragraph when there is only one.
 * Works for server and client components. Text with markup belongs in Prose's `Points`.
 */
import type { CSSProperties, ReactNode } from 'react';
import { splitSentences } from '@/lib/points';

export function PointList({ text, className, style }: { text: string; className?: string; style?: CSSProperties }) {
  const sentences = splitSentences(text);
  if (sentences.length <= 1) return <p className={className} style={style}>{text}</p>;
  return (
    <ul className={['points', className].filter(Boolean).join(' ')} style={style}>
      {sentences.map((x, i) => (
        <li key={i}>{x}</li>
      ))}
    </ul>
  );
}

/** Children as points when they are a single string of several sentences; otherwise as they are. */
export function asPoints(children: ReactNode): ReactNode {
  return typeof children === 'string' && splitSentences(children).length > 1 ? <PointList text={children} /> : children;
}
