# Norwegian Vocabulary Trainer

A small website for learning Norwegian (Bokmål) vocabulary, levels A1 to B2. You study flashcards each day; as you learn words, exercises open up: gap-fill paragraphs, short reading texts and writing sentences in everyday situations.

**For now the site runs only on this computer, not on a phone.** Your progress lives in the browser on this computer, so use the same browser each time. Using the site on a phone comes with a later step, when the site is published online.

It needs no account and no internet connection once it is set up.

## Starting the site (Windows)

1. Install Node.js once, if it is not installed: download the "LTS" version from https://nodejs.org and run the installer with the default options.
2. In this folder, double-click **start-site.cmd**.
   - The first time, it downloads what the site needs. This takes a minute or two.
   - It then prepares the site and opens it in your browser at **http://localhost:4173/**.
3. Keep the black window open while you study. Close it to stop the site.

If the window says the site seems to be running already, a window from an earlier start is still open: just open http://localhost:4173/ in your browser, or close that other window and start again.

Next time, just double-click **start-site.cmd** again. Use the same browser each time, because your progress is kept in that browser.

## How studying works

Tap **Study**. Each card shows a Norwegian word: try to recall what it means, then tap the button to show the answer. Then tell the site how well you remembered it:

- **Didn't know**: you did not remember it, or got it wrong. The word comes back soon. Press this honestly; it is how the site knows what to repeat.
- **Hard**: you remembered it, but only with real effort.
- **Knew it**: you remembered it after a moment. This is the usual answer.
- **Easy**: you knew it at once.

Under each button you see when the word would come back. Later, words also come back the other way round (English to Norwegian). If you already know a word well, tap **I already know this**. Settings has the same explanation under **How grading works**.

## Your progress and backups

Your progress lives in the browser (in its site storage), not in this folder. Clearing the browser's site data deletes it.

To make a backup: open the site, tap **Settings**, then **Export**. A file named like `norsk-progress-2026-12-05.json` is downloaded. Keep it somewhere safe.

To restore it, or to move your progress to another browser or computer: open **Settings**, tap **Import** and choose the file. Importing merges the file into what is already there; nothing is lost.

## Where the words and texts are

- `data/levels/`: the word lists per level (`a1.json`, `a2.json`, ...) and `function-words.json`.
- `data/content/`: gap-fill paragraphs, reading texts and situations.
- `data/fixtures/`: a small sample set, used only while a real file is missing.

If you change these files, restart the site with **start-site.cmd** so the change is included.

Every card and text has a **Report a problem** link that opens an email draft with the item's id.

## For developers

`npm run dev` (development server), `npm run dev:fixtures` (only sample data), `npm run test`, `npm run lint`, `npm run build`. See `docs/PROJECT_BRIEF.md` for the design.
