// Reading screens: the list of a level's reading texts and one text with
// glosses, questions and a summary box.

import { useEffect, useState } from 'react';
import type { LevelId, Reading } from '../data-types';
import { wordsStillToDo } from '../core/progress';
import { useApp } from '../core/store';
import { Link } from '../router';
import { ReportLink } from '../ui/ReportLink';
import { asLevel, ErrorNote, formatDate, LEVEL_NAMES, MessagePage, NB_INPUT_PROPS, plural, StillToDo, TopBar, useSaving } from './common';
import { asReadingDraft, clearDraft, draftKey, loadDraft, saveDraft } from './drafts';
import { findReading, questionResults, readingInfo, readingInfos, segmentGlosses, SUMMARY_SENTENCES_HINT } from './reading';
import { wordCount } from './text';

export function ReadingLevel({ levelParam }: { levelParam: string }) {
  const { data, state } = useApp();
  const level = asLevel(levelParam);
  if (!level) return <MessagePage title="Unknown level" />;
  const name = LEVEL_NAMES[level];
  if (!data.levels[level].available) {
    return <MessagePage title={`Reading: ${name}`}><p>There are no words for {name} yet.</p></MessagePage>;
  }
  const infos = readingInfos(state, data, level);
  const nextLocked = infos.find((r) => !r.unlocked)?.reading.id;
  const toDoUpTo = (afterOrder: number) =>
    wordsStillToDo(state, data, data.levels[level].words.filter((w) => w.order <= afterOrder).map((w) => w.id));
  return (
    <main className="page">
      <TopBar />
      <h1>Reading: {name}</h1>
      {infos.length === 0 ? (
        <p>There are no reading texts for {name} yet. They will appear here when they are added.</p>
      ) : (
        <>
          <p className="small muted">A text opens when you have learned every word up to it.</p>
          <ul className="ex-list">
            {infos.map((r) =>
              r.unlocked ? (
                <li key={r.reading.id}>
                  <Link to={`/reading/${level}/${encodeURIComponent(r.reading.id)}`} className="ex-row">
                    <strong lang="nb">{r.reading.title}</strong>
                    {r.summary ? (
                      <span className="small muted">Summary saved</span>
                    ) : (
                      <span className="small"><span className="badge">Open</span></span>
                    )}
                  </Link>
                </li>
              ) : (
                <li key={r.reading.id}>
                  <div className="ex-row disabled">
                    <strong lang="nb">{r.reading.title}</strong>
                    <span className="small">
                      <span className="muted">
                        Locked: {plural(r.remaining, 'word')} still to learn{r.reading.id === nextLocked ? ': ' : ''}
                      </span>
                      {r.reading.id === nextLocked && <StillToDo items={toDoUpTo(r.reading.afterOrder)} max={3} />}
                    </span>
                  </div>
                </li>
              ),
            )}
          </ul>
        </>
      )}
    </main>
  );
}

export function ReadingText({ levelParam, readingId }: { levelParam: string; readingId: string }) {
  const { data, state } = useApp();
  const level = asLevel(levelParam);
  if (!level) return <MessagePage title="Unknown level" />;
  const back = `/reading/${level}`;
  const reading = findReading(data, level, readingId);
  if (!reading) {
    return <MessagePage title="Text not found" back={back} backLabel="Reading"><p>This reading text does not exist.</p></MessagePage>;
  }
  const info = readingInfo(state, data, level, reading);
  if (!info.unlocked) {
    return (
      <MessagePage title="Not open yet" back={back} backLabel="Reading">
        <p>This text opens when you have learned every word up to it. {plural(info.remaining, 'word')} still to go:</p>
        <p>
          <StillToDo
            items={wordsStillToDo(state, data, data.levels[level].words.filter((w) => w.order <= reading.afterOrder).map((w) => w.id))}
            max={8}
          />
        </p>
      </MessagePage>
    );
  }
  return <ReadingExercise key={reading.id} level={level} reading={reading} />;
}

function ReadingExercise({ level, reading }: { level: LevelId; reading: Reading }) {
  const { data, state, recordWork } = useApp();
  const saved = readingInfo(state, data, level, reading);
  const questions = reading.questions ?? [];
  const key = draftKey('reading', reading.id);
  // This tab's unsaved draft wins; otherwise answers and text of the latest saved summary are shown.
  const [initial] = useState(() => {
    const draft = loadDraft(key, (d) => asReadingDraft(d, questions.length));
    return {
      restored: !!draft,
      chosen: draft?.chosen ?? questions.map((_, i) => saved.summary?.questions[i]?.chosen ?? null),
      text: draft?.text ?? saved.summary?.text ?? '',
    };
  });
  const [chosen, setChosen] = useState<(number | null)[]>(initial.chosen);
  const [text, setText] = useState(initial.text);
  const [openGloss, setOpenGloss] = useState<number | null>(null);
  const [justSaved, setJustSaved] = useState(false);
  const { busy, error, run } = useSaving();

  const segments = segmentGlosses(reading.text ?? '', reading.glosses ?? []);
  const words = wordCount(text);
  const unchanged =
    saved.summary !== null &&
    text.trim() === saved.summary.text.trim() &&
    chosen.every((c, i) => c === (saved.summary?.questions[i]?.chosen ?? null));

  // Keep unsaved changes (question answers, summary text) as a draft; none when nothing differs from what is saved.
  useEffect(() => {
    if (unchanged || (!saved.summary && !text.trim() && chosen.every((c) => c === null))) clearDraft(key);
    else saveDraft(key, { chosen, text });
  }, [key, chosen, text, unchanged, saved.summary]);

  const save = async () => {
    const ok = await run(() =>
      recordWork('summary', reading.id, { readingId: reading.id, text: text.trim(), questions: questionResults(reading, chosen) }),
    );
    if (ok) {
      clearDraft(key);
      setJustSaved(true);
    }
  };

  return (
    <main className="page">
      <TopBar back={`/reading/${level}`} backLabel="Reading" right={<span className="small muted">Reading</span>} />
      <div className="row spread-inline">
        <ReportLink itemId={reading.id} context={reading.title} />
      </div>
      <h1 lang="nb">{reading.title}</h1>
      {(reading.glosses ?? []).length > 0 && <p className="small muted">Tap an underlined word to see it in English.</p>}
      <div className="reading-text" lang="nb">
        {segments.map((s, i) =>
          s.gloss ? (
            <span key={i}>
              <button
                className="gloss"
                aria-expanded={openGloss === i}
                onClick={() => setOpenGloss(openGloss === i ? null : i)}
              >
                {s.text}
              </button>
              {openGloss === i && (
                <span className="gloss-en" lang="en">
                  {' '}
                  ({s.gloss.en})
                </span>
              )}
            </span>
          ) : (
            <span key={i}>{s.text}</span>
          ),
        )}
      </div>

      {questions.length > 0 && (
        <section>
          <h2>Questions</h2>
          {questions.map((q, qi) => {
            const c = chosen[qi];
            const answered = c !== null && c !== undefined;
            return (
              <div key={qi} className="question">
                <p lang="nb">
                  <strong>{q.q}</strong>
                </p>
                <div className="options">
                  {q.options.map((opt, oi) => {
                    let cls = 'option';
                    if (answered && oi === q.answer) cls += ' right';
                    else if (answered && oi === c) cls += ' wrong';
                    return (
                      <button
                        key={oi}
                        className={cls}
                        lang="nb"
                        disabled={answered}
                        onClick={() => setChosen((prev) => prev.map((x, j) => (j === qi ? oi : x)))}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
                {answered && (
                  <p className={c === q.answer ? 'feedback right' : 'feedback wrong'}>
                    {c === q.answer ? 'Right!' : 'Not quite. The right answer is marked in green.'}
                  </p>
                )}
              </div>
            );
          })}
        </section>
      )}

      <section>
        <h2>Your summary</h2>
        <p className="small muted">Write a short summary in Norwegian. Aim for {SUMMARY_SENTENCES_HINT}.</p>
        {initial.restored && <p className="small muted">Your unsaved changes from before were restored.</p>}
        {saved.summary && saved.summaryTs !== null && (
          <p className="small muted">Last saved {formatDate(saved.summaryTs)}. You can change it and save again.</p>
        )}
        <textarea
          {...NB_INPUT_PROPS}
          className="ex-textarea"
          rows={7}
          value={text}
          aria-label="Summary in Norwegian"
          onChange={(e) => {
            setText(e.target.value);
            setJustSaved(false);
          }}
        />
        <p className="small muted">{plural(words, 'word')}</p>
        <ErrorNote error={error} />
        {justSaved && <p className="small saved-note">Saved. You can find it under My writing.</p>}
        <button className="primary wide" disabled={busy || !text.trim() || unchanged} onClick={save}>
          {saved.summary ? 'Save changes' : 'Save summary'}
        </button>
        <Link to="/writing" className="small tap">My writing</Link>
      </section>
    </main>
  );
}
