import { useState } from 'react';
import { LEVELS, type LevelId } from '../data-types';
import { displayLemma } from '../core/placement';
import { doneWordIds, isKnown } from '../core/progress';
import { dailyStatus, nextCard, reviewLimitNotice } from '../core/scheduler';
import { SETTING_KEYS } from '../core/settings';
import { useApp } from '../core/store';
import { HomeExercises } from '../exercises-wiring';
import { Link } from '../router';

const LEVEL_NAMES: Record<LevelId, string> = { a1: 'A1', a2: 'A2', b1: 'B1', b2: 'B2' };

/** Words of a level the learner marked known, with a button to un-mark each. */
function KnownWords({ level }: { level: LevelId }) {
  const { data, state, markUnknown } = useApp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const unmark = async (wordId: string) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await markUnknown(wordId);
    } catch {
      setError('That change could not be saved. Please try again.');
    } finally {
      setBusy(false);
    }
  };
  const words = data.levels[level].words.filter((w) => state.knownMarks.get(w.id) === true);
  if (!words.length) return null;
  return (
    <details className="known-list">
      <summary className="small">Words you marked as known ({words.length})</summary>
      <ul>
        {words.map((w) => (
          <li key={w.id}>
            <span lang="nb">{displayLemma(w)}</span> <span className="small muted">{w.en}</span>
            <button className="small-button" disabled={busy} onClick={() => unmark(w.id)}>
              Not known
            </button>
          </li>
        ))}
      </ul>
      {error && (
        <p className="notice small" role="alert">
          {error}
        </p>
      )}
    </details>
  );
}

export function Home() {
  const { data, state, settings, setSetting } = useApp();
  const now = Date.now();
  const status = dailyStatus(state, data, now);
  const limitNotice = reviewLimitNotice(status);
  const canStudy = nextCard(state, data, now) !== null;
  const startIndex = settings.startLevel ? LEVELS.indexOf(settings.startLevel) : 0;

  return (
    <main className="page">
      <header className="topbar">
        <h1>Norsk</h1>
        <Link to="/settings" className="tap small">Settings</Link>
      </header>

      {data.usingFixtures && (
        <p className="notice small">Sample data is still used for: {data.fixtureParts.join(', ')}.</p>
      )}

      <section className="panel">
        <div className="stats">
          <div>
            <div className="stat">{status.reviewsAvailableNow}</div>
            <div className="small muted">reviews now</div>
          </div>
          <div>
            <div className="stat">{status.newAvailableToday}</div>
            <div className="small muted">new words today</div>
          </div>
        </div>
        {status.reverseAvailableToday > 0 && (
          <p className="small">
            {status.reverseAvailableToday} word{status.reverseAvailableToday === 1 ? '' : 's'} to practise in reverse
            (English to Norwegian) today.
          </p>
        )}
        {status.catchUp && (
          <p className="notice">
            Catch-up mode: you have {status.dueCount} reviews due, more than your daily cap of {status.reviewCap}. No
            new words until the backlog is under the cap.
          </p>
        )}
        {limitNotice && <p className="small">{limitNotice}</p>}
        {canStudy ? (
          <Link to="/study" className="button primary wide">Study</Link>
        ) : status.reviewsOverCap > 0 ? null : (
          <p className="muted">Nothing to study right now. Well done!</p>
        )}
      </section>

      <section>
        <h2>Levels</h2>
        <p className="small muted">Choose where new words come from. Reviews mix all levels.</p>
        {LEVELS.map((l) => {
          const info = data.levels[l];
          if (!info.available) {
            return (
              <div key={l} className="level-row disabled">
                <strong>{LEVEL_NAMES[l]}</strong>
                <span className="muted small">coming later</span>
              </div>
            );
          }
          const belowStart = LEVELS.indexOf(l) < startIndex;
          const done = doneWordIds(state, data, l).size;
          const known = info.words.filter((w) => isKnown(state, data, w.id)).length;
          const selected = settings.newWordsLevel === l;
          return (
            <div key={l} className={selected ? 'level-block selected' : 'level-block'}>
              <div className="level-row-inner">
                <div>
                  <strong>{LEVEL_NAMES[l]}</strong>{' '}
                  <span className="small muted">
                    {done} of {info.words.length} learned{known > 0 && !belowStart ? ` (${known} known)` : ''}
                  </span>
                </div>
                {belowStart ? (
                  <span className="small muted">Known</span>
                ) : selected ? (
                  <span className="small">New words from here</span>
                ) : (
                  <button className="small-button" onClick={() => setSetting(SETTING_KEYS.newWordsLevel, l)}>
                    Use for new words
                  </button>
                )}
              </div>
              {belowStart && (
                <p className="small muted">
                  Counted as known because it is below your starting level (
                  {settings.startLevel ? LEVEL_NAMES[settings.startLevel] : ''}).
                </p>
              )}
              {!belowStart && <KnownWords level={l} />}
            </div>
          );
        })}
      </section>

      {/* WP4: the exercises section is rendered from src/exercises-wiring.tsx */}
      <section>
        <h2>Exercises</h2>
        <HomeExercises />
      </section>
    </main>
  );
}
