// Explains the four grade buttons. Shared by the flashcard screen (behind a
// "?" button) and Settings ("How grading works").

import type { ReviewRating } from '../data-types';

export const GRADING_PROMPT = 'How well did you remember it? Your answer decides when you see this word again.';

/** Plain labels for the FSRS ratings (1 Again, 2 Hard, 3 Good, 4 Easy). */
export const GRADE_LABELS: Record<ReviewRating, string> = {
  1: "Didn't know",
  2: 'Hard',
  3: 'Knew it',
  4: 'Easy',
};

const EXPLANATIONS: [ReviewRating, string][] = [
  [1, "you did not remember it, or got it wrong. The word comes back soon, so press this honestly."],
  [2, 'you remembered it, but only with real effort. It comes back sooner than with Knew it.'],
  [3, 'you remembered it after a moment. This is the usual answer.'],
  [4, 'you knew it at once without thinking. It comes back much later.'],
];

export function GradingHelp() {
  return (
    <div className="grading-help">
      <p>{GRADING_PROMPT}</p>
      <ul>
        {EXPLANATIONS.map(([r, text]) => (
          <li key={r}>
            <strong>{GRADE_LABELS[r]}</strong>: {text}
          </li>
        ))}
      </ul>
      <p className="small muted">Under each button you can see when the word would come back.</p>
    </div>
  );
}
