# Content tools (WP3)

Dependency-free Node ESM scripts (Node 22). Run from the project root.

| Command | What it does |
|---|---|
| `node tools/content/check.mjs` | Checks `data/content/a2/paragraphs.json`, `data/content/a2/readings.json` and `data/content/situations.json` against the word lists in `data/levels/`. Prints a summary per file and every problem with its item id. Exits 1 on any error (warnings do not fail). |
| `node tools/content/check.mjs --content <dir>` | Same, for a copy of the content folder (`<dir>/a2/paragraphs.json`, `<dir>/a2/readings.json`, `<dir>/situations.json`). Other options: `--levels <dir>`, `--level a2`, `--allowed <file>`, `--verbose`. |
| `node tools/content/build-paragraphs.mjs [level]` | Rebuilds `data/content/<level>/paragraphs.json` from `source/<level>-paragraphs.txt`. |

Edit paragraphs in the source file, then build and check:
`node tools/content/build-paragraphs.mjs && node tools/content/check.mjs`

Readings and situations are edited directly in their JSON files.

## Paragraph source format (`source/a2-paragraphs.txt`)

A line `# a2-b01-p1` starts a paragraph; the following lines are its text (joined with spaces). A target is written `{surface|order}`, e.g. `{skyndte seg|2}`, and becomes `[[a2-0002|skyndte seg]]`. The `targets` array is generated in order of appearance. Lines starting with `//` are comments.

## What the checker enforces

Paragraphs:
- shape: exactly `id`, `block`, `text`, `targets`; id `a2-bNN-pK` matching the block; unique ids;
- markup: every `[[id|surface]]` well formed, no stray `[`, `]` or `|`, no empty or padded surface;
- each marked id exists in the level and belongs to the paragraph's block; no id marked twice; `targets` equals the set of marked ids;
- the surface is a known form of that word (see below);
- 10 to 14 targets and 60 to 110 words per paragraph; 3 or 4 paragraphs per block, together covering all 40 ids of the block;
- every non-target word is a function word, an A1 word, an A2 word from this block or an earlier one, a number, or an entry of `allowed-extra.json`;
- a capitalised word in mid-sentence (not after . ! ? : or an opening quote) must be on the name list (or be a capitalised data form such as T-banen); names that are also common words (Per, Tom) must be listed too;
- warning (not error): a non-target word that is a form of one of the paragraph's targets, since it would give the answer away.

Readings:
- shape (`id`, `afterOrder`, `title`, `text`, `glosses`, `questions`); one reading for each of `afterOrder` 100, 200, ... 700;
- 150 to 250 words;
- known share at least 95%: function words, A1 words and A2 words with order at or below `afterOrder` count as known; names (from the allow-list) and numbers are exempt from glossing and count as known. The summary also prints the share without names and numbers;
- every other word must be in `glosses` (a gloss matches the word exactly as written, case-insensitive). Transparent words from the allow-list are not exempt here and need a gloss;
- 2 or 3 questions, each with 3 or 4 distinct options and a valid `answer` index;
- warnings: a gloss that is not needed, a question that uses words the reader does not know yet.

Situations: shape (`id`, `no`, `en`), ids `sit-NN`, unique ids and texts, 25 to 35 entries; warning for words above A1.

Allow-list: each entry needs `word` and `reason`; warning if the word is already known.

## Which forms count as known

From the level files: every lemma and every listed form, for A1, A2 and function words. "har " is removed from the `perfect` form only (so the present "har på seg" stays a full phrase).

A derived form never makes a later word known early: if a derived form (imperative, genitive, comparison) is the lemma or a listed form of a word with a higher order, it counts as that later word (imperative "lån" of låne is the noun lån, order 156; likewise smak, pass, skift, lag). Readings also check capitalised words in mid-sentence.

Derived by the checker:
- Verbs (single word): imperative = infinitive without final -e (glemme > glem, spørre > spør); the -e is kept after a consonant + l/n/r/m cluster (åpne, sykle, ordne, bekymre); verbs not ending in -e keep the infinitive (gå, bo). s-passive = infinitive + s, only for infinitives ending in -e (selges). No present participles.
- Multi-word verbs (reflexive and particle verbs): every listed form as a phrase, with "seg" replaced by any of seg/meg/deg/oss/dere, and the imperative of the whole phrase (skynd deg, forsyn dere). A target must mark the whole contiguous phrase ("[[…|bestemte oss]]"); marking the verb part alone is an error. In non-target text the verb part alone counts as known ("Så skyndte jeg meg").
- Expressions: the lemma as a contiguous phrase. If its first word is a verb, that word may take any of its forms (bestilte time, hadde god tid, kom fram). For verbs that are not cards of their own the forms come from a small fixed table in `check.mjs` (skru, slappe, laste, logge, varme, sørge, stole, samle). "seg" may be any reflexive pronoun. Words that only exist inside an expression (tide, nærheten, bekomme, tillegg ...) count as known only inside the whole phrase.
- Nouns: genitive -s of lemma, indefinite plural, definite singular and definite plural (not after s, x, z).
- Adjectives: definite singular = the listed plural form; "lille" for liten. Regular comparative (-ere), superlative (-est, or -st after -ig, -lig, -som) and definite superlative (+e) only when the plural is lemma + e, so the stem is unchanged (sunn > sunnere, viktig > viktigste); for listed irregular superlatives the definite form (+e, e.g. beste, eldste).
- Function words: inflected forms not in the list: mitt, mine, mi, ditt, dine, di, sitt, sine, vårt, våre, hvilket, hvilke, annet, slikt, slike, sånt, sånne, hvert, fleste, eget, egne.
- Numbers: any token of digits (17, 5,5, 12 000, 25–20) and the numerals not in A1 (tretten ... nitten, førti ... nitti, ordinals andre ... tjuende).

Not derived (write the listed form instead): the -en definite form of ei/en nouns (the data gives "boka", "dattera"), "lita", present participles, adjective forms of participles.

## Allow-list (`allowed-extra.json`)

`names`: person and place names used in the texts. `words`: transparent extra words, each with a one-line reason. Keep it short; reword a text rather than adding a word.

## Confusable words (`data/content/a2/confusables.json`)

Groups of near-synonyms that no natural context can separate (see the brief). The checker requires exactly `ids` and `note`, at least two different ids per group, every id in the level, and no id in two groups. It warns (does not fail) when two members of one group are targets in the same paragraph, because the app never blanks them together.
