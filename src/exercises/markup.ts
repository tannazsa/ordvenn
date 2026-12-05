// Parser for gap-fill paragraph markup: targets are written as
// [[wordId|surface form]]. Pure.
//
// Anything that is not a well-formed marker (missing "|", empty id or
// surface, missing "]]", nested brackets) is kept as plain text, and the
// result is flagged as malformed so the screen can say so. Parsing never throws.

export type Segment = { kind: 'text'; text: string } | { kind: 'target'; wordId: string; surface: string };

export interface ParsedMarkup {
  segments: Segment[];
  /** True when the text contains "[[" or "]]" that is not part of a well-formed marker. */
  malformed: boolean;
}

const MARKER_RE = /\[\[([^[\]|]*)\|([^[\]|]*)\]\]/g;

export function parseMarkup(text: string): ParsedMarkup {
  const segments: Segment[] = [];
  let buf = '';
  let last = 0;
  for (const m of text.matchAll(MARKER_RE)) {
    const i = m.index ?? 0;
    buf += text.slice(last, i);
    last = i + m[0].length;
    const wordId = m[1].trim();
    const surface = m[2].trim();
    if (!wordId || !surface) {
      buf += m[0]; // empty id or surface: keep as text (flagged below)
      continue;
    }
    if (buf) segments.push({ kind: 'text', text: buf });
    buf = '';
    segments.push({ kind: 'target', wordId, surface });
  }
  buf += text.slice(last);
  if (buf) segments.push({ kind: 'text', text: buf });
  const malformed = segments.some((s) => s.kind === 'text' && (s.text.includes('[[') || s.text.includes(']]')));
  return { segments, malformed };
}

/** Plain text of a paragraph, with every marker replaced by its surface form. */
export function plainText(text: string): string {
  return parseMarkup(text)
    .segments.map((s) => (s.kind === 'text' ? s.text : s.surface))
    .join('');
}
