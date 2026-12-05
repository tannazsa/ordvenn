#!/usr/bin/env node
// Builds data/content/<level>/paragraphs.json from tools/content/source/<level>-paragraphs.txt.
// Run from anywhere: node tools/content/build-paragraphs.mjs [level]
//
// Source format: a line "# <paragraph id>" starts a paragraph (e.g. "# a2-b01-p1");
// the following non-empty lines are its text. Targets are written as
// {surface|order}, e.g. {skyndte seg|2}, and become [[a2-0002|skyndte seg]].
// Lines starting with "//" are comments.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const level = process.argv[2] || 'a2';
const src = path.join(HERE, 'source', `${level}-paragraphs.txt`);
const out = path.join(ROOT, 'data', 'content', level, 'paragraphs.json');

const paragraphs = [];
let cur = null;
for (const raw of fs.readFileSync(src, 'utf8').split(/\r?\n/)) {
  const line = raw.trim();
  if (!line || line.startsWith('//')) continue;
  const head = line.match(/^#\s*(\S+)$/);
  if (head) {
    cur = { id: head[1], lines: [] };
    paragraphs.push(cur);
    continue;
  }
  if (!cur) throw new Error(`text before the first "# id" line: ${line}`);
  cur.lines.push(line);
}

const result = paragraphs.map(({ id, lines }) => {
  const m = id.match(/-b(\d+)-p\d+$/);
  if (!m) throw new Error(`bad paragraph id ${id}`);
  const targets = [];
  const text = lines.join(' ').replace(/\{([^{}|]+)\|(\d+)\}/g, (_, surface, order) => {
    const wid = `${level}-${String(order).padStart(4, '0')}`;
    targets.push(wid);
    return `[[${wid}|${surface}]]`;
  });
  if (/[{}]/.test(text)) throw new Error(`${id}: unconverted braces in text`);
  return { id, block: Number(m[1]), text, targets };
});

fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(result, null, 2) + '\n');
console.log(`wrote ${result.length} paragraphs to ${path.relative(ROOT, out)}`);
