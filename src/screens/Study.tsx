import { useState } from 'react';
import type { Direction, ReviewRating, Word } from '../data-types';
import { displayLemma } from '../core/placement';
import { formatDueIn } from '../core/interval';
import { previewDue, reviewTimestamp } from '../core/replay';
import { activeRevealAt, type Reveal } from '../core/reveal';
import { GRADING_PROMPT_UNTIL, gradedCardCount, nextCard } from '../core/scheduler';
import { useApp } from '../core/store';
import { Link } from '../router';
import { FormsList } from '../ui/FormsList';
import { GRADE_LABELS, GRADING_PROMPT, GradingHelp } from '../ui/GradingHelp';
import { ReportLink } from '../ui/ReportLink';
import { speak, useNorwegianVoice } from '../ui/speech';

// FSRS ratings are unchanged (1 Again, 2 Hard, 3 Good, 4 Easy); only the labels are plain words.
const GRADES: { rating: ReviewRating; className: string }[] = [
  { rating: 1, className: 'grade again' },
  { rating: 2, className: 'grade hard' },
  { rating: 3, className: 'grade good' },
  { rating: 4, className: 'grade easy' },
];

function SpeakButton({ text }: { text: string }) {
  const voice = useNorwegianVoice();
  if (!voice) return null;
  return (
    <button className="speak" aria-label={`Listen: ${text}`} onClick={() => speak(text, voice)}>
      Listen
    </button>
  );
}

function CardFront({ word, direction }: { word: Word; direction: Direction }) {
  if (direction === 'no-en') {
    // A word with a sense (one of several meanings) shows its Norwegian
    // example so the learner can tell which meaning is asked, without English.
    return (
      <div>
        <div className="word-big" lang="nb">{displayLemma(word)}</div>
        {word.sense && word.example?.no && (
          <p className="front-example" lang="nb">
            {word.example.no}
          </p>
        )}
      </div>
    );
  }
  return (
    <div className="word-big">
      {word.en}
      {word.sense && <div className="small muted">({word.sense})</div>}
    </div>
  );
}

function CardBack({ word }: { word: Word }) {
  const lemma = displayLemma(word);
  return (
    <div className="card-back">
      <div className="row center">
        <span className="word-big" lang="nb">{lemma}</span>
        <SpeakButton text={lemma} />
      </div>
      <div className="translation">{word.en}</div>
      <div className="small muted">{word.pos}</div>
      <FormsList word={word} />
      {word.example && (
        <div className="example">
          <div className="row">
            <span lang="nb">{word.example.no}</span>
            <SpeakButton text={word.example.no} />
          </div>
          <div className="muted">{word.example.en}</div>
        </div>
      )}
    </div>
  );
}

function GradeButtons(props: {
  /** The captured reveal time: previews and the recorded review both use it. */
  at: number;
  preview: Record<ReviewRating, number>;
  showPrompt: boolean;
  showHelp: boolean;
  onToggleHelp: () => void;
  busy: boolean;
  onGrade: (r: ReviewRating) => void;
}) {
  return (
    <div>
      <div className="grade-prompt">
        {props.showPrompt ? <p className="small">{GRADING_PROMPT}</p> : <span />}
        <button
          className="help-button"
          aria-expanded={props.showHelp}
          aria-label="How grading works"
          onClick={props.onToggleHelp}
        >
          ?
        </button>
      </div>
      {props.showHelp && <GradingHelp />}
      <div className="grades">
        {GRADES.map((g) => (
          <button key={g.rating} className={g.className} disabled={props.busy} onClick={() => props.onGrade(g.rating)}>
            <span className="grade-label">{GRADE_LABELS[g.rating]}</span>
            <span className="grade-when">{formatDueIn(props.at, props.preview[g.rating])}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function Study() {
  const { data, state, recordReview, markKnown, markUnknown } = useApp();
  /** The revealed card and its captured time; see activeRevealAt for when it applies. */
  const [reveal, setReveal] = useState<Reveal | null>(null);
  const [busy, setBusy] = useState(false);
  const [count, setCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  /** The word just marked known, so the learner can undo it. */
  const [undo, setUndo] = useState<{ wordId: string; text: string } | null>(null);
  const [showHelp, setShowHelp] = useState(false);

  const run = async (fn: () => Promise<void>): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    setError(null);
    try {
      await fn();
      return true;
    } catch {
      setError('Your answer could not be saved. Please try again. If this keeps happening, export your progress in Settings.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const undoBanner = undo && (
    <p className="notice small row spread-inline">
      <span>
        Marked <strong lang="nb">{undo.text}</strong> as known.
      </span>
      <button
        className="small-button"
        disabled={busy}
        onClick={async () => {
          if (await run(() => markUnknown(undo.wordId))) {
            setUndo(null);
            setReveal(null);
            setCount((c) => Math.max(0, c - 1));
          }
        }}
      >
        Undo
      </button>
    </p>
  );
  const errorBanner = error && (
    <p className="notice small" role="alert">
      {error}
    </p>
  );

  const next = nextCard(state, data, Date.now());
  const word = next ? data.wordsById.get(next.wordId) : undefined;
  const cardId = next && word ? `${next.wordId}|${next.direction}` : null;
  // Hidden unless this exact card was revealed and no event has been added since.
  const revealedAt = activeRevealAt(reveal, cardId, state.events.length);
  const revealed = revealedAt !== null;
  const setRevealed = (on: boolean) =>
    setReveal(
      on && cardId
        ? { cardId, at: reviewTimestamp(state, Date.now()), eventCount: state.events.length }
        : null,
    );

  if (!next || !word) {
    return (
      <main className="page">
        {undoBanner}
        {errorBanner}
        <h1>Done for now</h1>
        <p>{count > 0 ? `You studied ${count} card${count === 1 ? '' : 's'}.` : 'Nothing is due right now.'}</p>
        <Link to="/" className="button primary wide">Back to home</Link>
      </main>
    );
  }

  const grade = async (rating: ReviewRating) => {
    const ts = revealedAt ?? reviewTimestamp(state, Date.now());
    if (await run(() => recordReview(word.id, next.direction, rating, 'card', ts))) {
      setCount((c) => c + 1);
      setRevealed(false);
      setUndo(null);
    }
  };

  const markAsKnown = async () => {
    if (await run(() => markKnown(word.id))) {
      setCount((c) => c + 1);
      setRevealed(false);
      setUndo({ wordId: word.id, text: displayLemma(word) });
    }
  };

  const label = next.isNew
    ? 'New word'
    : next.isNewReverse
      ? 'New: say it in Norwegian'
      : next.direction === 'en-no'
        ? 'Say it in Norwegian'
        : 'Review';

  return (
    <main className="page">
      <header className="topbar">
        <Link to="/" className="tap small">← Home</Link>
        <span className="small muted">{label}</span>
      </header>
      {undoBanner}
      {errorBanner}

      <div className="row spread-inline">
        <ReportLink itemId={word.id} context={`${word.lemma} = ${word.en}`} />
        <button className="link-button small" disabled={busy} onClick={markAsKnown}>
          I already know this
        </button>
      </div>

      <div className="card-face" key={`${word.id}|${next.direction}`}>
        {revealed ? <CardBack word={word} /> : <CardFront word={word} direction={next.direction} />}
      </div>

      {revealed ? (
        <GradeButtons
          at={revealedAt!}
          preview={previewDue(state, word.id, next.direction, revealedAt!)}
          showPrompt={gradedCardCount(state) < GRADING_PROMPT_UNTIL}
          showHelp={showHelp}
          onToggleHelp={() => setShowHelp((v) => !v)}
          busy={busy}
          onGrade={grade}
        />
      ) : (
        <button className="primary wide reveal" onClick={() => setRevealed(true)}>
          {next.direction === 'no-en'
            ? 'Try to recall the meaning, then show the answer'
            : 'Try to say it in Norwegian, then show the answer'}
        </button>
      )}
    </main>
  );
}
