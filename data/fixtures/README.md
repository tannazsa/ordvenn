# Fixture data

Small sample data that follows the data contract in `docs/PROJECT_BRIEF.md`, so the app runs before the real files in `data/levels/` and `data/content/` exist. `src/data/load.ts` uses each fixture file only while the matching real file is missing.

- `levels/a2.json`: 47 words, i.e. one full block of 40 plus a short second block of 7. a2-0046 "klær" is a plural-only noun (`gender` null, `defSg` null) and a2-0047 "informasjon" is an uncountable noun (plural forms null). Entries a2-0024 and a2-0025 are the pair "dyr" (adjective, sense "expensive") and "dyr" (noun, sense "animal").
- `content/a2/paragraphs.json`: three paragraphs for block 1 that together cover all 40 of its words.
- `content/a2/readings.json`: one reading text with `afterOrder` 40. Real reading texts come one per 100 words (`afterOrder` 100, 200, ...). With only 45 fixture words, a value of 100 would never unlock, so the fixture uses 40 (the end of block 1) so the reading screen can be developed and tested.
- `content/situations.json`: five situations.
