import { useState } from 'react';
import { LEVELS, type LevelId } from '../data-types';
import { buildPlacementItems, scorePlacement, type PlacementItem, type PlacementResult } from '../core/placement';
import { SETTING_KEYS } from '../core/settings';
import { useApp } from '../core/store';
import { navigate } from '../router';

const LEVEL_NAMES: Record<LevelId, string> = { a1: 'A1', a2: 'A2', b1: 'B1', b2: 'B2' };

function LevelPicker({ value, onPick }: { value: LevelId | null; onPick: (l: LevelId) => void }) {
  const { data } = useApp();
  return (
    <div className="level-picker">
      {LEVELS.map((l) => {
        const available = data.levels[l].available;
        return (
          <button
            key={l}
            className={value === l ? 'choice selected' : 'choice'}
            disabled={!available}
            onClick={() => onPick(l)}
          >
            {LEVEL_NAMES[l]}
            {!available && <span className="small muted"> coming later</span>}
          </button>
        );
      })}
    </div>
  );
}

export function Placement() {
  const { data, setSetting } = useApp();
  const [level, setLevel] = useState<LevelId | null>(null);
  const [items, setItems] = useState<PlacementItem[]>([]);
  const [answers, setAnswers] = useState<boolean[]>([]);
  const [result, setResult] = useState<PlacementResult | null>(null);
  const [chosen, setChosen] = useState<LevelId | null>(null);

  const start = () => {
    if (!level) return;
    setItems(buildPlacementItems(data, level));
    setAnswers([]);
  };

  const answer = (yes: boolean) => {
    const next = [...answers, yes];
    setAnswers(next);
    if (next.length === items.length && level) {
      const r = scorePlacement(data, level, items, next);
      setResult(r);
      setChosen(r.suggested);
    }
  };

  const confirm = async () => {
    if (!chosen) return;
    await setSetting(SETTING_KEYS.startLevel, chosen);
    await setSetting(SETTING_KEYS.newWordsLevel, chosen);
    await setSetting(SETTING_KEYS.placementDone, true);
    navigate('/');
  };

  if (result && chosen) {
    return (
      <main className="page">
        <h1>Your starting level</h1>
        <p>
          We suggest starting at <strong>{LEVEL_NAMES[result.suggested]}</strong>. You can choose another level.
        </p>
        {result.falseAlarmRate > 0.4 && (
          <p className="notice">You said yes to several made-up words, so this suggestion may be too high.</p>
        )}
        <LevelPicker value={chosen} onPick={setChosen} />
        <p className="small muted">All levels below your starting level will be marked as known.</p>
        <button className="primary wide" onClick={confirm}>
          Start at {LEVEL_NAMES[chosen]}
        </button>
      </main>
    );
  }

  if (items.length > 0) {
    const i = answers.length;
    return (
      <main className="page">
        <p className="small muted">
          {i + 1} of {items.length}
        </p>
        <h1>Do you know this word?</h1>
        <div className="card-face">
          <div className="word-big" lang="nb">{items[i].text}</div>
        </div>
        <div className="row">
          <button className="wide" onClick={() => answer(false)}>No</button>
          <button className="primary wide" onClick={() => answer(true)}>Yes</button>
        </div>
        <p className="small muted">Some of the words are made up. Answer honestly.</p>
      </main>
    );
  }

  return (
    <main className="page">
      <h1>Welcome</h1>
      <p>Pick the level you think you are at. A short check of about 30 words will suggest where to start.</p>
      <LevelPicker value={level} onPick={setLevel} />
      <button className="primary wide" disabled={!level} onClick={start}>
        Start the check
      </button>
      <p className="small">
        <a className="tap" href="#/settings">Have an export file? Import it in Settings.</a>
      </p>
    </main>
  );
}
