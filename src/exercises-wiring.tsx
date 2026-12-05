// ===========================================================================
// WP4 WIRING POINT
// The exercise screens (gap-fill, reading, situation sentences, My writing)
// live in src/exercises/ and are owned by WP4. This file is the one place in
// src/ where they are connected to the app:
//
//   1. exerciseRoutes: mounted by the router in src/App.tsx.
//   2. HomeExercises: rendered by src/screens/Home.tsx under "Exercises".
//
// Pure logic (unlock rules, gap selection, checking, qualification) is in
// src/exercises/*.ts with tests; the screens are src/exercises/*.tsx.
//
// Until WP3's content exists, run `npm run dev:fixtures` to use only
// data/fixtures/, and in tests use `fixtureAppData` from src/data/load.ts.
// ===========================================================================

import type { RouteDef } from './router';
import { GapFillBlock, GapFillLevel, GapFillParagraph } from './exercises/GapFillScreens';
import { HomeExercisesSection } from './exercises/HomeExercises';
import { MyWriting } from './exercises/MyWriting';
import { ReadingLevel, ReadingText } from './exercises/ReadingScreens';
import { SentencesHome, SentencesTask } from './exercises/SentenceScreens';

// Each screen is keyed by its params so moving between two items of the same
// route starts a fresh screen (fresh gaps, situations, answers).
export const exerciseRoutes: RouteDef[] = [
  { path: '/gapfill/:level', render: (p) => <GapFillLevel key={p.level} levelParam={p.level} /> },
  {
    path: '/gapfill/:level/block/:block',
    render: (p) => <GapFillBlock key={`${p.level}/${p.block}`} levelParam={p.level} blockParam={p.block} />,
  },
  {
    path: '/gapfill/:level/p/:paragraphId',
    render: (p) => <GapFillParagraph key={`${p.level}/${p.paragraphId}`} levelParam={p.level} paragraphId={p.paragraphId} />,
  },
  { path: '/reading/:level', render: (p) => <ReadingLevel key={p.level} levelParam={p.level} /> },
  {
    path: '/reading/:level/:readingId',
    render: (p) => <ReadingText key={`${p.level}/${p.readingId}`} levelParam={p.level} readingId={p.readingId} />,
  },
  { path: '/sentences', render: () => <SentencesHome /> },
  { path: '/sentences/:wordId', render: (p) => <SentencesTask key={p.wordId} wordId={p.wordId} /> },
  { path: '/writing', render: () => <MyWriting /> },
];

export function HomeExercises() {
  return <HomeExercisesSection />;
}
