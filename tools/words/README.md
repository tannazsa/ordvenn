# Word-list tools (WP2)

Dependency-free Node ESM scripts (Node 22). Run from the project root.

| Command | What it does |
|---|---|
| `node tools/words/build.mjs` | Builds `data/levels/a1.json`, `a2.json` and `function-words.json` from the hand-curated lists in `source/`. |
| `node tools/words/validate.mjs [dir]` | Checks every level file and the function-word list against the data contract, prints the per-block composition of card levels (A2 and up) and warns when a block has more than 25 nouns, fewer than 4 adjectives or fewer than 5 verbs. Exits 1 on any error. |
| `node tools/words/check-ordbank.mjs` | Cross-checks gender and every inflected form against Norsk ordbank (Bokmål), using the saved extract `source/ordbank-subset.json`. Reflexive verbs are checked through their base verb, participle adjectives (skuffet, stengt) through their verb's participle forms. Add `--verbose` for policy notes. |
| `node tools/words/check-ordbank.mjs --extract <dir>` | Re-creates the extract from the full ordbank. `<dir>` must hold `fullformsliste.txt` and `lemma.txt` from `20220201_norsk_ordbank_nob_2005.tar.gz` (Språkbanken, https://www.nb.no/sprakbanken/ressurskatalog/oai-nb-no-sbr-5/). Needed after adding new lemmas. |
| `node tools/words/balance-blocks.mjs <level>` | One-off helper that fixed the A2 order for version 1 (block limits). Do not run on a released level. |
| `node tools/words/mix-order.mjs <files>` | Drafting helper used for A1: spreads parts of speech inside each `##` section. Do not run on a released level. |

Regenerate and check: `node tools/words/build.mjs && node tools/words/validate.mjs && node tools/words/check-ordbank.mjs`

**A2 is released as version 1 and its order is frozen.** From now on A2 entries may only be corrected in place: never insert, delete or move lines in the A2 source files, because ids and blocks follow the order.

## Source files (`source/`)

- `a1.txt`, `a2-1.txt` ... `a2-4.txt`: one entry per line, in study order (files of a level are read in name order; A2 files carry `## block N` headers). Columns:
  `lemma | pos | gender | forms | en | sense | example no | example en`.
  - pos codes: `n v adj adv prep conj pron det interj num expr`.
  - gender: `en`, `ei` (written as `ei/en`), `et`, or `-` for nouns normally used without an article (klær, penger, months, nord/sør/øst/vest), which get `gender: null` and `defSg: null`.
  - forms: empty = regular rules in `lib.mjs`; nouns `0` (zero plural) or `-` (no plural); verbs `a` (-et), `te`, `de`, `dde`; or an explicit comma list (nouns indefPl,defSg,defPl; verbs present,past,perfect without "har"; adjectives neuter,plural[,comparative,superlative]); `-` inside a list means the form does not exist (`null`).
  - Multi-word verbs (reflexive and particle verbs: "skynde seg", "kle på seg", "melde seg på") take the code of their first word; the rest is kept in every form ("skynder seg", "skyndte seg", "har skyndt seg").
- `function-words.txt`: `lemma | en | note`.
- `kelly-no.json`: the Kelly Norwegian frequency list used as the starting point.
- `ordbank-subset.json`: ordbank paradigms for our lemmas (generated).

## Conventions in the data

- Verb `perfect` includes "har" ("har skrevet"). Reflexive verbs are verbs with "seg" in the lemma and in every form.
- Nouns without a plural (mat, melk) have `indefPl` and `defPl` set to `null`.
- Feminine: nouns get `ei/en` with an -a definite form (boka, jenta, hytta) when they are traditionally feminine and the -a form is in common use. Nouns that ordbank allows as feminine but where the -en form clearly dominates in writing (kvinne, tid, side, helg, løsning ...) are given as `en`.
- A word is identified by lemma + pos (+ sense). The same lemma may appear twice in a level or across levels only with different pos, or with a `sense` on each entry. A level entry may share a lemma with a function word only if it has a `sense` (e.g. `vår` = spring).
- Accepted deviations from ordbank are listed in `ACCEPTED` in `check-ordbank.mjs` (verden, sentrum: definite form without ending).
- The validator rejects the string "null" in any field; the one exception is the lemma of the numeral "null" (zero).
- Every example must contain its word: the lemma, one of its forms, an imperative or s-form, or for nouns a compound containing it; for multi-word entries a content word of the lemma (inflected or separated is fine).
