#!/usr/bin/env node
// Content checker for WP3 (gap-fill paragraphs, reading texts, situations).
// Dependency-free Node ESM. Run from the project root:
//   node tools/content/check.mjs [--content <dir>] [--levels <dir>] [--level a2] [--verbose]
// Exits 1 if any error is found. See tools/content/README.md.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');

// ---------------------------------------------------------------------------
// Arguments
// ---------------------------------------------------------------------------
const args = process.argv.slice(2);
function argValue(name, def) {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
}
const CONTENT_DIR = path.resolve(argValue('--content', path.join(ROOT, 'data', 'content')));
const LEVELS_DIR = path.resolve(argValue('--levels', path.join(ROOT, 'data', 'levels')));
const LEVEL = argValue('--level', 'a2');
const ALLOWED_FILE = path.resolve(argValue('--allowed', path.join(HERE, 'allowed-extra.json')));
const VERBOSE = args.includes('--verbose');

const BLOCK_SIZE = 40;
const PARA_TARGETS = [10, 14];
const PARA_WORDS = [60, 110];
const PARAS_PER_BLOCK = [3, 4];
const READING_WORDS = [150, 250];
const READING_KNOWN_SHARE = 0.95;
const SITUATIONS_RANGE = [25, 35];

// ---------------------------------------------------------------------------
// Fixed tables (documented in README.md)
// ---------------------------------------------------------------------------

// Inflected forms of function words that the function-word list gives only in
// one form. They count as function words.
const FUNCTION_WORD_FORMS = [
  'mitt', 'mine', 'mi', 'ditt', 'dine', 'di', 'sitt', 'sine', 'vårt', 'våre',
  'hvilket', 'hvilke', 'annet', 'slikt', 'slike', 'sånt', 'sånne',
  'hvert', 'fleste', 'eget', 'egne',
];

// Numerals not in the A1 list. Numbers count as known everywhere.
const NUMBER_WORDS = [
  'en', 'ett', 'ei', 'tretten', 'fjorten', 'seksten', 'sytten', 'atten', 'nitten',
  'tjueen', 'tjueto', 'tjuefem', 'førti', 'seksti', 'sytti', 'åtti', 'nitti',
  'andre', 'fjerde', 'femte', 'sjette', 'sjuende', 'åttende', 'niende', 'tiende',
  'ellevte', 'tolvte', 'tjuende', 'hundre', 'tusen',
];

// Verb forms for the verb part of multi-word expressions whose verb is not a
// card of its own (so the data has no forms for it). Regular verbs only.
const EXPRESSION_VERB_FORMS = {
  skru: ['skrur', 'skrudde', 'skrudd'],
  slappe: ['slapper', 'slappet'],
  laste: ['laster', 'lastet'],
  logge: ['logger', 'logget'],
  varme: ['varmer', 'varmet'],
  sørge: ['sørger', 'sørget'],
  stole: ['stoler', 'stolte', 'stolt'],
  samle: ['samler', 'samlet'],
};

const REFLEXIVES = ['seg', 'meg', 'deg', 'oss', 'dere'];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const WORD_RE = /[\p{L}\p{N}]+(?:[-.:,'’][\p{L}\p{N}]+)*/gu;
const NUMBER_RE = /^\d+(?:[.,:]\d+)*$/;
const norm = (s) => s.toLowerCase().replace(/\s+/g, ' ').trim();
const tokenize = (s) => (s.match(WORD_RE) || []);
const stripHar = (f) => (f && f.startsWith('har ') ? f.slice(4) : f);
// Listed form values of an entry; "har " is removed from the perfect only.
const formValues = (w) => Object.entries(w.forms || {}).filter(([, v]) => v).map(([k, v]) => (k === 'perfect' ? stripHar(v) : v));

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

// Derived verb forms from an infinitive (single word).
function imperative(inf) {
  if (!/e$/.test(inf) || inf.length < 3) return inf; // gå, se, bo, bry ...
  let s = inf.slice(0, -1);
  if (/(mm|rr)$/.test(s)) return s.slice(0, -1); // glemme -> glem, spørre -> spør
  // consonant + l/n/r/m cluster keeps the -e: åpne, sykle, ordne, bekymre
  if (/[^aeiouyæøå][lnrm]$/.test(s) && s.at(-1) !== s.at(-2)) return inf;
  return s;
}
function sPassive(inf) {
  return /e$/.test(inf) ? inf + 's' : null; // selge -> selges
}

// Regular comparative/superlative for adjectives with no irregular forms
// listed: only when the plural is base + "e" (so the stem is unchanged).
function comparisons(lemma, plural) {
  if (!plural || plural !== lemma + 'e') return [];
  const sup = /(ig|lig|som)$/.test(lemma) ? lemma + 'st' : lemma + 'est';
  return [lemma + 'ere', sup, sup + 'e'];
}

// Lemma and listed forms of a single-word entry.
function listedForms(w) {
  return [...new Set([w.lemma, ...formValues(w)])].map(norm);
}

// All single-word surface forms of a single-word entry (listed + derived).
function singleForms(w) {
  const out = new Set([w.lemma]);
  const f = w.forms || {};
  for (const v of formValues(w)) out.add(v);
  if (w.pos === 'verb') {
    out.add(imperative(w.lemma));
    const p = sPassive(w.lemma);
    if (p) out.add(p);
  }
  if (w.pos === 'noun') {
    for (const v of [w.lemma, f.indefPl, f.defSg, f.defPl]) {
      if (v && !/[sxz]$/.test(v)) out.add(v + 's');
    }
  }
  if (w.pos === 'adjective') {
    if (w.lemma === 'liten') out.add('lille');
    if (!f.comparative) for (const c of comparisons(w.lemma, f.plural)) out.add(c);
    else if (f.superlative) out.add(f.superlative + 'e');
  }
  return [...out].map(norm);
}

// ---------------------------------------------------------------------------
// Word lookup
// ---------------------------------------------------------------------------
function buildLexicon() {
  const fwList = readJson(path.join(LEVELS_DIR, 'function-words.json'));
  const lower = readJson(path.join(LEVELS_DIR, 'a1.json'));
  const level = readJson(path.join(LEVELS_DIR, `${LEVEL}.json`));
  const allowed = fs.existsSync(ALLOWED_FILE) ? readJson(ALLOWED_FILE) : { names: [], words: [] };

  const fw = new Set();
  for (const e of fwList) for (const t of tokenize(norm(e.lemma))) fw.add(t);
  for (const t of FUNCTION_WORD_FORMS) fw.add(t);
  const numbers = new Set(NUMBER_WORDS);

  const names = new Set((allowed.names || []).map((e) => norm(e.word)));
  const extras = new Set((allowed.words || []).map((e) => norm(e.word)));

  // single: token -> lowest order that knows it (0 = lower level)
  const single = new Map();
  const addSingle = (tok, order) => {
    const prev = single.get(tok);
    if (prev === undefined || order < prev) single.set(tok, order);
  };
  // verbs by infinitive -> list of single forms (used to vary expression heads)
  const verbForms = new Map();
  const byId = new Map();
  // sequences: [{ tokens: [Set,...], order }]
  const sequences = [];
  // surfaces per level-word id
  const surfaces = new Map();

  const all = [
    ...lower.words.map((w) => ({ w, order: 0 })),
    ...level.words.map((w) => ({ w, order: w.order })),
  ];
  for (const { w } of all) {
    if (w.pos === 'verb' && !w.lemma.includes(' ')) {
      const list = verbForms.get(w.lemma) || new Set();
      for (const f of singleForms(w)) list.add(f);
      verbForms.set(w.lemma, list);
    }
  }
  for (const [v, forms] of Object.entries(EXPRESSION_VERB_FORMS)) {
    const list = verbForms.get(v) || new Set([v]);
    for (const f of forms) list.add(f);
    list.add(imperative(v));
    verbForms.set(v, list);
  }

  // Variant sets for the words of a multi-word lemma or form.
  function variantTokens(phrase, varyHead) {
    return tokenize(norm(phrase)).map((t, i) => {
      if (t === 'seg') return new Set(REFLEXIVES);
      if (i === 0 && varyHead && verbForms.has(t)) return new Set([t, ...verbForms.get(t)]);
      return new Set([t]);
    });
  }
  function expand(sets) {
    let acc = [''];
    for (const s of sets) {
      const next = [];
      for (const a of acc) for (const t of s) next.push(a ? a + ' ' + t : t);
      acc = next;
    }
    return acc;
  }

  // Lemma and listed forms -> lowest order. A derived form (imperative,
  // genitive, comparison ...) that equals the lemma or a listed form of a word
  // with a higher order is not known before that word (lån, lag, smak, pass, skift).
  const listedOrder = new Map();
  for (const { w, order } of all) {
    if (w.lemma.includes(' ')) continue;
    for (const f of listedForms(w)) {
      const prev = listedOrder.get(f);
      if (prev === undefined || order < prev) listedOrder.set(f, order);
    }
  }
  // Case-sensitive data forms that start with a capital (T-bane).
  const capitalForms = new Set();
  for (const { w } of all) for (const f of [w.lemma, ...formValues(w)]) if (/^\p{Lu}/u.test(f)) capitalForms.add(f);

  for (const { w, order } of all) {
    const multi = w.lemma.includes(' ');
    const surf = new Set();
    if (!multi) {
      const listed = new Set(listedForms(w));
      for (const f of singleForms(w)) {
        surf.add(f);
        if (!listed.has(f) && (listedOrder.get(f) ?? -1) > order) continue;
        for (const t of tokenize(f)) addSingle(t, order);
      }
    } else {
      // whole lemma and each multi-word form as sequences
      const phrases = [w.lemma, ...formValues(w)];
      if (w.pos === 'verb') {
        // imperative of the whole phrase ("skynd deg", "kle på deg")
        const [head, ...rest] = tokenize(norm(w.lemma));
        phrases.push([imperative(head), ...rest].join(' '));
      }
      const varyHead = w.pos === 'expression';
      for (const p of phrases) {
        const sets = variantTokens(p, varyHead);
        sequences.push({ sets, order, lemma: w.lemma });
        for (const s of expand(sets)) surf.add(s);
      }
      if (w.pos === 'verb') {
        // The verb part alone counts as known in non-target text (inverted
        // word order: "Så skyndte jeg meg"), but it is NOT a valid target
        // surface: a target must mark the whole contiguous phrase.
        const head = tokenize(norm(w.lemma))[0];
        const heads = new Set([head]);
        for (const f of formValues(w)) heads.add(tokenize(norm(f))[0]);
        for (const h of heads) addSingle(h, order);
        const imp = imperative(head);
        if ((listedOrder.get(imp) ?? -1) <= order) addSingle(imp, order);
      }
    }
    if (order > 0) {
      byId.set(w.id, w);
      surfaces.set(w.id, surf);
    }
  }

  return { fw, numbers, names, extras, single, sequences, byId, surfaces, level, allowed, capitalForms };
}

// Classify every non-target token of a token stream.
// tokens: [{ t, target: bool }]. Returns [{ t, order, kind }] for non-targets,
// kind in fw | number | name | extra | word | unknown.
function classify(lex, tokens) {
  const seqOrder = new Array(tokens.length).fill(Infinity);
  for (let i = 0; i < tokens.length; i++) {
    for (const s of lex.sequences) {
      const n = s.sets.length;
      if (i + n > tokens.length) continue;
      let ok = true;
      for (let k = 0; k < n && ok; k++) {
        const tk = tokens[i + k];
        ok = !tk.target && s.sets[k].has(tk.t);
      }
      if (ok) for (let k = 0; k < n; k++) seqOrder[i + k] = Math.min(seqOrder[i + k], s.order);
    }
  }
  const out = [];
  tokens.forEach((tk, i) => {
    if (tk.target) return;
    const t = tk.t;
    if (lex.fw.has(t)) return out.push({ t, kind: 'fw', order: 0 });
    if (NUMBER_RE.test(t) || lex.numbers.has(t)) return out.push({ t, kind: 'number', order: 0 });
    const o = Math.min(lex.single.has(t) ? lex.single.get(t) : Infinity, seqOrder[i]);
    if (o !== Infinity) return out.push({ t, kind: 'word', order: o });
    if (lex.names.has(t)) return out.push({ t, kind: 'name', order: 0 });
    if (lex.extras.has(t)) return out.push({ t, kind: 'extra', order: 0 });
    out.push({ t, kind: 'unknown', order: Infinity });
  });
  return out;
}

// Capitalised words that are not at the start of a sentence (start of text,
// after . ! ? : or an opening quote) must be names on the allow-list or
// capitalised data forms (T-banen).
function midSentenceCapitals(lex, text) {
  const bad = new Set();
  for (const m of text.matchAll(WORD_RE)) {
    const t = m[0];
    if (!/^\p{Lu}/u.test(t)) continue;
    const before = text.slice(0, m.index).replace(/\s+$/, '');
    if (before === '' || /[.!?:«"–]$/.test(before) || /[.!?]»$/.test(before)) continue;
    if (lex.names.has(norm(t)) || lex.capitalForms.has(t)) continue;
    bad.add(t);
  }
  return [...bad];
}

// ---------------------------------------------------------------------------
// Reporting
// ---------------------------------------------------------------------------
let errorCount = 0;
let warnCount = 0;
function makeReport(title) {
  const items = [];
  return {
    error(id, msg) { items.push(`  ERROR ${id}: ${msg}`); errorCount++; },
    warn(id, msg) { items.push(`  warn  ${id}: ${msg}`); warnCount++; },
    print(summaryLines) {
      console.log(`\n== ${title}`);
      for (const l of summaryLines) console.log('  ' + l);
      for (const l of items) console.log(l);
      if (!items.length) console.log('  no problems');
    },
  };
}

// ---------------------------------------------------------------------------
// Paragraphs
// ---------------------------------------------------------------------------
const MARK_RE = /\[\[([^\[\]|]*)\|([^\[\]|]*)\]\]/g;

function parseMarkup(text) {
  const segments = []; // { plain } | { id, surface }
  const problems = [];
  let last = 0;
  for (const m of text.matchAll(MARK_RE)) {
    segments.push({ plain: text.slice(last, m.index) });
    segments.push({ id: m[1], surface: m[2] });
    last = m.index + m[0].length;
  }
  segments.push({ plain: text.slice(last) });
  for (const s of segments) {
    if (s.plain !== undefined && /[\[\]|]/.test(s.plain)) {
      problems.push(`malformed markup near "${s.plain.match(/.{0,15}[\[\]|].{0,15}/s)[0]}"`);
    }
    if (s.id !== undefined) {
      if (!/^[a-z]\d-\d{4}$/.test(s.id)) problems.push(`bad word id "${s.id}" in markup`);
      if (!s.surface.trim()) problems.push(`empty surface for ${s.id}`);
      else if (s.surface !== s.surface.trim()) problems.push(`surface "${s.surface}" has leading/trailing space`);
    }
  }
  const plainText = segments.map((s) => (s.plain !== undefined ? s.plain : s.surface)).join('');
  const tokens = [];
  for (const s of segments) {
    if (s.plain !== undefined) for (const t of tokenize(s.plain)) tokens.push({ t: t.toLowerCase(), target: false });
    else for (const t of tokenize(s.surface)) tokens.push({ t: t.toLowerCase(), target: true, id: s.id });
  }
  return { segments, problems, plainText, tokens, wordCount: tokenize(plainText).length };
}

function checkParagraphs(lex, file, groupOf = new Map()) {
  const rep = makeReport(`paragraphs: ${path.relative(ROOT, file)}`);
  if (!fs.existsSync(file)) { rep.error('file', 'missing'); rep.print([]); return; }
  let data;
  try { data = readJson(file); } catch (e) { rep.error('file', 'invalid JSON: ' + e.message); rep.print([]); return; }
  if (!Array.isArray(data)) { rep.error('file', 'top level must be an array'); rep.print([]); return; }

  const levelWords = lex.level.words;
  const nBlocks = Math.ceil(levelWords.length / BLOCK_SIZE);
  const blockOf = (order) => Math.ceil(order / BLOCK_SIZE);
  const perBlock = new Map();
  const seenIds = new Set();
  const stats = [];

  data.forEach((p, idx) => {
    const id = p && typeof p.id === 'string' ? p.id : `#${idx}`;
    const keys = p && typeof p === 'object' ? Object.keys(p).sort().join(',') : '';
    if (keys !== 'block,id,targets,text') rep.error(id, `fields must be exactly id, block, text, targets (got ${keys})`);
    if (typeof p.id !== 'string' || !/^[a-z]\d-b\d{2}-p\d+$/.test(p.id)) rep.error(id, 'id must look like a2-b01-p1');
    if (seenIds.has(id)) rep.error(id, 'duplicate id');
    seenIds.add(id);
    if (!Number.isInteger(p.block) || p.block < 1 || p.block > nBlocks) { rep.error(id, `block must be 1..${nBlocks}`); return; }
    if (typeof p.id === 'string' && !p.id.startsWith(`${LEVEL}-b${String(p.block).padStart(2, '0')}-`)) rep.error(id, 'id does not match level/block');
    if (typeof p.text !== 'string' || !Array.isArray(p.targets)) { rep.error(id, 'text must be a string and targets an array'); return; }

    const parsed = parseMarkup(p.text);
    for (const pr of parsed.problems) rep.error(id, pr);

    const marked = parsed.segments.filter((s) => s.id !== undefined);
    const markedIds = marked.map((s) => s.id);
    const dup = markedIds.filter((x, i) => markedIds.indexOf(x) !== i);
    if (dup.length) rep.error(id, `word marked more than once: ${[...new Set(dup)].join(', ')}`);
    const markedSet = new Set(markedIds);
    const targetSet = new Set(p.targets);
    if (targetSet.size !== p.targets.length) rep.error(id, 'targets contains duplicates');
    const missing = [...markedSet].filter((x) => !targetSet.has(x));
    const extra = [...targetSet].filter((x) => !markedSet.has(x));
    if (missing.length) rep.error(id, `marked in text but not in targets: ${missing.join(', ')}`);
    if (extra.length) rep.error(id, `in targets but not marked in text: ${extra.join(', ')}`);

    for (const s of marked) {
      const w = lex.byId.get(s.id);
      if (!w) { rep.error(id, `unknown word id ${s.id}`); continue; }
      if (blockOf(w.order) !== p.block) rep.error(id, `${s.id} (${w.lemma}) is in block ${blockOf(w.order)}, not ${p.block}`);
      if (!lex.surfaces.get(s.id).has(norm(s.surface))) {
        rep.error(id, `"${s.surface}" is not a known form of ${s.id} (${w.lemma}; forms: ${[...lex.surfaces.get(s.id)].slice(0, 12).join(', ')})`);
      }
    }

    const n = markedSet.size;
    if (n < PARA_TARGETS[0] || n > PARA_TARGETS[1]) rep.error(id, `${n} targets (need ${PARA_TARGETS[0]}-${PARA_TARGETS[1]})`);
    if (parsed.wordCount < PARA_WORDS[0] || parsed.wordCount > PARA_WORDS[1]) rep.error(id, `${parsed.wordCount} words (need ${PARA_WORDS[0]}-${PARA_WORDS[1]})`);

    // non-target words
    const maxOrder = p.block * BLOCK_SIZE;
    const bad = new Map();
    for (const c of classify(lex, parsed.tokens)) {
      if (c.kind === 'unknown') bad.set(c.t, 'not a function word, A1 or A2 word, name, number or allowed extra');
      else if (c.kind === 'word' && c.order > maxOrder) bad.set(c.t, `A2 word from block ${blockOf(c.order)} (order ${c.order})`);
    }
    for (const [t, why] of bad) rep.error(id, `non-target word "${t}": ${why}`);
    for (const t of midSentenceCapitals(lex, parsed.plainText)) rep.error(id, `"${t}" is capitalised in mid-sentence but is not on the name list`);

    // give-away: an unmarked token that is a form of one of the targets
    for (const s of marked) {
      const w = lex.byId.get(s.id);
      if (!w || w.lemma.includes(' ')) continue;
      const forms = lex.surfaces.get(s.id);
      const hit = parsed.tokens.find((tk) => !tk.target && forms.has(tk.t) && !lex.fw.has(tk.t));
      if (hit) rep.warn(id, `"${hit.t}" appears unmarked and is a form of target ${s.id} (${w.lemma}): it may give the answer away`);
    }

    // confusable words: the app never blanks two members of one group together
    const byGroup = new Map();
    for (const x of markedSet) if (groupOf.has(x)) byGroup.set(groupOf.get(x), [...(byGroup.get(groupOf.get(x)) || []), x]);
    for (const [g, ids] of byGroup) if (ids.length > 1) rep.warn(id, `confusable group ${g + 1} has ${ids.length} targets here (${ids.join(', ')}); they will never be blanked together`);

    if (!perBlock.has(p.block)) perBlock.set(p.block, []);
    perBlock.get(p.block).push({ id, targets: markedSet });
    stats.push({ id, block: p.block, targets: n, words: parsed.wordCount });
  });

  const summary = [];
  for (let b = 1; b <= nBlocks; b++) {
    const paras = perBlock.get(b) || [];
    const blockIds = levelWords.filter((w) => blockOf(w.order) === b).map((w) => w.id);
    const covered = new Set(paras.flatMap((p) => [...p.targets]));
    const uncovered = blockIds.filter((x) => !covered.has(x));
    if (paras.length < PARAS_PER_BLOCK[0] || paras.length > PARAS_PER_BLOCK[1]) rep.error(`block ${b}`, `${paras.length} paragraphs (need ${PARAS_PER_BLOCK[0]}-${PARAS_PER_BLOCK[1]})`);
    if (uncovered.length) rep.error(`block ${b}`, `${uncovered.length} words not covered: ${uncovered.map((x) => `${x} ${lex.byId.get(x).lemma}`).join(', ')}`);
    const st = stats.filter((s) => s.block === b);
    summary.push(`block ${String(b).padStart(2)}: ${paras.length} paragraphs, covers ${covered.size}/${blockIds.length}` +
      (st.length ? `, targets ${st.map((s) => s.targets).join('/')}, words ${st.map((s) => s.words).join('/')}` : ''));
  }
  if (stats.length) {
    const t = stats.map((s) => s.targets), w = stats.map((s) => s.words);
    summary.unshift(`${stats.length} paragraphs; targets ${Math.min(...t)}-${Math.max(...t)}; words ${Math.min(...w)}-${Math.max(...w)}`);
  }
  rep.print(summary);
}

// ---------------------------------------------------------------------------
// Confusables (optional file). Returns Map(wordId -> group index).
// ---------------------------------------------------------------------------
function checkConfusables(lex, file) {
  const groupOf = new Map();
  const rep = makeReport(`confusables: ${path.relative(ROOT, file)}`);
  if (!fs.existsSync(file)) { rep.print(['no file (optional)']); return groupOf; }
  let data;
  try { data = readJson(file); } catch (e) { rep.error('file', 'invalid JSON: ' + e.message); rep.print([]); return groupOf; }
  if (!Array.isArray(data)) { rep.error('file', 'top level must be an array'); rep.print([]); return groupOf; }
  data.forEach((g, i) => {
    const gid = `group ${i + 1}`;
    const keys = g && typeof g === 'object' ? Object.keys(g).sort().join(',') : '';
    if (keys !== 'ids,note') rep.error(gid, `fields must be exactly ids, note (got ${keys})`);
    if (typeof g?.note !== 'string' || !g.note.trim()) rep.error(gid, 'note missing');
    if (!Array.isArray(g?.ids)) { rep.error(gid, 'ids must be an array'); return; }
    if (new Set(g.ids).size < 2) rep.error(gid, 'needs at least two different ids');
    for (const x of g.ids) {
      if (!lex.byId.has(x)) { rep.error(gid, `unknown word id ${x}`); continue; }
      if (groupOf.has(x) && groupOf.get(x) !== i) rep.error(gid, `${x} is already in group ${groupOf.get(x) + 1}`);
      else groupOf.set(x, i);
    }
  });
  rep.print([`${data.length} groups, ${groupOf.size} words`]);
  return groupOf;
}

// ---------------------------------------------------------------------------
// Readings
// ---------------------------------------------------------------------------
function checkReadings(lex, file) {
  const rep = makeReport(`readings: ${path.relative(ROOT, file)}`);
  if (!fs.existsSync(file)) { rep.error('file', 'missing'); rep.print([]); return; }
  let data;
  try { data = readJson(file); } catch (e) { rep.error('file', 'invalid JSON: ' + e.message); rep.print([]); return; }
  if (!Array.isArray(data)) { rep.error('file', 'top level must be an array'); rep.print([]); return; }

  const expected = [];
  for (let o = 100; o <= lex.level.words.length; o += 100) expected.push(o);
  const summary = [];
  const seenIds = new Set();
  const seenAfter = new Set();

  data.forEach((r, idx) => {
    const id = r && typeof r.id === 'string' ? r.id : `#${idx}`;
    const keys = r && typeof r === 'object' ? Object.keys(r).sort().join(',') : '';
    if (keys !== 'afterOrder,glosses,id,questions,text,title') rep.error(id, `fields must be exactly id, afterOrder, title, text, glosses, questions (got ${keys})`);
    if (!/^[a-z]\d-r\d{2}$/.test(id)) rep.error(id, 'id must look like a2-r01');
    if (seenIds.has(id)) rep.error(id, 'duplicate id');
    seenIds.add(id);
    if (!expected.includes(r.afterOrder)) rep.error(id, `afterOrder ${r.afterOrder} must be one of ${expected.join(', ')}`);
    if (seenAfter.has(r.afterOrder)) rep.error(id, `duplicate afterOrder ${r.afterOrder}`);
    seenAfter.add(r.afterOrder);
    if (typeof r.title !== 'string' || !r.title.trim()) rep.error(id, 'title missing');
    if (typeof r.text !== 'string') { rep.error(id, 'text missing'); return; }
    if (/[\[\]|]/.test(r.text)) rep.error(id, 'text contains markup characters');
    for (const t of midSentenceCapitals(lex, r.text)) rep.error(id, `"${t}" is capitalised in mid-sentence but is not on the name list`);

    const glosses = Array.isArray(r.glosses) ? r.glosses : [];
    if (!Array.isArray(r.glosses)) rep.error(id, 'glosses must be an array');
    for (const g of glosses) {
      if (!g || typeof g.word !== 'string' || typeof g.en !== 'string' || !g.word.trim() || !g.en.trim() || Object.keys(g).sort().join(',') !== 'en,word') rep.error(id, `bad gloss ${JSON.stringify(g)}`);
    }
    const glossSet = new Set(glosses.filter((g) => g && typeof g.word === 'string').map((g) => norm(g.word)));

    const words = tokenize(r.text);
    if (words.length < READING_WORDS[0] || words.length > READING_WORDS[1]) rep.error(id, `${words.length} words (need ${READING_WORDS[0]}-${READING_WORDS[1]})`);

    const tokens = words.map((t) => ({ t: t.toLowerCase(), target: false }));
    const cls = classify(lex, tokens);
    const after = r.afterOrder || 0;
    let known = 0, knownStrict = 0;
    const unglossed = new Set();
    const usedGloss = new Set();
    for (const c of cls) {
      const isKnown = c.kind === 'fw' || (c.kind === 'word' && c.order <= after);
      const exempt = c.kind === 'number' || c.kind === 'name';
      if (isKnown) { known++; knownStrict++; continue; }
      if (exempt) { known++; continue; }
      if (glossSet.has(c.t)) usedGloss.add(c.t);
      else unglossed.add(`${c.t}${c.kind === 'word' ? ` (order ${c.order})` : ''}`);
    }
    for (const g of glossSet) if (!usedGloss.has(g)) rep.warn(id, `gloss "${g}" is not needed or not found in the text`);
    for (const u of unglossed) rep.error(id, `word "${u}" is not known by order ${after} and has no gloss`);
    const share = cls.length ? known / cls.length : 0;
    const strict = cls.length ? knownStrict / cls.length : 0;
    if (share < READING_KNOWN_SHARE) rep.error(id, `known share ${(share * 100).toFixed(1)}% (need ${READING_KNOWN_SHARE * 100}%)`);

    // questions
    const qs = Array.isArray(r.questions) ? r.questions : [];
    if (qs.length < 2 || qs.length > 3) rep.error(id, `${qs.length} questions (need 2-3)`);
    qs.forEach((q, qi) => {
      const qid = `${id} q${qi + 1}`;
      if (!q || typeof q.q !== 'string' || !q.q.trim()) { rep.error(qid, 'question text missing'); return; }
      if (Object.keys(q).sort().join(',') !== 'answer,options,q') rep.error(qid, 'fields must be exactly q, options, answer');
      if (!Array.isArray(q.options) || q.options.length < 3 || q.options.length > 4) rep.error(qid, 'need 3 or 4 options');
      else {
        if (q.options.some((o) => typeof o !== 'string' || !o.trim())) rep.error(qid, 'empty option');
        if (new Set(q.options.map(norm)).size !== q.options.length) rep.error(qid, 'duplicate options');
        if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer >= q.options.length) rep.error(qid, `answer ${q.answer} is not a valid option index`);
      }
      // questions should use words the reader knows (warning only)
      const qt = tokenize([q.q, ...(q.options || [])].join(' ')).map((t) => ({ t: t.toLowerCase(), target: false }));
      const odd = new Set(classify(lex, qt).filter((c) => (c.kind === 'unknown' || (c.kind === 'word' && c.order > after) || c.kind === 'extra') && !glossSet.has(c.t)).map((c) => c.t));
      if (odd.size) rep.warn(qid, `question uses words not known by order ${after}: ${[...odd].join(', ')}`);
    });

    summary.push(`${id} after ${after}: ${words.length} words, known ${(share * 100).toFixed(1)}% (${(strict * 100).toFixed(1)}% without names/numbers), ${glosses.length} glosses, ${qs.length} questions`);
  });
  for (const o of expected) if (!seenAfter.has(o)) rep.error('file', `no reading with afterOrder ${o}`);
  rep.print(summary);
}

// ---------------------------------------------------------------------------
// Situations
// ---------------------------------------------------------------------------
function checkSituations(lex, file) {
  const rep = makeReport(`situations: ${path.relative(ROOT, file)}`);
  if (!fs.existsSync(file)) { rep.error('file', 'missing'); rep.print([]); return; }
  let data;
  try { data = readJson(file); } catch (e) { rep.error('file', 'invalid JSON: ' + e.message); rep.print([]); return; }
  if (!Array.isArray(data)) { rep.error('file', 'top level must be an array'); rep.print([]); return; }
  const seen = new Set();
  const seenNo = new Set();
  data.forEach((s, idx) => {
    const id = s && typeof s.id === 'string' ? s.id : `#${idx}`;
    if (!s || Object.keys(s).sort().join(',') !== 'en,id,no') rep.error(id, 'fields must be exactly id, no, en');
    if (!/^sit-\d{2,3}$/.test(id)) rep.error(id, 'id must look like sit-01');
    if (seen.has(id)) rep.error(id, 'duplicate id');
    seen.add(id);
    if (typeof s.no !== 'string' || !s.no.trim()) rep.error(id, 'no missing');
    if (typeof s.en !== 'string' || !s.en.trim()) rep.error(id, 'en missing');
    if (typeof s.no === 'string') {
      if (seenNo.has(norm(s.no))) rep.error(id, 'duplicate Norwegian text');
      seenNo.add(norm(s.no));
      if (!/[.!?]$/.test(s.no.trim())) rep.warn(id, 'Norwegian sentence should end with punctuation');
      const toks = tokenize(s.no).map((t) => ({ t: t.toLowerCase(), target: false }));
      const odd = new Set(classify(lex, toks).filter((c) => c.kind === 'unknown' || c.kind === 'extra' || (c.kind === 'word' && c.order > 0)).map((c) => c.t));
      if (odd.size) rep.warn(id, `uses words above A1: ${[...odd].join(', ')}`);
    }
  });
  if (data.length < SITUATIONS_RANGE[0] || data.length > SITUATIONS_RANGE[1]) rep.error('file', `${data.length} situations (need about 30: ${SITUATIONS_RANGE[0]}-${SITUATIONS_RANGE[1]})`);
  rep.print([`${data.length} situations, ${seen.size} unique ids`]);
}

// ---------------------------------------------------------------------------
// Allow-list
// ---------------------------------------------------------------------------
function checkAllowed(lex) {
  const rep = makeReport(`allow-list: ${path.relative(ROOT, ALLOWED_FILE)}`);
  const a = lex.allowed;
  const all = [...(a.names || []).map((e) => ['names', e]), ...(a.words || []).map((e) => ['words', e])];
  for (const [kind, e] of all) {
    if (!e || typeof e.word !== 'string' || typeof e.reason !== 'string' || !e.reason.trim()) rep.error(kind, `entry needs word and reason: ${JSON.stringify(e)}`);
    else {
      const t = norm(e.word);
      // names may coincide with common words (Per, Tom) and must still be listed
      if (kind === 'words' && (lex.fw.has(t) || lex.single.has(t))) rep.warn(kind, `"${e.word}" is already a known word; remove it from the allow-list`);
    }
  }
  rep.print([`${(a.names || []).length} names, ${(a.words || []).length} transparent words`]);
}

// ---------------------------------------------------------------------------
const lex = buildLexicon();
console.log(`Content check (level ${LEVEL}); content dir ${path.relative(ROOT, CONTENT_DIR) || '.'}`);
if (VERBOSE) console.log(`  lexicon: ${lex.single.size} single forms, ${lex.sequences.length} multi-word sequences, ${lex.fw.size} function-word forms`);
checkAllowed(lex);
const groupOf = checkConfusables(lex, path.join(CONTENT_DIR, LEVEL, 'confusables.json'));
checkParagraphs(lex, path.join(CONTENT_DIR, LEVEL, 'paragraphs.json'), groupOf);
checkReadings(lex, path.join(CONTENT_DIR, LEVEL, 'readings.json'));
checkSituations(lex, path.join(CONTENT_DIR, 'situations.json'));
console.log(`\n${errorCount} error(s), ${warnCount} warning(s)`);
process.exit(errorCount ? 1 : 0);
