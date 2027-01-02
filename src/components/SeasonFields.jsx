// How the season is won: shared by New league and the format page.
// s: normalized settings; set(patch) changes them.
import { useState } from 'react';
import { MAJOR_MULTIPLIERS, POINT_PRESETS, tableForTier } from '../lib/league/format.js';
import { ordinal } from '../lib/league/payouts.js';
import { NumberField, Seg } from './controls.jsx';

const numberOrNull = (text) => {
  const n = Number(String(text).trim());
  return String(text).trim() === '' || !Number.isFinite(n) ? null : n;
};

export function BestWeeksField({ s, set }) {
  return (
    <label className="field">
      <span>Count only the best weeks</span>
      <select value={s.bestOf ?? ''} onChange={(e) => set({ bestOf: numberOrNull(e.target.value) })}>
        <option value="">Every week counts</option>
        {[4, 5, 6, 8, 10, 12, 15].map((n) => (
          <option key={n} value={n}>
            Best {n} weeks
          </option>
        ))}
      </select>
    </label>
  );
}

export function RecordFields({ s, set }) {
  return (
    <div className="row3">
      {['win', 'tie', 'loss'].map((k) => (
        <label key={k} className="field">
          <span>Points for a {k}</span>
          <input
            inputMode="decimal"
            value={s.record[k]}
            onChange={(e) => set({ record: { ...s.record, [k]: numberOrNull(e.target.value) ?? 0 } })}
          />
        </label>
      ))}
    </div>
  );
}

// Points by finish: a preset, how much majors are worth, and one row per place.
export function PointsTable({ s, set }) {
  const [showAll, setShowAll] = useState(false);
  const major = tableForTier(s, 'major');
  const rows = showAll ? s.pointsTable.length : Math.min(10, s.pointsTable.length);
  const setPlace = (i, v) => set({ pointsPreset: 'custom', pointsTable: s.pointsTable.map((p, j) => (j === i ? v : p)) });

  return (
    <div className="points-setup">
      <p className="hint">
        Like the FedEx Cup: every round is a <strong>Regular</strong> event or a <strong>Major</strong>, and majors pay
        more. You choose which rounds are majors when you add them.
      </p>
      <p className="label">Points style</p>
      <Seg
        value={s.pointsPreset}
        options={Object.entries(POINT_PRESETS).map(([k, v]) => [k, v.label])}
        onChange={(pointsPreset) => set({ pointsPreset })}
      />
      <p className="hint">{POINT_PRESETS[s.pointsPreset].help}</p>
      <p className="label">Majors are worth</p>
      <Seg
        value={s.majorMultiplier}
        options={MAJOR_MULTIPLIERS.map((m) => [m, `${m}×`])}
        onChange={(majorMultiplier) => set({ majorMultiplier })}
      />
      <table className="points-table">
        <thead>
          <tr>
            <th>Finish</th>
            <th>Regular</th>
            <th>Major</th>
          </tr>
        </thead>
        <tbody>
          {s.pointsTable.slice(0, rows).map((p, i) => (
            <tr key={i}>
              <td>{ordinal(i + 1)}</td>
              <td>
                <NumberField
                  aria-label={`Points for ${ordinal(i + 1)}`}
                  value={p}
                  min={0}
                  max={10000}
                  onChange={(v) => setPlace(i, v)}
                />
              </td>
              <td className="muted">{major[i]}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {s.pointsTable.length > 10 && (
        <button type="button" className="btn btn-ghost full" onClick={() => setShowAll((v) => !v)}>
          {showAll ? 'Show top 10' : `Show all ${s.pointsTable.length} places`}
        </button>
      )}
      <p className="hint">Ties split the points for the places they cover. Type in any box to make your own table.</p>
    </div>
  );
}
