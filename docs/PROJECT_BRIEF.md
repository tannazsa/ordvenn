# Norwegian Vocabulary Trainer: project brief

This is the shared context for every agent on the project. Read it fully before starting. Your own task message tells you which work package (WP) is yours. Stay inside it.

## What we are building

A small website where two friends learn Norwegian (Bokmål) vocabulary, A1 to B2. Both are past A1, mostly use phones, and are not developers. The site is a static app (no server). It will later be published with GitHub Pages; for now it only needs to run locally.

**Current milestone: a solo study site for level A2 with all exercises, running locally.** Accounts, syncing and friend features are out of scope for this milestone. Do not build them, but do not make choices that block them (see "Later").

## Hard rules for all agents

- Work only in the directories your WP owns (listed per WP below). Read anything; write only there. If you need a change elsewhere, say so in your final report instead of making it.
- No account creation of any kind. No outward communication with any person or service (no emails, forms, issues, posts). Downloading public data files and npm packages is fine.
- No git commit, no git push. The project manager handles version control.
- No secrets or API keys in the code. The site never calls an AI model at runtime.
- Licensing and attribution are not a concern for this project. Do not spend effort on them.
- Do not add features that are not in this brief. If something seems missing, report it.
- Finish with a report: what you built, how you verified it (commands run and their real results), what is incomplete, and any decision the human must make. Report failures plainly.

## Stack (decided)

- Vite + React + TypeScript, built to static files. Hash-based routing. Mobile-first layout; must be comfortable on a 375 px wide phone screen.
- `ts-fsrs` for review scheduling.
- IndexedDB (via the `idb` package) for storage.
- Vitest for unit tests. `npm run build`, `npm run test` and `npm run lint` (tsc --noEmit is enough) must pass.
- Data tooling: Node scripts (ESM, no build step) under `tools/`.
- UI text in English. Norwegian content in Bokmål.

## Repository layout and ownership

| Path | Contents | Owner |
|---|---|---|
| `src/`, `index.html`, `package.json`, `vite.config.ts`, `tsconfig*.json`, `public/` | The web app | WP1 (core), WP4 (exercise screens under `src/exercises/`) |
| `src/data-types.ts` | TypeScript types for the data contract below | WP1 writes it; others read it |
| `tools/` | Data and content scripts | WP2 (`tools/words/`), WP3 (`tools/content/`) |
| `data/levels/` | Word lists per level | WP2 |
| `data/content/` | Paragraphs, reading texts, situations | WP3 |
| `data/fixtures/` | Small sample data for developing the app before real data exists | WP1 |
| `docs/` | This brief | Project manager |

The app loads data from `data/` at build time (import the JSON) so the built site is self-contained.

## Data contract

### Word lists: `data/levels/<level>.json` (level = a1, a2, b1, b2)

```json
{
  "level": "a2",
  "version": 1,
  "words": [
    {
      "id": "a2-0001",
      "order": 1,
      "lemma": "avtale",
      "pos": "noun",
      "sense": null,
      "gender": "en",
      "forms": { "indefPl": "avtaler", "defSg": "avtalen", "defPl": "avtalene" },
      "en": "appointment, agreement",
      "example": { "no": "Jeg har en avtale med legen klokka to.", "en": "I have an appointment with the doctor at two." },
      "isExpression": false
    }
  ]
}
```

- `id` is permanent. `order` is fixed once a version is released: corrections change a card's content, never its position.
- `pos`: noun, verb, adjective, adverb, preposition, conjunction, pronoun, determiner, interjection, numeral, expression.
- One entry per meaning. A word with two distinct meanings gets two entries, with `sense` holding a short English disambiguator (for example "animal" / "receives").
- `gender` for nouns only: "en", "ei/en" or "et". It is `null` for plural-only nouns (klær, penger, foreldre) and for nouns normally used without an article (the months); the card front then shows no article.
- Reflexive verbs are entered as verbs with "seg" in the lemma and in each form ("skynde seg": "skynder seg", "skyndte seg", "har skyndt seg"), not as expressions.
- Any value inside `forms` may be `null` when the form does not exist (no singular definite for plural-only nouns, no plural for uncountable nouns). The app must show such forms as absent, never as the text "null".
- Verb `perfect` is stored with its auxiliary, for example "har skrevet".
- `forms` by part of speech. Nouns: `indefPl`, `defSg`, `defPl`. Verbs: `present`, `past`, `perfect` (with "har"). Adjectives: `neuter`, `plural`, and `comparative`, `superlative` when irregular. Others: empty object.
- `example.no` should use only words from this level or lower where possible.
- Function words (og, som, det, å, ...) are not cards. They go in `data/levels/function-words.json` as `[{ "lemma", "en", "note" }]` and count as known for every learner.
- Common multi-word expressions (i dag, ha det, i stedet for) are cards with `pos: "expression"` and `isExpression: true`.
- Level sizes (targets, approximate): A1 600, A2 700, B1 1,200, B2 1,500.
- A **block** is 40 consecutive words by `order` (block 1 = orders 1 to 40). The last block of a level may be shorter.

### Gap-fill paragraphs: `data/content/<level>/paragraphs.json`

```json
[
  {
    "id": "a2-b01-p1",
    "block": 1,
    "text": "I går hadde jeg en [[a2-0001|avtale]] med legen. ...",
    "targets": ["a2-0001", "a2-0007"]
  }
]
```

- Target words are marked in the text as `[[wordId|surface form as it appears]]`. The surface form is the correct answer for that gap, inflected as the sentence needs.
- Each block has 3 or 4 paragraphs. Together they must contain every word of the block as a target at least once. Each paragraph has 10 to 14 targets and reads as natural, connected Norwegian, 60 to 110 words long.
- Non-target words must be function words, or words from this level at or before this block, or from lower levels. A small number of very transparent extra words (names, numbers, international words) is acceptable.

### Confusable words: `data/content/<level>/confusables.json`

```json
[
  { "ids": ["a2-0012", "a2-0031"], "note": "nettopp / akkurat: both mean 'just'" }
]
```

- Each entry is a group of two or more word ids from the same level that are near-synonyms no natural context can separate.
- The gap-fill uses it in two ways: a word in the same group as an answer is never drawn as a distractor in that attempt's word bank, and two words of one group are never blanked in the same attempt.
- The file is optional; a missing file means no groups.

### Reading texts: `data/content/<level>/readings.json`

```json
[
  {
    "id": "a2-r01",
    "afterOrder": 100,
    "title": "En travel mandag",
    "text": "...",
    "glosses": [{ "word": "plutselig", "en": "suddenly" }],
    "questions": [{ "q": "Hvorfor kom Anna for sent?", "options": ["...", "...", "..."], "answer": 0 }]
  }
]
```

- One text per 100 words of the level (`afterOrder` 100, 200, ...). 150 to 250 words long.
- At least 95% of the running words must be function words or words with `order` at or below `afterOrder` in this level, or from lower levels. Every other word must be listed in `glosses`.
- Two or three multiple-choice questions, written in Norwegian, with exactly one correct option.

### Situations: `data/content/situations.json`

About 30 general situations, usable with any word: `[{ "id": "sit-01", "no": "Du snakker med en kollega på jobb.", "en": "You are talking to a colleague at work." }]`.

## How studying works (the learning design)

### Starting point
- First visit: the learner picks a starting level and takes a short yes/no check ("Do you know this word?") of about 30 words from that level and the one below, with a few invented non-words mixed in so guessing shows up. The result suggests a starting level; the learner confirms or changes it.
- All levels below the starting level are marked as known.
- Any card has an "I already know this" button. A word marked known is not scheduled as a new card.
- A known word counts as learned for every unlock rule below.

### Flashcards
- Each word starts with one card, Norwegian to English (recognition). The reverse card (English to Norwegian) is added automatically once the first card is well learned (FSRS state "Review" with stability of at least 7 days).
- A card front shows the word (with article for nouns: "en avtale"). The back shows translation, forms, the example sentence, and a button that speaks the Norwegian with the browser's speech synthesis (`nb-NO`). If no Norwegian voice exists, the button is hidden; cards must work fully as text.
- The learner grades each card: Again, Hard, Good, Easy (FSRS ratings).
- Four level sections (A1, A2, B1, B2) are shown for choosing where new words come from; levels without data show as "coming later". Reviews are mixed across all levels.

### Daily load
- New words per day: default 10, setting from 5 to 20.
- Reviews per day: cap, default 60, adjustable.
- Catch-up mode: when due reviews exceed the cap, no new words are introduced until the backlog is under the cap. The home screen says so plainly.

### Exercises and their unlock rules
A word is **done** when it is marked known, or its recognition card has been graded Good or Easy at least twice, or its recognition card has reached FSRS state "Review" (so a single "Easy" on a new word counts). A locked exercise names the words still to do and says when each is next due.

Further rules added after the integration test:
- A word that has a `sense` shows its Norwegian example sentence under the word on the front of the recognition card, so the learner can tell which meaning is asked for without seeing any English.
- A reverse card is introduced no earlier than the local day after its recognition card qualified.
- Unsaved input in an exercise (typed gap answers and the chosen gaps, question answers, text being written) is kept as a draft in `sessionStorage` so a reload does not lose it. Drafts are convenience only and are never the source of truth.
- No two word-bank items may show the same text. Every tappable control is at least 44 px tall.

| Exercise | Unlocks when | What the learner does |
|---|---|---|
| Gap-fill paragraphs | Every word of a block is done | Gets one of the block's paragraphs with 5 of its targets blanked. The 5 are chosen at random, weighted towards words with the most failures. At A1 and A2 a word bank shows the 5 answers in base form plus 2 distractors; the learner types or taps the answer. From B1, no word bank. |
| Reading text | Every word with `order` up to `afterOrder` is done | Reads the text (glossed words tappable), answers the questions, then writes a summary in Norwegian (free text, saved). |
| Situation sentences | A word has lapsed 3 times, summed over both of its cards. A lapse is an "Again" on a card that was already in FSRS state "Review". | Gets 3 situations picked at random from the pool and writes one sentence per situation using the word (free text, saved). At most 2 such tasks per day. A setting allows 5 situations instead of 3. |

- Gap answers are checked against the surface form, ignoring case and surrounding spaces. A wrong gap is recorded as an "Again" review of that word's recognition card; a right one as "Good".
- If more than half the words of a block were marked known, its paragraphs are offered as optional.
- All paragraphs of a block should be attempted over time; show which have been done. A paragraph can be repeated, with a new random choice of gaps.
- Written work (summaries, situation sentences) cannot be checked by the site. It is saved for the learner, and later for a friend to review.
- Every text and card has a small "Report a problem" link that opens a prefilled email draft (`mailto:` with no address) containing the item id.

### Storage rules (important for later syncing)
- The source of truth is an **append-only event log** in IndexedDB. Scheduler state is derived by replaying the log. Never store derived state as the only copy.
- Event types: `review` ({ id, wordId, direction: "no-en" | "en-no", rating: 1-4, ts, deviceId, source: "card" | "gap" }), `known` ({ id, wordId, ts, deviceId }), `unknown` (undo of known), `work` ({ id, kind: "summary" | "sentences" | "gapfill", itemId, payload, ts, deviceId }), `setting` ({ id, key, value, ts, deviceId }).
- Every event has a unique id (UUID) and a device id generated once per browser. Merging two logs must be a simple union by event id, with replay in timestamp order. Write the replay so that this holds, and test it.
- Settings screen has Export (download the whole log as a JSON file) and Import (merge a file into the log by union). Ask the browser for persistent storage (`navigator.storage.persist()`).

## Later (out of scope now, but do not block it)
- Accounts with a six-digit emailed code, Supabase for syncing the event log and for a friend review loop (invite codes, a friend's work locked until you have done the same item, review checklist, comments, revisions).
- A Share button to chat apps.
- Levels B1 and B2 content.

## Work packages for this milestone

| WP | Scope | Writes to | Depends on |
|---|---|---|---|
| WP1 App core | Project scaffold; data types; event log, replay and scheduler with tests; placement check; home screen; flashcard session with daily limits and catch-up mode; level sections; settings with export/import; report link; a tiny fixture data set | `src/` (not `src/exercises/`), root config files, `public/`, `data/fixtures/` | Nothing |
| WP2 Word data | `data/levels/a1.json` (lemma, pos, en, order, id; forms optional), `data/levels/a2.json` (complete cards per the contract, about 700), `function-words.json`; the scripts that built them; a validation script that checks the files against the contract | `tools/words/`, `data/levels/` | Nothing |
| WP3 Content | A2 paragraphs (3 to 4 per block covering every word), A2 reading texts (one per 100 words), the situation pool; a checker script that enforces the coverage and allowed-word rules above using the word lists and their inflected forms | `tools/content/`, `data/content/` | WP2 |
| WP4 Exercises | Gap-fill, reading and situation-sentence screens with their unlock rules, saved work, and tests for the unlock logic | `src/exercises/` plus minimal wiring in `src/` agreed with WP1's structure | WP1, contract only for WP3 |

## Review process

Every WP is reviewed by a separate reviewer agent, who scores it 1 to 10 on each criterion below and lists findings with severity (high, medium, low), file and line where possible, and a concrete fix. The reviewer must run the build and tests (or the validation scripts) and report real results; a score for correctness may not be given without running them.

Criteria for code WPs: (1) Scope: does exactly what the WP says, nothing more, nothing missing. (2) Correctness: build, tests and behaviour. (3) Design fidelity: matches this brief's learning design and storage rules. (4) Quality: readable, simple, tested where it matters, usable on a phone.

Criteria for data and content WPs: (1) Scope. (2) Contract: files validate against the data contract and rules. (3) Language accuracy: correct, natural Bokmål; correct gender, forms and translations (check a stated random sample and report its size and error count). (4) Usefulness for a learner at this level.

The builder fixes the findings and the same reviewer re-scores. This repeats until every criterion is 8 or higher with no open high-severity finding, or the scores stop changing, or 5 rounds have run. The project manager decides when a WP is accepted.
