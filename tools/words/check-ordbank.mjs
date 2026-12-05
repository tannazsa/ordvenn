// Cross-checks genders and inflected forms in data/levels/*.json against Norsk ordbank (Bokmål).
//
// Usage:
//   node tools/words/check-ordbank.mjs --extract <ordbank-dir>   # dir with fullformsliste.txt and lemma.txt
//   node tools/words/check-ordbank.mjs [--verbose]               # re-check using source/ordbank-subset.json
// --verbose also lists policy notes (feminine allowed but en used; uncountable nouns).
//
// --extract reads the full ordbank (Latin-1 text files from Språkbanken's
// norsk_ordbank_nob_2005 archive) and saves only the paradigms of our lemmas to
// source/ordbank-subset.json, so later checks need no download.
// Output: one line per problem. ERROR = our form is not a form ordbank knows for that
// lemma and slot. NOTE = something to look at (lemma missing, gender policy).
import { readFileSync, writeFileSync, existsSync, createReadStream } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';

const here = dirname(fileURLToPath(import.meta.url));
const levelsDir = join(here, '..', '..', 'data', 'levels');
const subsetPath = join(here, 'source', 'ordbank-subset.json');
const levels = ['a1', 'a2', 'b1', 'b2'].filter((l) => existsSync(join(levelsDir, `${l}.json`)));
const entries = levels.flatMap((l) => JSON.parse(readFileSync(join(levelsDir, `${l}.json`), 'utf8')).words);

async function extract(dir) {
  // reflexive / particle verbs ("skynde seg") are checked through their base verb
  const wanted = new Set(entries.filter((e) => !e.isExpression).map((e) => (e.pos === 'verb' ? e.lemma.split(' ')[0] : e.lemma)));
  const wantedAdj = new Set(entries.filter((e) => e.pos === 'adjective').map((e) => e.lemma));
  const ppIds = new Map(); // lemma id of a verb whose participle is one of our adjectives -> that adjective
  const idToLemma = new Map();
  for (const line of readFileSync(join(dir, 'lemma.txt'), 'latin1').split(/\r?\n/)) {
    const [, id, base] = line.split('\t');
    if (wanted.has(base)) idToLemma.set(id, base);
  }
  const subset = {};
  const rl = createInterface({ input: createReadStream(join(dir, 'fullformsliste.txt'), { encoding: 'latin1' }) });
  for await (const line of rl) {
    const c = line.split('\t');
    if (wantedAdj.has(c[2]) && c[3].startsWith('adj <perf-part>')) ppIds.set(c[1], c[2]);
    const base = idToLemma.get(c[1]);
    if (!base) continue;
    const tag = c[3].replace(/<[^>]*>/g, '').replace(/\bnormert\b/g, '').replace(/\s+/g, ' ').trim();
    (subset[base] ??= new Set()).add(`${c[2]}\t${tag}`);
  }
  // second pass: participle adjectives (skuffet, stengt ...) are checked against their verb's participle forms
  const rl2 = createInterface({ input: createReadStream(join(dir, 'fullformsliste.txt'), { encoding: 'latin1' }) });
  for await (const line of rl2) {
    const c = line.split('\t');
    const adj = ppIds.get(c[1]);
    if (!adj || !c[3].startsWith('adj <perf-part>')) continue;
    const tag = 'adj pos ' + c[3].replace(/<[^>]*>/g, '').replace(/\bnormert\b/g, '').replace(/^adj/, '').replace(/\s+/g, ' ').trim();
    (subset['pp:' + adj] ??= new Set()).add(`${c[2]}\t${tag}`);
  }
  const out = {};
  for (const k of Object.keys(subset).sort()) out[k] = [...subset[k]].sort();
  writeFileSync(subsetPath, JSON.stringify(out, null, 1) + '\n');
  console.log(`extracted ${Object.keys(out).length} lemmas to ${subsetPath}`);
}

const DERIVED = /(ing|het|sjon|skap|nad)$/;
const VERBOSE = process.argv.includes('--verbose');

// Deliberate deviations from ordbank, with the reason. Key: "lemma|slot|value".
const ACCEPTED = {
  'sentrum|defSg|sentrum': 'normally used without an article ("i sentrum"); ordbank lists only "sentrumet"/"sentret"',
  'verden|defSg|verden': 'the definite form in normal use is "verden" ("hele verden"); ordbank lists only the rare "verdenen"',
};

function check() {
  const subset = JSON.parse(readFileSync(subsetPath, 'utf8'));
  let errors = 0, notes = 0;
  const err = (e, m) => { errors++; console.log(`ERROR ${e.id} ${e.lemma} (${e.pos}): ${m}`); };
  const note = (e, m) => { notes++; console.log(`NOTE  ${e.id} ${e.lemma} (${e.pos}): ${m}`); };
  for (const e of entries) {
    if (!['noun', 'verb', 'adjective'].includes(e.pos)) continue;
    const key = e.pos === 'verb' ? e.lemma.split(' ')[0] : e.lemma;
    let src = subset[key] || [];
    if (e.pos === 'adjective' && !src.some((r) => r.split('\t')[1].startsWith('adj'))) src = subset['pp:' + e.lemma] || src;
    const rows = src.map((r) => { const [form, tag] = r.split('\t'); return { form, t: tag.split(' ') }; });
    const has = (...toks) => (r) => toks.every((t) => r.t.includes(t));
    const prefix = { noun: 'subst', verb: 'verb', adjective: 'adj' }[e.pos];
    const mine = rows.filter((r) => r.t[0] === prefix);
    if (!mine.length) { note(e, 'not found in ordbank'); continue; }
    const formsFor = (...toks) => new Set(mine.filter(has(...toks)).map((r) => r.form));
    const expect = (slot, value, ...toks) => {
      if (value == null) return;
      const ok = formsFor(...toks);
      if (!ok.has(value) && !ACCEPTED[`${e.lemma}|${slot}|${value}`]) err(e, `${slot} "${value}" not in ordbank [${[...ok].join(', ') || 'none'}]`);
    };
    if (e.pos === 'noun') {
      const g = new Set(mine.flatMap((r) => r.t.filter((t) => ['mask', 'fem', 'nøyt'].includes(t))));
      const gtok = { en: 'mask', 'ei/en': 'fem', et: 'nøyt' }[e.gender];
      if (e.gender && !g.has(gtok)) err(e, `gender ${e.gender} but ordbank has ${[...g].join('/')}`);
      if (VERBOSE && e.gender === 'en' && g.has('fem') && !DERIVED.test(e.lemma)) note(e, 'ordbank also allows feminine (policy: ei/en)');
      if (e.gender === 'ei/en' && DERIVED.test(e.lemma)) note(e, 'derived noun marked ei/en (policy: en)');
      const gt = gtok ? [gtok] : [];
      expect('defSg', e.forms.defSg, ...gt, 'ent', 'be');
      expect('indefPl', e.forms.indefPl, ...gt, 'fl', 'ub');
      expect('defPl', e.forms.defPl, ...gt, 'fl', 'be');
      if (VERBOSE && e.gender && e.forms.indefPl === null && formsFor(gtok, 'fl', 'ub').size) note(e, `marked without plural; ordbank has ${[...formsFor(gtok, 'fl', 'ub')].join(', ')}`);
    } else if (e.pos === 'verb') {
      const first = (f) => f.split(' ')[0]; // base verb of "skynder seg" etc.
      const pres = mine.filter((r) => r.t.includes('pres') && !r.t.includes('pass')).map((r) => r.form);
      if (!pres.includes(first(e.forms.present))) err(e, `present "${e.forms.present}" not in ordbank [${pres.join(', ')}]`);
      expect('past', first(e.forms.past), 'pret');
      expect('perfect', first(e.forms.perfect.replace(/^har /, '')), 'perf-part');
    } else {
      expect('neuter', e.forms.neuter, 'pos', 'nøyt', 'ub');
      expect('plural', e.forms.plural, 'pos', 'fl');
      expect('comparative', e.forms.comparative, 'komp');
      expect('superlative', e.forms.superlative, 'sup', 'ub');
    }
  }
  console.log(`checked ${entries.length} entries: ${errors} errors, ${notes} notes`);
  process.exitCode = errors ? 1 : 0;
}

const i = process.argv.indexOf('--extract');
if (i > 0) await extract(process.argv[i + 1]);
check();
