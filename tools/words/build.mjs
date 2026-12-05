// Builds data/levels/*.json from the hand-curated source lists in tools/words/source/.
// Usage: node tools/words/build.mjs
import { readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { POS_CODES, GENDER_CODES, makeForms, readRows } from './lib.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const srcDir = join(here, 'source');
const outDir = join(here, '..', '..', 'data', 'levels');
mkdirSync(outDir, { recursive: true });

let failed = false;
const fail = (msg) => { console.error('ERROR ' + msg); failed = true; };

function buildLevel(level) {
  const files = readdirSync(srcDir)
    .filter((f) => f === `${level}.txt` || (f.startsWith(`${level}-`) && f.endsWith('.txt')))
    .sort();
  const words = [];
  for (const file of files) {
    for (const { line, cells } of readRows(join(srcDir, file))) {
      const where = `${file}:${line}`;
      const [lemma, posCode, gCode = '', formsCode = '', en = '', sense = '', exNo = '', exEn = ''] = cells;
      const pos = POS_CODES[posCode];
      if (!pos) { fail(`${where}: unknown pos "${posCode}"`); continue; }
      let gender = null;
      if (pos === 'noun') {
        if (!(gCode in GENDER_CODES)) { fail(`${where}: bad gender "${gCode}"`); continue; }
        gender = GENDER_CODES[gCode];
      } else if (gCode) fail(`${where}: gender on non-noun`);
      let forms;
      try { forms = makeForms(lemma, pos, gender, formsCode); } catch (e) { fail(`${where}: ${e.message}`); continue; }
      const order = words.length + 1;
      words.push({
        id: `${level}-${String(order).padStart(4, '0')}`,
        order,
        lemma,
        pos,
        sense: sense || null,
        gender,
        forms,
        en,
        example: exNo ? { no: exNo, en: exEn } : null,
        isExpression: pos === 'expression',
      });
    }
  }
  if (!words.length) return null;
  writeFileSync(join(outDir, `${level}.json`), JSON.stringify({ level, version: 1, words }, null, 2) + '\n');
  console.log(`${level}.json: ${words.length} words from ${files.join(', ')}`);
  return words;
}

for (const level of ['a1', 'a2', 'b1', 'b2']) buildLevel(level);

const fw = readRows(join(srcDir, 'function-words.txt')).map(({ cells: [lemma, en = '', note = ''] }) => ({ lemma, en, note }));
writeFileSync(join(outDir, 'function-words.json'), JSON.stringify(fw, null, 2) + '\n');
console.log(`function-words.json: ${fw.length} entries`);

if (failed) process.exit(1);
