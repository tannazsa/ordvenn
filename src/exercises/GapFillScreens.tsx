// Gap-fill screens: the block list of a level, one block's paragraphs, and
// the exercise itself.

import { useEffect, useMemo, useRef, useState } from 'react';
import type { AppEvent, LevelId } from '../data-types';
import { useApp } from '../core/store';
import { Link } from '../router';
import { ReportLink } from '../ui/ReportLink';
import { wordsInBlock, wordsStillToDo } from '../core/progress';
import { asLevel, ErrorNote, LEVEL_NAMES, MessagePage, NB_INPUT_PROPS, plural, StillToDo, TopBar, useSaving } from './common';
import { clearDraft, draftKey, loadDraft, saveDraft } from './drafts';
import {
  blockInfo,
  blockInfos,
  buildGapExercise,
  checkGaps,
  failureCounts,
  findParagraph,
  gapCheckEvents,
  gapDraft,
  gapWidthCh,
  hasTypedInput,
  restoreGapExercise,
  type BlockInfo,
  type GapResult,
} from './gapfill';
import { plainText } from './markup';
import { leadingPunct } from './text';

/** The block's words that are not done yet, soonest due first. */
function useBlockToDo(level: LevelId, block: number) {
  const { data, state } = useApp();
  return wordsStillToDo(state, data, wordsInBlock(data, level, block).map((w) => w.id));
}

/** The block's words still to do, with due labels (no count). */
function BlockToDoWords({ level, block, max }: { level: LevelId; block: number; max: number }) {
  return <StillToDo items={useBlockToDo(level, block)} max={max} />;
}

/** Status line of a locked block in the list; only the next block to open names its words. */
function LockedBlockText({ level, info, details }: { level: LevelId; info: BlockInfo; details: boolean }) {
  return (
    <span className="small">
      <span className="muted">
        Locked: {plural(info.remaining, 'word')} still to learn{details ? ': ' : ''}
      </span>
      {details && <BlockToDoWords level={level} block={info.block} max={3} />}
    </span>
  );
}

function BlockStatusText({ info }: { info: BlockInfo }) {
  const done = info.paragraphs.filter((p) => p.attempts > 0).length;
  const label = info.status === 'optional' ? 'Optional (you knew most of these words)' : 'Open';
  return (
    <span className="small">
      {label}
      {info.paragraphs.length > 0 && ` · ${done} of ${info.paragraphs.length} paragraphs done`}
    </span>
  );
}

export function GapFillLevel({ levelParam }: { levelParam: string }) {
  const { data, state } = useApp();
  const level = asLevel(levelParam);
  if (!level) return <MessagePage title="Unknown level" />;
  const name = LEVEL_NAMES[level];
  if (!data.levels[level].available) {
    return <MessagePage title={`Gap-fill: ${name}`}><p>There are no words for {name} yet.</p></MessagePage>;
  }
  const blocks = blockInfos(state, data, level);
  const nextLocked = blocks.find((b) => b.status === 'locked')?.block;
  const hasParagraphs = data.paragraphs[level].length > 0;
  return (
    <main className="page">
      <TopBar />
      <h1>Gap-fill: {name}</h1>
      {!hasParagraphs ? (
        <p>There are no gap-fill paragraphs for {name} yet. They will appear here when they are added.</p>
      ) : (
        <p className="small muted">A block opens when you have learned all of its words.</p>
      )}
      {hasParagraphs && (
        <ul className="ex-list">
          {blocks.map((b) => (
            <li key={b.block}>
              {b.status === 'locked' || b.paragraphs.length === 0 ? (
                <div className="ex-row disabled">
                  <strong>Block {b.block}</strong>
                  {b.status === 'locked' ? (
                    <LockedBlockText level={level} info={b} details={b.block === nextLocked} />
                  ) : (
                    <span className="small muted">No paragraphs yet</span>
                  )}
                </div>
              ) : (
                <Link to={`/gapfill/${level}/block/${b.block}`} className="ex-row">
                  <strong>Block {b.block}</strong>
                  <BlockStatusText info={b} />
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}

export function GapFillBlock({ levelParam, blockParam }: { levelParam: string; blockParam: string }) {
  const { data, state } = useApp();
  const level = asLevel(levelParam);
  const block = Number(blockParam);
  if (!level || !Number.isInteger(block) || block < 1) return <MessagePage title="Block not found" />;
  const back = `/gapfill/${level}`;
  const info = blockInfo(state, data, level, block);
  if (info.wordCount === 0) return <MessagePage title="Block not found" back={back} backLabel="Blocks" />;
  if (info.status === 'locked') {
    return (
      <MessagePage title={`Block ${block}`} back={back} backLabel="Blocks">
        <p>This block opens when you have learned all of its words. {plural(info.remaining, 'word')} still to go:</p>
        <p>
          <BlockToDoWords level={level} block={info.block} max={8} />
        </p>
      </MessagePage>
    );
  }
  return (
    <main className="page">
      <TopBar back={back} backLabel="Blocks" />
      <h1>
        {LEVEL_NAMES[level]} block {block}
      </h1>
      {info.status === 'optional' && (
        <p className="small muted">Optional: you marked most of these words as known.</p>
      )}
      {info.paragraphs.length === 0 ? (
        <p>There are no paragraphs for this block yet.</p>
      ) : (
        <>
          <p className="small muted">Try every paragraph over time. You can repeat one; the gaps change each time.</p>
          <ul className="ex-list">
            {info.paragraphs.map((p, i) => (
              <li key={p.paragraph.id}>
                <Link to={`/gapfill/${level}/p/${encodeURIComponent(p.paragraph.id)}`} className="ex-row">
                  <strong>Paragraph {i + 1}</strong>
                  <span className="small">
                    {p.attempts === 0 ? (
                      <span className="badge">Not done yet</span>
                    ) : (
                      <span className="muted">
                        Done{p.attempts > 1 ? ` ${p.attempts} times` : ''}
                        {p.lastScore && ` · last ${p.lastScore.score}/${p.lastScore.total}`}
                      </span>
                    )}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </main>
  );
}

export function GapFillParagraph({ levelParam, paragraphId }: { levelParam: string; paragraphId: string }) {
  const { data, state } = useApp();
  const level = asLevel(levelParam);
  const [round, setRound] = useState(0);
  if (!level) return <MessagePage title="Unknown level" />;
  const paragraph = findParagraph(data, level, paragraphId);
  if (!paragraph) {
    return <MessagePage title="Paragraph not found" back={`/gapfill/${level}`} backLabel="Blocks"><p>This paragraph does not exist.</p></MessagePage>;
  }
  const back = `/gapfill/${level}/block/${paragraph.block}`;
  const info = blockInfo(state, data, level, paragraph.block);
  if (info.wordCount === 0) {
    return (
      <MessagePage title="Problem with this paragraph" back={`/gapfill/${level}`} backLabel="Blocks">
        <p>This paragraph belongs to block {paragraph.block}, which has no words. The content is broken; please report it.</p>
        <ReportLink itemId={paragraph.id} context={`block ${paragraph.block} has no words`} />
      </MessagePage>
    );
  }
  if (info.status === 'locked') {
    return (
      <MessagePage title="Not open yet" back={`/gapfill/${level}`} backLabel="Blocks">
        <p>
          This paragraph opens when you have learned every word of block {paragraph.block}. {plural(info.remaining, 'word')}{' '}
          still to go:
        </p>
        <p>
          <BlockToDoWords level={level} block={info.block} max={8} />
        </p>
      </MessagePage>
    );
  }
  return <GapFillExercise key={round} level={level} paragraphId={paragraph.id} back={back} onRepeat={() => setRound((r) => r + 1)} />;
}

function GapFillExercise({ level, paragraphId, back, onRepeat }: { level: LevelId; paragraphId: string; back: string; onRepeat: () => void }) {
  const { data, state, recordMany } = useApp();
  const paragraph = findParagraph(data, level, paragraphId)!;
  const key = draftKey('gapfill', paragraph.id);
  // Chosen once per attempt (or restored from this tab's draft after a reload);
  // later state changes (the reviews saved on check) do not re-choose.
  const [initial] = useState(() => {
    const restored = loadDraft(key, (d) => restoreGapExercise(paragraph, level, data, d));
    // The notice and the new-attempt button only appear when something had been typed;
    // a draft with no input still keeps the same gaps, silently.
    if (restored) return { ...restored, restored: hasTypedInput(restored.answers) };
    const exercise = buildGapExercise(paragraph, level, data, failureCounts(state), Math.random);
    return { exercise, answers: exercise.gaps.map(() => ''), restored: false };
  });
  const exercise = initial.exercise;
  const [answers, setAnswers] = useState<string[]>(initial.answers);
  const [results, setResults] = useState<GapResult[] | null>(null);
  const [saved, setSaved] = useState(false);
  const [focused, setFocused] = useState(0);
  const inputs = useRef<(HTMLInputElement | null)[]>([]);
  // Built once per check, so a retry after a failed save stores the very same events (same ids).
  const events = useRef<AppEvent[] | null>(null);
  const { busy, error, run } = useSaving();

  const gapAt = useMemo(() => new Map(exercise.gaps.map((g, i) => [g.segmentIndex, i])), [exercise]);
  const baseWidth = gapWidthCh(exercise.gaps);

  // The sticky word bank's rendered height, exposed as --bank-h so a focused
  // gap scrolls into view below the bank (scroll-margin-top in exercises.css).
  const pageRef = useRef<HTMLElement | null>(null);
  const bankRef = useRef<HTMLDivElement | null>(null);
  const hasBank = !!exercise.bank && !results && exercise.gaps.length > 0;
  useEffect(() => {
    const page = pageRef.current;
    const bank = bankRef.current;
    if (!page) return;
    if (!bank) {
      page.style.setProperty('--bank-h', '0px');
      return;
    }
    const update = () => page.style.setProperty('--bank-h', `${bank.getBoundingClientRect().height}px`);
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update);
    ro.observe(bank);
    return () => ro.disconnect();
  }, [hasBank]);

  // Keep the unsaved attempt as a draft until it is checked and saved.
  useEffect(() => {
    if (saved || exercise.gaps.length === 0) return;
    saveDraft(key, gapDraft(exercise, answers));
  }, [key, exercise, answers, saved]);

  const newAttempt = () => {
    clearDraft(key);
    onRepeat();
  };

  const setAnswer = (i: number, v: string) => setAnswers((a) => a.map((x, j) => (j === i ? v : x)));

  const insertFromBank = (lemma: string) => {
    if (results) return;
    setAnswer(focused, lemma);
    inputs.current[focused]?.focus();
  };

  const check = async () => {
    const res = results ?? checkGaps(exercise.gaps, answers);
    setResults(res);
    events.current ??= gapCheckEvents(paragraph.id, res);
    const toSave = events.current;
    await run(async () => {
      await recordMany(toSave); // one transaction: all of the attempt or nothing
      clearDraft(key);
      setSaved(true);
    });
  };

  const score = results ? results.filter((r) => r.correct).length : 0;
  const allFilled = answers.every((a) => a.trim() !== '');

  return (
    <main className="page" ref={pageRef}>
      <TopBar back={back} backLabel={`Block ${paragraph.block}`} right={<span className="small muted">Gap-fill</span>} />
      <div className="row spread-inline">
        <ReportLink itemId={paragraph.id} context={plainText(paragraph.text)} />
      </div>
      {exercise.malformed && (
        <p className="notice small">Part of this text could not be read correctly. Please report it with the link above.</p>
      )}
      {initial.restored && !results && (
        <p className="small muted">Your unsaved answers from before were restored.</p>
      )}
      {exercise.gaps.length === 0 ? (
        <p>This paragraph has no words to fill in. Please report it with the link above.</p>
      ) : (
        <p className="small muted">
          {exercise.bank
            ? 'Type the word in the right form. Tap a word in the word bank to put its base form in the selected gap, then change it as needed.'
            : 'Type the missing word in the right form.'}
        </p>
      )}

      {exercise.bank && !results && exercise.gaps.length > 0 && (
        <div className="bank sticky" ref={bankRef} aria-label="Word bank">
          {exercise.bank.map((b) => (
            <button
              key={b.key}
              className="bank-item"
              lang="nb"
              // Keep focus in the gap so the tap goes to it.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => insertFromBank(b.lemma)}
            >
              {b.text}
            </button>
          ))}
        </div>
      )}

      <div className="gap-text" lang="nb">
        {exercise.segments.map((s, si) => {
          // Punctuation right after a gap is rendered with the gap (no line break between them).
          const prev = exercise.segments[si - 1];
          const afterBlank = prev?.kind === 'target' && (gapAt.has(si - 1) || exercise.masked.has(si - 1));
          if (s.kind === 'text') {
            const text = afterBlank ? s.text.slice(leadingPunct(s.text).length) : s.text;
            return text ? <span key={si}>{text}</span> : null;
          }
          const next = exercise.segments[si + 1];
          const punct = next?.kind === 'text' ? leadingPunct(next.text) : '';
          const mi = exercise.masked.get(si);
          if (mi !== undefined) {
            // A later occurrence of a blanked word: hidden until checked, linked to its gap.
            return (
              <span key={si} className="nowrap">
                {results ? (
                  <span className="masked shown">{s.surface}</span>
                ) : (
                  <span className="masked" aria-label={`same word as gap ${mi + 1}`}>
                    ({mi + 1})
                  </span>
                )}
                {punct}
              </span>
            );
          }
          const gi = gapAt.get(si);
          if (gi === undefined) return <span key={si}>{s.surface}</span>;
          const r = results?.[gi];
          const input = (
            <input
              ref={(el) => {
                inputs.current[gi] = el;
              }}
              {...NB_INPUT_PROPS}
              className={`gap-input${r ? (r.correct ? ' right' : ' wrong') : ''}${focused === gi && !results ? ' focused' : ''}`}
              style={{ width: `${Math.max(baseWidth, answers[gi].length + 2)}ch` }}
              placeholder={String(gi + 1)}
              value={answers[gi]}
              readOnly={!!results}
              aria-label={`Gap ${gi + 1}`}
              onFocus={() => setFocused(gi)}
              onChange={(e) => setAnswer(gi, e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  inputs.current[gi + 1]?.focus();
                }
              }}
            />
          );
          const showAnswer = r && !r.correct;
          return (
            <span key={si} className="gap">
              {showAnswer ? input : <span className="nowrap">{input}{punct}</span>}
              {showAnswer && (
                <span className="nowrap">
                  <span className="gap-answer">{r.gap.answer}</span>
                  {punct}
                </span>
              )}
            </span>
          );
        })}      </div>

      <ErrorNote error={error} />

      {exercise.gaps.length > 0 && (!results || (error && !saved)) && (
        <>
          {!results && !allFilled && <p className="small muted">Empty gaps count as wrong.</p>}
          <button className="primary wide" disabled={busy} onClick={check}>
            {results ? 'Try saving again' : 'Check'}
          </button>
          {!results && initial.restored && (
            <button className="link-button small tap" onClick={newAttempt}>
              Start again with new gaps
            </button>
          )}
        </>
      )}

      {results && (
        <section className="panel">
          <p>
            <strong>
              {score} of {results.length} right
            </strong>
            {!saved && !error && <span className="small muted"> · saving…</span>}
          </p>
          <ul className="result-list">
            {results.map((r, i) => (
              <li key={i} className={r.correct ? 'right' : 'wrong'}>
                <span aria-hidden="true">{r.correct ? '✓' : '✗'}</span>{' '}
                <span lang="nb">{r.gap.answer}</span>
                {!r.correct && (
                  <span className="small muted">
                    {' '}
                    (you wrote: <span lang="nb">{r.given.trim() || '—'}</span>)
                  </span>
                )}
              </li>
            ))}
          </ul>
          {saved && (
            <>
              <button className="primary wide" onClick={newAttempt}>
                Repeat with new gaps
              </button>
              <Link to={back} className="button wide">
                Back to block {paragraph.block}
              </Link>
            </>
          )}
        </section>
      )}
    </main>
  );
}
