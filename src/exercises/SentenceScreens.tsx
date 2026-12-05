// Situation-sentence screens: today's tasks and one task.

import { useEffect, useState } from 'react';
import type { Situation, Word } from '../data-types';
import { displayLemma } from '../core/placement';
import { lapseCount } from '../core/progress';
import { useApp } from '../core/store';
import { Link } from '../router';
import { FormsList } from '../ui/FormsList';
import { ReportLink } from '../ui/ReportLink';
import { ErrorNote, MessagePage, NB_INPUT_PROPS, plural, TopBar, useSaving } from './common';
import { asSentencesDraft, clearDraft, draftKey, loadDraft, saveDraft } from './drafts';
import { pickSituations, sentencesPayload, sentenceTasks, sentenceUsesWord, TASKS_PER_DAY } from './sentences';

/** The word's card: lemma with article, translation, forms and example. */
function WordCard({ word }: { word: Word }) {
  return (
    <div className="card-face word-card">
      <div className="word-big" lang="nb">{displayLemma(word)}</div>
      <div className="translation">
        {word.en}
        {word.sense && <span className="small muted"> ({word.sense})</span>}
      </div>
      <FormsList word={word} />
      {word.example && (
        <div className="example">
          <div lang="nb">{word.example.no}</div>
          <div className="muted">{word.example.en}</div>
        </div>
      )}
    </div>
  );
}

export function SentencesHome() {
  const { data, state } = useApp();
  const tasks = sentenceTasks(state, data, Date.now());
  return (
    <main className="page">
      <TopBar />
      <h1>Hard words</h1>
      <p className="small muted">
        Words you have forgotten three times get a writing task: one sentence per situation. At most {TASKS_PER_DAY} a day.
      </p>
      {data.situations.length === 0 && <p>There are no situations yet, so these tasks are not available.</p>}
      {data.situations.length > 0 && tasks.offered.length === 0 && (
        <p>
          {tasks.leftToday === 0
            ? `You have done ${plural(tasks.doneToday, 'task')} today. ${tasks.waiting > 0 ? `${plural(tasks.waiting, 'more word')} will be offered tomorrow.` : ''}`
            : 'No hard words right now.'}
        </p>
      )}
      {data.situations.length > 0 && tasks.offered.length > 0 && (
        <ul className="ex-list">
          {tasks.offered.map((h) => {
            const w = data.wordsById.get(h.wordId)!;
            return (
              <li key={h.wordId}>
                <Link to={`/sentences/${encodeURIComponent(h.wordId)}`} className="ex-row">
                  <strong lang="nb">{displayLemma(w)}</strong>
                  <span className="small muted">{w.en}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {tasks.offered.length > 0 && tasks.waiting > 0 && (
        <p className="small muted">{plural(tasks.waiting, 'more word')} will be offered on another day.</p>
      )}
      <Link to="/writing" className="small tap">My writing</Link>
    </main>
  );
}

export function SentencesTask({ wordId }: { wordId: string }) {
  const { data, state } = useApp();
  const [done, setDone] = useState(false);
  // Decided when the task opens, so saving (which ends the word's eligibility) does not hide the form mid-save.
  const [offered] = useState(() => sentenceTasks(state, data, Date.now()).offered.some((h) => h.wordId === wordId));
  const word = data.wordsById.get(wordId);
  if (done) {
    return (
      <MessagePage title="Saved" back="/sentences" backLabel="Hard words">
        <p>Your sentences are saved. You can find them under My writing.</p>
        <Link to="/sentences" className="button primary wide">Back to hard words</Link>
        <Link to="/writing" className="button wide">My writing</Link>
      </MessagePage>
    );
  }
  if (!word) return <MessagePage title="Word not found" back="/sentences" backLabel="Hard words" />;
  if (!offered || data.situations.length === 0) {
    return (
      <MessagePage title="No task for this word now" back="/sentences" backLabel="Hard words">
        <p>This word does not have a writing task right now, or today's limit of {TASKS_PER_DAY} tasks is reached.</p>
      </MessagePage>
    );
  }
  return <SentencesForm word={word} onSaved={() => setDone(true)} />;
}

function SentencesForm({ word, onSaved }: { word: Word; onSaved: () => void }) {
  const { data, state, settings, recordWork } = useApp();
  const key = draftKey('sentences', word.id);
  // The situations and sentences of this tab's unsaved draft, or a fresh random choice.
  const [initial] = useState(() => {
    const draft = loadDraft(key, asSentencesDraft);
    const byId = new Map(data.situations.map((s) => [s.id, s]));
    const restored = draft?.situationIds.map((id) => byId.get(id));
    if (draft && restored && restored.every((s) => s)) {
      return { situations: restored as Situation[], sentences: draft.sentences, restored: draft.sentences.some((s) => s.trim() !== '') };
    }
    const situations = pickSituations(data.situations, settings.situationsCount, Math.random);
    return { situations, sentences: situations.map(() => ''), restored: false };
  });
  const situations = initial.situations;
  const [sentences, setSentences] = useState<string[]>(initial.sentences);

  useEffect(() => {
    saveDraft(key, { situationIds: situations.map((s) => s.id), sentences });
  }, [key, situations, sentences]);
  const { busy, error, run } = useSaving();

  const allFilled = sentences.every((s) => s.trim() !== '');

  const save = async () => {
    if (!allFilled) return;
    const ok = await run(() => recordWork('sentences', word.id, sentencesPayload(word.id, situations, sentences, lapseCount(state, word.id))));
    if (ok) {
      clearDraft(key);
      onSaved();
    }
  };

  return (
    <main className="page">
      <TopBar back="/sentences" backLabel="Hard words" right={<span className="small muted">Writing</span>} />
      <div className="row spread-inline">
        <ReportLink itemId={word.id} context={`${word.lemma} = ${word.en}`} />
      </div>
      <WordCard word={word} />
      <p className="small muted">Write one sentence in Norwegian for each situation, using this word in any form.</p>
      {initial.restored && <p className="small muted">Your unsaved sentences from before were restored.</p>}
      {situations.map((s, i) => {
        const value = sentences[i];
        const missingWord = value.trim() !== '' && !sentenceUsesWord(value, word);
        return (
          <div key={s.id} className="situation">
            <p className="situation-no" lang="nb">
              <strong>{i + 1}.</strong> {s.no}
            </p>
            <p className="small muted">{s.en}</p>
            <textarea
              {...NB_INPUT_PROPS}
              className="ex-textarea"
              rows={2}
              value={value}
              aria-label={`Sentence ${i + 1}`}
              onChange={(e) => setSentences((prev) => prev.map((x, j) => (j === i ? e.target.value : x)))}
            />
            {missingWord && (
              <p className="small warning">
                This sentence does not seem to contain <span lang="nb">{word.lemma}</span> or one of its forms. You can
                still save it.
              </p>
            )}
            <ReportLink itemId={s.id} context={s.no} />
          </div>
        );
      })}
      <ErrorNote error={error} />
      <button className="primary wide" disabled={busy || !allFilled} onClick={save}>
        Save sentences
      </button>
      {!allFilled && <p className="small muted">Write a sentence for every situation to save.</p>}
    </main>
  );
}
