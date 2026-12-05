// The exercises section of the home screen: what is available now, with links.

import { useApp } from '../core/store';
import { Link } from '../router';
import { LEVEL_NAMES, plural } from './common';
import { exerciseOverview } from './overview';
import './exercises.css';

/** At most this many gap-fill blocks are listed; the rest are behind the block list. */
const MAX_BLOCKS_SHOWN = 3;

export function HomeExercisesSection() {
  const { data, state, settings } = useApp();
  const o = exerciseOverview(state, data, Date.now());
  const current = settings.newWordsLevel;
  const noContentYet = current && data.levels[current].available && !o.levelsWithContent.includes(current);
  const multiLevel = o.levelsWithContent.length > 1;
  const lv = (l: keyof typeof LEVEL_NAMES) => (multiLevel ? `${LEVEL_NAMES[l]} ` : '');
  const items: { to: string; text: string }[] = [];

  for (const b of o.gapBlocks.slice(0, MAX_BLOCKS_SHOWN)) {
    items.push({ to: `/gapfill/${b.level}/block/${b.block}`, text: `${lv(b.level)}Block ${b.block}: ${plural(b.toDo, 'paragraph')} to do` });
  }
  if (o.gapBlocks.length > MAX_BLOCKS_SHOWN) {
    const more = o.gapBlocks.length - MAX_BLOCKS_SHOWN;
    items.push({ to: `/gapfill/${o.gapBlocks[MAX_BLOCKS_SHOWN].level}`, text: `${plural(more, 'more block')} with paragraphs to do` });
  }
  for (const r of o.readings) {
    items.push({ to: `/reading/${r.level}`, text: `${lv(r.level)}${plural(r.count, 'reading text')} unlocked` });
  }
  if (o.sentenceTasks > 0) {
    items.push({ to: '/sentences', text: `${plural(o.sentenceTasks, 'hard word')} to write about` });
  }

  return (
    <div className="home-exercises">
      {items.length > 0 ? (
        <ul className="ex-list">
          {items.map((it) => (
            <li key={it.to + it.text}>
              <Link to={it.to} className="ex-row">
                <span>{it.text}</span>
                <span aria-hidden="true">›</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted small">Nothing new right now. Exercises unlock as you learn words.</p>
      )}
      {noContentYet && (
        <p className="muted small">
          Gap-fill paragraphs and reading texts for {LEVEL_NAMES[current]} are not available yet.
        </p>
      )}
      <p className="small ex-links">
        {o.levelsWithContent.map((l) => (
          <span key={l}>
            {data.paragraphs[l].length > 0 && <Link to={`/gapfill/${l}`} className="tap">{`${lv(l)}Gap-fill`}</Link>}
            {data.readings[l].length > 0 && <Link to={`/reading/${l}`} className="tap">{`${lv(l)}Reading`}</Link>}
          </span>
        ))}
        <Link to="/sentences" className="tap">Hard words</Link>
        {o.hasWriting && <Link to="/writing" className="tap">My writing</Link>}
      </p>
    </div>
  );
}
