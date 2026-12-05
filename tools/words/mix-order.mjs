// One-off helper used while drafting: rewrites source list files so that, inside each
// "## theme" section, parts of speech are spread evenly (not 20 nouns in a row).
// The rewritten source order is the study order. Do NOT run this after a level has been
// released, because order is then fixed.
// Usage: node tools/words/mix-order.mjs tools/words/source/a2-1.txt [more files...]
import { readFileSync, writeFileSync } from 'node:fs';

for (const file of process.argv.slice(2)) {
  const out = [];
  let section = [];
  const flush = () => {
    const buckets = {};
    section.forEach((l) => { const pos = l.split('|')[1].trim(); (buckets[pos] ??= []).push(l); });
    const keyed = [];
    for (const list of Object.values(buckets)) list.forEach((l, i) => keyed.push({ l, k: (i + 0.5) / list.length }));
    keyed.sort((a, b) => a.k - b.k); // stable: ties keep section order
    out.push(...keyed.map((x) => x.l));
    section = [];
  };
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    if (line.trim() && !line.startsWith('#')) { section.push(line); continue; }
    flush();
    out.push(line);
  }
  flush();
  writeFileSync(file, out.join('\n'));
  console.log(`mixed ${file}`);
}
