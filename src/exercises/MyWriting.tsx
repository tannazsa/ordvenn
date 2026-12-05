// "My writing": saved summaries and sentence sets, newest first, read-only.
// (The later Share and friend-review features attach here.)

import { useState } from 'react';
import { useApp } from '../core/store';
import { Link } from '../router';
import { formatDate, TopBar } from './common';
import { entryText, writingEntries, type WritingEntry } from './writing';

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) return null;
  return (
    <button
      className="small-button"
      onClick={() =>
        navigator.clipboard.writeText(text).then(
          () => setCopied(true),
          () => setCopied(false),
        )
      }
    >
      {copied ? 'Copied' : 'Copy'}
    </button>
  );
}

function Entry({ e }: { e: WritingEntry }) {
  return (
    <article className="panel writing-entry">
      <div className="row spread-inline">
        <span className="small muted">
          {e.kind === 'summary' ? 'Summary' : 'Sentences'} · {formatDate(e.ts)}
        </span>
        <CopyButton text={entryText(e)} />
      </div>
      {e.kind === 'summary' ? (
        <>
          <h2 lang="nb">
            {e.level ? (
              <Link to={`/reading/${e.level}/${encodeURIComponent(e.readingId)}`} className="tap">{e.title}</Link>
            ) : (
              e.title
            )}
          </h2>
          {e.versions > 1 && <p className="small muted">Revised (latest of {e.versions} versions)</p>}
          <p className="writing-text" lang="nb">{e.text}</p>
        </>
      ) : (
        <>
          <h2 lang="nb">{e.lemma}</h2>
          <ol className="writing-sentences">
            {e.items.map((it, i) => (
              <li key={i}>
                {it.situation && <div className="small muted" lang="nb">{it.situation}</div>}
                <div lang="nb" className="writing-text">{it.sentence}</div>
              </li>
            ))}
          </ol>
        </>
      )}
    </article>
  );
}

export function MyWriting() {
  const { data, state } = useApp();
  const entries = writingEntries(state, data);
  return (
    <main className="page">
      <TopBar />
      <h1>My writing</h1>
      {entries.length === 0 ? (
        <p className="muted">Nothing saved yet. Summaries of reading texts and sentences about hard words appear here.</p>
      ) : (
        <>
          <p className="small muted">Your saved summaries and sentences, newest first.</p>
          {entries.map((e) => (
            <Entry key={e.id} e={e} />
          ))}
        </>
      )}
    </main>
  );
}
