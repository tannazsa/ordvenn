// One-off helper used to fix the A2 order for version 1 (review round 1, finding F2).
// Reads the level's source files in order (themed "## " sections), then fills blocks of 40
// in that order and deals items out so that every block meets the limits in BOUNDS below
// (required by the project: nouns <= 25, adjectives >= 4, verbs >= 5).
// It rewrites the source files with "## block N" headers. The order is FROZEN after release:
// do not run this again on a released level.
// Usage: node tools/words/balance-blocks.mjs a2
import { readdirSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const level = process.argv[2];
if (!level) throw new Error('usage: balance-blocks.mjs <level>');
const srcDir = join(dirname(fileURLToPath(import.meta.url)), 'source');
const files = readdirSync(srcDir).filter((f) => f.startsWith(`${level}-`) && f.endsWith('.txt')).sort();

const header = [];
const items = [];
let theme = '';
for (const f of files) {
  for (const line of readFileSync(join(srcDir, f), 'utf8').split(/\r?\n/)) {
    if (line.startsWith('## ')) { theme = line.slice(3).replace(/^block \d+: /, '').trim(); continue; }
    if (!line.trim() || line.startsWith('#')) { if (f === files[0] && !items.length && line.startsWith('#')) header.push(line); continue; }
    items.push({ line, pos: line.split('|')[1].trim(), theme });
  }
}

// Method: themed sections stay whole and in order. Theme-neutral words (the section
// "useful everyday words", "opinions and discussion") form a pool. Walking through the themed words block by block, a
// pool word is slotted in whenever the next themed word would break a limit (too many nouns or
// adjectives) or when the block would otherwise end with too few verbs or adjectives. A
// themed adjective that would exceed the cap waits for the next block. Unused pool words
// end the level. Themed words therefore only shift later; no theme is split up.
const POOL_THEMES = ['useful everyday words', 'opinions and discussion'];
const LIM = { maxN: 24, maxAdj: 9, minV: 5, minAdj: 4 };
const pool = items.filter((x) => POOL_THEMES.includes(x.theme));
const seq = items.filter((x) => !POOL_THEMES.includes(x.theme));
const count = (b, p) => b.filter((x) => x.pos === p).length;
const takePool = (types) => {
  for (const t of types) { const j = pool.findIndex((x) => (t === 'other' ? !['n', 'v', 'adj'].includes(x.pos) : x.pos === t)); if (j >= 0) return pool.splice(j, 1)[0]; }
  return null;
};
const blocks = [];
let block = [];
const waiting = [];
const close = () => { blocks.push(block); block = []; };
while (seq.length || waiting.length) {
  const left = 40 - block.length;
  const needV = Math.max(0, LIM.minV - count(block, 'v'));
  const needA = Math.max(0, LIM.minAdj - count(block, 'adj'));
  let next = null;
  if (left <= needV + needA) next = takePool(needV ? ['v'] : ['adj']) ;
  if (!next && waiting.length && count(block, 'adj') < LIM.maxAdj) next = waiting.shift();
  if (!next && seq.length) {
    const cand = seq[0];
    if (cand.pos === 'n' && count(block, 'n') >= LIM.maxN) next = takePool(['other', 'v', 'adj']);
    else if (cand.pos === 'adj' && count(block, 'adj') >= LIM.maxAdj) { waiting.push(seq.shift()); continue; }
    if (!next) next = seq.shift();
  }
  if (!next) next = waiting.shift();
  block.push(next);
  if (block.length === 40) close();
}
// the rest of the pool, then the last partial block
for (const x of pool) { block.push(x); if (block.length === 40) close(); }
if (block.length) close();

// write back: about five blocks per file
for (const f of files) unlinkSync(join(srcDir, f));
const perFile = 5;
for (let fi = 0; fi * perFile < blocks.length; fi++) {
  const out = fi === 0 ? [...header, ''] : [`# ${level.toUpperCase()} source list, continued. Same columns as ${level}-1.txt.`, ''];
  blocks.slice(fi * perFile, fi * perFile + perFile).forEach((b, k) => {
    const n = fi * perFile + k + 1;
    const themes = [...new Set(b.map((x) => x.theme))].join(' / ');
    out.push(`## block ${n}: ${themes}`, ...b.map((x) => x.line), '');
  });
  writeFileSync(join(srcDir, `${level}-${fi + 1}.txt`), out.join('\n'));
}
console.log(blocks.map((b, i) => `block ${i + 1}: ${b.length} items, n ${count(b, 'n')} v ${count(b, 'v')} adj ${count(b, 'adj')} adv ${count(b, 'adv')} expr ${count(b, 'expr')}`).join('\n'));
