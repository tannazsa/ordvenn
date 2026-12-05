// Validates data/levels/*.json and function-words.json against the data contract in docs/PROJECT_BRIEF.md.
// Usage: node tools/words/validate.mjs [levels-dir]   Exits 1 on any error. Warnings do not fail.
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { POS_VALUES, GENDER_VALUES, norm } from './lib.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const dir = process.argv[2] || join(here, '..', '..', 'data', 'levels'); // optional: other directory to check
const LEVELS = ['a1', 'a2', 'b1', 'b2'];
const EXAMPLE_REQUIRED = new Set(['a2', 'b1', 'b2']);
const FORM_KEYS = {
  noun: ['indefPl', 'defSg', 'defPl'],
  verb: ['present', 'past', 'perfect'],
  adjective: ['neuter', 'plural'],
};
const WORD_KEYS = ['id', 'order', 'lemma', 'pos', 'sense', 'gender', 'forms', 'en', 'example', 'isExpression'];

let errors = 0, warnings = 0;
const error = (where, msg) => { errors++; console.log(`ERROR ${where}: ${msg}`); };
const warn = (where, msg) => { warnings++; console.log(`WARN  ${where}: ${msg}`); };
const isStr = (v) => typeof v === 'string' && v.trim() !== '' && v === v.trim();

function load(file) {
  try { return JSON.parse(readFileSync(join(dir, file), 'utf8')); }
  catch (e) { error(file, `cannot read/parse: ${e.message}`); return null; }
}

// ---- function words
const fw = existsSync(join(dir, 'function-words.json')) ? load('function-words.json') : (error('function-words.json', 'missing'), null);
const fwLemmas = new Map();
if (fw) {
  if (!Array.isArray(fw)) error('function-words.json', 'must be an array');
  else fw.forEach((f, i) => {
    const w = `function-words.json[${i}]`;
    const keys = Object.keys(f).sort().join(',');
    if (keys !== 'en,lemma,note') error(w, `keys must be lemma, en, note (got ${keys})`);
    if (!isStr(f.lemma)) error(w, 'lemma must be a non-empty string');
    if (!isStr(f.en)) error(w, 'en must be a non-empty string');
    if (typeof f.note !== 'string') error(w, 'note must be a string');
    if (fwLemmas.has(norm(f.lemma))) error(w, `duplicate function word "${f.lemma}"`);
    fwLemmas.set(norm(f.lemma), i);
  });
}

// Does the example contain the word? Single words: the lemma, a listed form, an imperative,
// an s-form, or (nouns, adjectives) a compound or inflection built on the lemma. Multi-word
// lemmas (expressions, reflexive verbs): a listed form word, or a content word of the lemma,
// possibly inflected, so separated or inflected phrases pass ("Ta på deg jakka").
const tokensOf = (s) => s.toLowerCase().split(/[^a-zæøåéèêóòâô-]+/).filter(Boolean);
function exampleHasWord(w) {
  const toks = tokensOf(w.example.no);
  const formWords = Object.values(w.forms || {}).filter(isStr).flatMap(tokensOf).filter((t) => t !== 'har' && t !== 'seg');
  const lem = norm(w.lemma);
  if (!lem.includes(' ')) {
    const stem = lem.endsWith('e') ? lem.slice(0, -1) : lem;
    return toks.some((t) => t === lem || formWords.includes(t) || t === stem || t === lem + 's' || t === stem + 'es'
      || (w.pos === 'noun' && lem.length >= 3 && t.includes(lem))
      || ((w.pos === 'noun' || w.pos === 'adjective') && stem.length >= 4 && t.startsWith(stem)));
  }
  if (w.pos === 'verb' && toks.some((t) => formWords.includes(t))) return true;
  const content = tokensOf(lem).filter((x) => x !== 'seg' && !fwLemmas.has(x));
  if (!content.length) return ` ${toks.join(' ')} `.includes(` ${tokensOf(lem).join(' ')} `); // only function words: need the phrase
  return content.some((c) => {
    const p = c.slice(0, Math.max(2, c.length - 1));
    return toks.some((t) => t === c || t.startsWith(p));
  });
}

// ---- level files
const seenAcrossLevels = new Map(); // lemma|pos -> [{level, sense, id}]
const counts = {};
for (const level of LEVELS) {
  const file = `${level}.json`;
  if (!existsSync(join(dir, file))) continue;
  const data = load(file);
  if (!data) continue;
  if (data.level !== level) error(file, `"level" must be "${level}"`);
  if (!Number.isInteger(data.version) || data.version < 1) error(file, '"version" must be a positive integer');
  if (!Array.isArray(data.words) || !data.words.length) { error(file, '"words" must be a non-empty array'); continue; }
  const ids = new Set(), keys = new Set();
  counts[level] = { total: data.words.length };
  data.words.forEach((w, i) => {
    const where = `${file} #${i + 1} ${w.id ?? '?'} "${w.lemma ?? '?'}"`;
    for (const k of WORD_KEYS) if (!(k in w)) error(where, `missing field "${k}"`);
    for (const k of Object.keys(w)) if (!WORD_KEYS.includes(k)) error(where, `unknown field "${k}"`);
    // id and order
    if (w.order !== i + 1) error(where, `order must be ${i + 1} (contiguous from 1), got ${w.order}`);
    const expectId = `${level}-${String(w.order).padStart(4, '0')}`;
    if (!/^(a1|a2|b1|b2)-\d{4}$/.test(w.id ?? '')) error(where, `bad id format "${w.id}"`);
    else if (w.id !== expectId) error(where, `id must be ${expectId} for order ${w.order}`);
    if (ids.has(w.id)) error(where, `duplicate id ${w.id}`);
    ids.add(w.id);
    // basics
    if (!isStr(w.lemma)) error(where, 'lemma must be a non-empty trimmed string');
    if (!POS_VALUES.includes(w.pos)) error(where, `pos "${w.pos}" not allowed`);
    counts[level][w.pos] = (counts[level][w.pos] || 0) + 1;
    if (!(w.sense === null || isStr(w.sense))) error(where, 'sense must be null or a non-empty string');
    if (!isStr(w.en)) error(where, 'en must be a non-empty string');
    if (w.isExpression !== (w.pos === 'expression')) error(where, 'isExpression must be true exactly when pos is "expression"');
    if (w.pos === 'expression' && !w.lemma.includes(' ')) warn(where, 'expression without a space');
    // gender
    if (w.pos === 'noun') {
      // null gender = noun normally used without an article (plural-only, months, compass points)
      const articleless = w.forms && w.forms.defSg === null;
      if (w.gender === null) { if (!articleless) error(where, 'noun needs gender (null only when forms.defSg is null)'); }
      else if (!GENDER_VALUES.includes(w.gender)) error(where, `gender "${w.gender}" not allowed`);
    } else if (w.gender !== null) error(where, 'gender only allowed on nouns');
    // forms
    if (typeof w.forms !== 'object' || w.forms === null || Array.isArray(w.forms)) error(where, 'forms must be an object');
    else {
      const want = FORM_KEYS[w.pos] || [];
      const have = Object.keys(w.forms);
      const allowed = w.pos === 'adjective' ? [...want, 'comparative', 'superlative'] : want;
      for (const k of want) if (!(k in w.forms)) error(where, `forms.${k} missing`);
      for (const k of have) if (!allowed.includes(k)) error(where, `forms.${k} not allowed for ${w.pos}`);
      if (w.pos === 'adjective' && (('comparative' in w.forms) !== ('superlative' in w.forms))) error(where, 'give both comparative and superlative or neither');
      for (const k of have) {
        const v = w.forms[k];
        const nullable = w.pos === 'noun';
        if (!(isStr(v) || (nullable && v === null))) error(where, `forms.${k} must be a string${nullable ? ' or null' : ''}`);
      }
      if (w.pos === 'verb' && isStr(w.forms.perfect) && !w.forms.perfect.startsWith('har ')) error(where, 'forms.perfect must start with "har "');
    }
    // example
    if (w.example === null) { if (EXAMPLE_REQUIRED.has(level)) error(where, 'example required at this level'); }
    else if (typeof w.example !== 'object' || !isStr(w.example.no) || !isStr(w.example.en) || Object.keys(w.example).sort().join() !== 'en,no') {
      error(where, 'example must be { no, en } with non-empty strings');
    } else {
      for (const k of ['no', 'en']) {
        if (/\.\.\.|…|TODO/.test(w.example[k])) error(where, `example.${k} looks like a placeholder`);
        if (!/[.!?»"]$/.test(w.example[k])) warn(where, `example.${k} has no final punctuation`);
      }
      const n = w.example.no.split(/\s+/).length;
      if (n < 3) error(where, `example.no has only ${n} words`);
      if (n > 16) warn(where, `example.no has ${n} words`);
      if (!exampleHasWord(w)) error(where, `example.no contains neither "${w.lemma}" nor any of its forms`);
    }
    // the string "null" anywhere in the entry
    const scan = (v, path) => {
      if (typeof v === 'string' && /^\s*null\s*$/i.test(v)) error(where, `${path} is the string "null"`);
      else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) scan(x, `${path}.${k}`);
    };
    // Exception: the numeral "null" (zero) is a real Norwegian word, so its lemma is allowed.
    scan(w.pos === 'numeral' && w.lemma === 'null' ? { ...w, lemma: 'zero' } : w, 'entry');
    // uniqueness inside the level
    const key = `${norm(w.lemma)}|${w.pos}|${w.sense ?? ''}`;
    if (keys.has(key)) error(where, `duplicate lemma+pos+sense ${key}`);
    keys.add(key);
    // function-word clash
    if (fwLemmas.has(norm(w.lemma ?? '')) && w.sense === null) error(where, `"${w.lemma}" is in function-words.json (a level entry may share it only with a sense)`);
    // cross-level clash
    const lp = `${norm(w.lemma ?? '')}|${w.pos}`;
    for (const o of seenAcrossLevels.get(lp) || []) {
      if (o.level !== level && (w.sense === null || o.sense === null || w.sense === o.sense)) {
        error(where, `same word already in ${o.level} as ${o.id} (give both different senses if they are different meanings)`);
      }
    }
    if (!seenAcrossLevels.has(lp)) seenAcrossLevels.set(lp, []);
    seenAcrossLevels.get(lp).push({ level, sense: w.sense, id: w.id });
  });
  // same lemma+pos twice in a level needs senses on both
  const byLp = {};
  for (const w of data.words) (byLp[`${norm(w.lemma)}|${w.pos}`] ??= []).push(w);
  for (const ws of Object.values(byLp)) if (ws.length > 1 && ws.some((w) => w.sense === null)) {
    error(`${file} ${ws.map((w) => w.id).join(',')}`, `"${ws[0].lemma}" (${ws[0].pos}) appears ${ws.length} times; each needs a sense`);
  }
}

// ---- block composition for card levels: at most 25 nouns, at least 4 adjectives and 5 verbs per block
for (const level of LEVELS.filter((l) => EXAMPLE_REQUIRED.has(l) && counts[l])) {
  const words = JSON.parse(readFileSync(join(dir, `${level}.json`), 'utf8')).words;
  const pad = (x, n) => String(x).padStart(n);
  console.log(`${level} blocks: block size noun verb adj adv expr other`);
  for (let b = 0; b * 40 < words.length; b++) {
    const ws = words.slice(b * 40, b * 40 + 40);
    const c = (p) => ws.filter((w) => w.pos === p).length;
    const [n, v, a, d, e] = [c('noun'), c('verb'), c('adjective'), c('adverb'), c('expression')];
    console.log(`          ${pad(b + 1, 5)} ${pad(ws.length, 4)} ${pad(n, 4)} ${pad(v, 4)} ${pad(a, 3)} ${pad(d, 3)} ${pad(e, 4)} ${pad(ws.length - n - v - a - d - e, 5)}`);
    if (n > 25) warn(`${level} block ${b + 1}`, `${n} nouns (max 25)`);
    if (a < 4) warn(`${level} block ${b + 1}`, `${a} adjectives (min 4)`);
    if (v < 5) warn(`${level} block ${b + 1}`, `${v} verbs (min 5)`);
  }
}

for (const [level, c] of Object.entries(counts)) {
  const { total, ...rest } = c;
  console.log(`${level}: ${total} words (${Object.entries(rest).sort((a, b) => b[1] - a[1]).map(([p, n]) => `${p} ${n}`).join(', ')})`);
}
if (fw) console.log(`function-words: ${fw.length}`);
console.log(`${errors} errors, ${warnings} warnings`);
process.exit(errors ? 1 : 0);
