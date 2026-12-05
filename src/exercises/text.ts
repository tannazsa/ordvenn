// Small text helpers shared by the exercises. Pure.

/** Normalises an answer for comparison: Unicode NFC, trimmed, lower case. */
export function normalizeAnswer(s: string): string {
  return s.normalize('NFC').trim().toLocaleLowerCase('nb');
}

/** True when a typed answer matches the expected surface form, ignoring case and surrounding spaces. */
export function isAnswerCorrect(given: string, expected: string): boolean {
  return normalizeAnswer(given) === normalizeAnswer(expected);
}

const WORD_RE = /[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu;

export interface TextToken {
  text: string;
  /** True for a word, false for spaces and punctuation between words. */
  isWord: boolean;
}

/**
 * Splits text into word tokens and the separators between them. The text is
 * first normalised to Unicode NFC (so a decomposed "å" is one letter);
 * joining all tokens gives the normalised text back.
 */
export function tokenize(raw: string): TextToken[] {
  const text = raw.normalize('NFC');
  const out: TextToken[] = [];
  let last = 0;
  for (const m of text.matchAll(WORD_RE)) {
    const i = m.index ?? 0;
    if (i > last) out.push({ text: text.slice(last, i), isWord: false });
    out.push({ text: m[0], isWord: true });
    last = i + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last), isWord: false });
  return out;
}

/** Lower-cased words of a text. */
export function wordsOf(text: string): string[] {
  return tokenize(text)
    .filter((t) => t.isWord)
    .map((t) => normalizeAnswer(t.text));
}

/** Number of words in a text. */
export function wordCount(text: string): number {
  return wordsOf(text).length;
}

/**
 * Punctuation at the start of a text (before any space, letter or digit),
 * e.g. ", og" -> ",". Used to keep punctuation on the same line as a gap.
 */
export function leadingPunct(text: string): string {
  return /^[^\s\p{L}\p{N}]+/u.exec(text)?.[0] ?? '';
}

/** True when `phrase` (one or more words) occurs as consecutive whole words in `words`. */
export function containsPhrase(words: string[], phrase: string): boolean {
  const p = wordsOf(phrase);
  if (!p.length) return false;
  outer: for (let i = 0; i + p.length <= words.length; i++) {
    for (let j = 0; j < p.length; j++) if (words[i + j] !== p[j]) continue outer;
    return true;
  }
  return false;
}
