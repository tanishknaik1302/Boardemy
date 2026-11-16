/**
 * Splits prose into sentences so explanations can be shown as bullet points.
 *
 * A sentence ends at ".", "!" or "?" followed by a space and something that can start a
 * sentence (a capital, a digit, a quote or bracket, or the prose markup **, [[, {{ or Ø).
 * Abbreviations such as "e.g." and "approx." do not end a sentence, and decimals ("6.6")
 * never do, because no space follows their point.
 */
const ABBREVIATIONS = /(?:\b(?:e\.g|i\.e|etc|vs|approx|incl|min|max|no|fig|cf|ca|mr|mrs|ms|dr|st)\.)$/i;

export function splitSentences(text: string): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  const pieces = trimmed.split(/(?<=[.!?])\s+(?=[A-Z0-9"'“‘(\[{*Ø#])/);
  const out: string[] = [];
  for (const piece of pieces) {
    const prev = out[out.length - 1];
    if (prev !== undefined && ABBREVIATIONS.test(prev)) out[out.length - 1] = `${prev} ${piece}`;
    else out.push(piece);
  }
  return out;
}
