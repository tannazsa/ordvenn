import { useState } from 'react';
import type { Direction, ReviewRating, Word } from '../data-types';
import { displayLemma } from '../core/placement';
import { nextCard } from '../core/scheduler';
import { useApp } from '../core/store';
import { Link } from '../router';
import { FormsList } from '../ui/FormsList';
import { ReportLink } from '../ui/ReportLink';
import { speak, useNorwegianVoice } from '../ui/speech';

const GRADES: { rating: ReviewRating; label: string; className: string }[] = [
  { rating: 1, label: 'Again', className: 'grade again' },
  { rating: 2, label: 'Hard', className: 'grade hard' },
  { rating: 3, label: 'Good', className: 'grade good' },
  { rating: 4, label: 'Easy', className: 'grade easy' },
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

export function Study() {
  const { data, state, recordReview, markKnown, markUnknown } = useApp();
  const [revealed, setRevealed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [count, setCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  /** The word just marked known, so the learner can undo it. */
  const [undo, setUndo] = useState<{ wordId: string; text: string } | null>(null);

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
    if (await run(() => recordReview(word.id, next.direction, rating, 'card'))) {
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
        <div className="grades">
          {GRADES.map((g) => (
            <button key={g.rating} className={g.className} disabled={busy} onClick={() => grade(g.rating)}>
              {g.label}
            </button>
          ))}
        </div>
      ) : (
        <button className="primary wide" onClick={() => setRevealed(true)}>
          Show answer
        </button>
      )}
    </main>
  );
}
