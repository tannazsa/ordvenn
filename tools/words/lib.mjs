// Shared helpers for the word-list tools. Dependency-free Node ESM.
import { readFileSync } from 'node:fs';

export const POS_CODES = {
  n: 'noun', v: 'verb', adj: 'adjective', adv: 'adverb', prep: 'preposition',
  conj: 'conjunction', pron: 'pronoun', det: 'determiner', interj: 'interjection',
  num: 'numeral', expr: 'expression',
};
export const POS_VALUES = Object.values(POS_CODES);
export const GENDER_CODES = { en: 'en', ei: 'ei/en', et: 'et', '-': null };
export const GENDER_VALUES = ['en', 'ei/en', 'et'];

const VOWELS = /[aeiouyæøåéèêô]+/g;
export const syllables = (w) => (w.match(VOWELS) || []).length;

const nul = (s) => (s === '-' ? null : s);

function explicitList(code, n, what, lemma) {
  const parts = code.split(',').map((s) => s.trim());
  if (parts.length !== n && !(what === 'adjective' && parts.length === 4)) {
    throw new Error(`${lemma}: expected ${n} forms for ${what}, got "${code}"`);
  }
  return parts;
}

export function nounForms(lemma, gender, code) {
  if (code && code.includes(',')) {
    const [indefPl, defSg, defPl] = explicitList(code, 3, 'noun', lemma).map(nul);
    return { indefPl, defSg, defPl };
  }
  const endsE = lemma.endsWith('e');
  let indefPl, defSg, defPl;
  if (gender === 'et') {
    if (endsE) [indefPl, defSg, defPl] = [lemma + 'r', lemma + 't', lemma + 'ne'];
    else if (code === '0' || syllables(lemma) === 1) [indefPl, defSg, defPl] = [lemma, lemma + 'et', lemma + 'ene'];
    else [indefPl, defSg, defPl] = [lemma + 'er', lemma + 'et', lemma + 'ene'];
  } else {
    if (code === '0') [indefPl, defPl] = [lemma, lemma + 'ene'];
    else if (endsE) [indefPl, defPl] = [lemma + 'r', lemma + 'ne'];
    else if (lemma.endsWith('er') && syllables(lemma) > 1) [indefPl, defPl] = [lemma + 'e', lemma + 'ne'];
    else [indefPl, defPl] = [lemma + 'er', lemma + 'ene'];
    if (gender === 'ei/en') defSg = endsE ? lemma.slice(0, -1) + 'a' : lemma + 'a';
    else defSg = endsE ? lemma + 'n' : lemma + 'en';
  }
  if (code === '-') { indefPl = null; defPl = null; }
  return { indefPl, defSg, defPl };
}

const undouble = (stem) => (/(.)\1$/.test(stem) ? stem.slice(0, -1) : stem);

export function verbForms(lemma, code) {
  if (!code) throw new Error(`${lemma}: verb needs a forms code`);
  // Reflexive / particle verbs ("skynde seg", "kle på seg"): inflect the first word, keep the rest.
  const sp = lemma.indexOf(' ');
  if (sp > 0) {
    const tail = lemma.slice(sp);
    const f = verbForms(lemma.slice(0, sp), code);
    return { present: f.present + tail, past: f.past + tail, perfect: f.perfect + tail };
  }
  let present, past, perf;
  if (code.includes(',')) {
    [present, past, perf] = explicitList(code, 3, 'verb', lemma);
  } else {
    present = lemma + 'r';
    const stem = lemma.endsWith('e') ? lemma.slice(0, -1) : lemma;
    if (code === 'a') [past, perf] = [lemma + 't', lemma + 't'];
    else if (code === 'te') [past, perf] = [undouble(stem) + 'te', undouble(stem) + 't'];
    else if (code === 'de') [past, perf] = [stem + 'de', stem + 'd'];
    else if (code === 'dde') [past, perf] = [lemma + 'dde', lemma + 'dd'];
    else throw new Error(`${lemma}: unknown verb code "${code}"`);
  }
  return { present, past, perfect: 'har ' + perf };
}

export function adjForms(lemma, code) {
  if (code && code.includes(',')) {
    const p = explicitList(code, 2, 'adjective', lemma);
    const f = { neuter: p[0], plural: p[1] };
    if (p.length === 4) { f.comparative = p[2]; f.superlative = p[3]; }
    return f;
  }
  let neuter;
  if (/(ig|sk|t)$/.test(lemma)) neuter = lemma;
  else if (/([^aeiouyæøå])\1$/.test(lemma)) neuter = lemma.slice(0, -1) + 't';
  else if (/[aeiouyæøå]$/.test(lemma)) neuter = lemma + 'tt';
  else neuter = lemma + 't';
  const plural = lemma.endsWith('e') ? lemma : lemma + 'e';
  return { neuter, plural };
}

export function makeForms(lemma, pos, gender, code) {
  if (pos === 'noun') return nounForms(lemma, gender, code);
  if (pos === 'verb') return verbForms(lemma, code);
  if (pos === 'adjective') return adjForms(lemma, code);
  if (code) throw new Error(`${lemma}: forms given for ${pos}`);
  return {};
}

/** Read a "|"-separated source file. Returns arrays of trimmed cells with line numbers. */
export function readRows(path) {
  const rows = [];
  readFileSync(path, 'utf8').split(/\r?\n/).forEach((line, i) => {
    const t = line.trim();
    if (!t || t.startsWith('#')) return;
    rows.push({ line: i + 1, cells: line.split('|').map((c) => c.trim()) });
  });
  return rows;
}

/** Key used to compare words across levels and with function words. */
export const norm = (s) => s.toLowerCase().trim();
