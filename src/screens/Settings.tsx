import { useRef, useState } from 'react';
import { buildExportFile, exportFileName, parseImportFile } from '../core/io';
import { NEW_PER_DAY, REVIEW_CAP, SETTING_KEYS } from '../core/settings';
import { useApp } from '../core/store';
import { Link } from '../router';
import { GradingHelp } from '../ui/GradingHelp';

export function SettingsScreen() {
  const { settings, events, setSetting, importEvents } = useApp();
  const [message, setMessage] = useState<string | null>(null);
  const [capText, setCapText] = useState(String(settings.reviewCap));
  const fileInput = useRef<HTMLInputElement>(null);

  const doExport = () => {
    const blob = new Blob([JSON.stringify(buildExportFile(events), null, 1)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = exportFileName();
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const doImport = async (file: File) => {
    try {
      const parsed = parseImportFile(await file.text());
      const added = await importEvents(parsed.events);
      setMessage(
        `Imported ${added} new entr${added === 1 ? 'y' : 'ies'}` +
          (parsed.events.length - added > 0 ? `; ${parsed.events.length - added} were already here` : '') +
          (parsed.skipped ? `; ${parsed.skipped} invalid skipped` : '') +
          '.',
      );
    } catch (e) {
      setMessage(`Import failed: ${e instanceof Error ? e.message : String(e)}`);
    }
    if (fileInput.current) fileInput.current.value = '';
  };

  const saveCap = () => {
    const n = Number(capText);
    if (Number.isFinite(n) && n >= REVIEW_CAP.min && n <= REVIEW_CAP.max) {
      void setSetting(SETTING_KEYS.reviewCap, Math.round(n));
    } else {
      setCapText(String(settings.reviewCap));
      setMessage(`The review cap must be between ${REVIEW_CAP.min} and ${REVIEW_CAP.max}.`);
    }
  };

  return (
    <main className="page">
      <header className="topbar">
        <Link to="/" className="tap small">← Home</Link>
        <h1>Settings</h1>
      </header>

      <section className="panel">
        <label className="field">
          <span>New words per day</span>
          <select
            value={settings.newPerDay}
            onChange={(e) => setSetting(SETTING_KEYS.newPerDay, Number(e.target.value))}
          >
            {Array.from({ length: NEW_PER_DAY.max - NEW_PER_DAY.min + 1 }, (_, i) => NEW_PER_DAY.min + i).map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>

        <label className="field">
          <span>Reviews per day (cap)</span>
          <input
            type="number"
            inputMode="numeric"
            min={REVIEW_CAP.min}
            max={REVIEW_CAP.max}
            value={capText}
            onChange={(e) => setCapText(e.target.value)}
            onBlur={saveCap}
          />
        </label>

        <div className="field">
          <span>Situations per sentence task</span>
          <div className="row">
            {([3, 5] as const).map((n) => (
              <button
                key={n}
                className={settings.situationsCount === n ? 'choice selected' : 'choice'}
                onClick={() => setSetting(SETTING_KEYS.situationsCount, n)}
              >
                {n}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="panel">
        <details>
          <summary className="tap"><h2 className="inline-h2">How grading works</h2></summary>
          <GradingHelp />
        </details>
      </section>

      <section className="panel">
        <h2>Your progress file</h2>
        <p className="small muted">
          Your progress is stored only in this browser. Export it to keep a copy or move it to another device.
          Importing merges a file into your progress; nothing is lost.
        </p>
        <div className="row">
          <button className="wide" onClick={doExport}>Export</button>
          <button className="wide" onClick={() => fileInput.current?.click()}>Import</button>
        </div>
        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void doImport(f);
          }}
        />
        {message && <p className="notice small">{message}</p>}
      </section>
    </main>
  );
}
