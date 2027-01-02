import { OptionCards, Seg, Stepper, Toggle } from './controls.jsx';
import { PayoutsEditor } from './Payouts.jsx';
import { normalizePayouts } from '../lib/league/payouts.js';
import { byeCount, describePlayoffs, eliminationPlan, PLAYOFF_FORMATS, roundCount, roundName, TIEBREAKS } from '../lib/league/playoffs.js';

// League builder: playoffs after the season (settings.playoffs).
// s: normalized settings; set(patch) normalizes again.
// number: its place on the format page; without one (New league, where it's a
// step of its own) there's no heading.
export default function PlayoffsFields({ s, set, number }) {
  const p = s.playoffs;
  const started = !!p.seeds;
  const put = (patch) => set({ playoffs: { ...p, ...patch } });
  const plan = eliminationPlan(p);
  const setField = (i, n) => put({ fields: p.fields.map((x, j) => (j === i ? n : x)).slice(0, i + 1).concat(p.fields.slice(i + 1).filter((x) => x < n)) });
  return (
    <section className="card">
      {number != null && <h2>{number}. Playoffs</h2>}
      <Toggle label="Playoffs after the season" checked={p.on} onChange={(on) => put({ on })} />
      {!p.on && <p className="hint">The top of the season standings can play it off at the end: a match play bracket, or cuts after each round.</p>}
      {p.on && (
        <>
          {started && <p className="hint fg-warn">The playoffs have started, so the field and format are locked. Undo the start on the Playoffs tab to change them.</p>}
          <fieldset disabled={started} className="plain-fieldset">
            <OptionCards value={p.format} options={PLAYOFF_FORMATS} onChange={(format) => put({ format })} />
            <div className="count-row">
              <div>
                <strong>How many make it?</strong>
                <span className="muted">Top of the season standings</span>
              </div>
              <Stepper label="players in the playoffs" value={p.qualifiers} min={2} max={64} onChange={(qualifiers) => put({ qualifiers })} />
            </div>
            {p.format === 'bracket' ? (
              <p className="hint">
                {byeCount(p.qualifiers) ? `Seeds 1–${byeCount(p.qualifiers)} get a bye into the second round. ` : ''}
                {Array.from({ length: roundCount(p) }, (_, i) => roundName(p, i)).join(', ')}. Each match is {s.net ? 'net' : 'gross'} match play, 1 vs 1{s.unit === 'teams' ? ' (team best ball)' : ''}.
              </p>
            ) : (
              <>
                <p className="label">Each playoff round is</p>
                <Seg
                  value={p.scoring}
                  options={[
                    ['stroke', 'Stroke play'],
                    ['stableford', 'Stableford'],
                  ]}
                  onChange={(scoring) => put({ scoring })}
                />
                {p.fields.slice(1).map((n, k) => (
                  <div className="count-row" key={k}>
                    <div>
                      <strong>{roundName(p, k + 1)}</strong>
                      <span className="muted">Players left</span>
                    </div>
                    <Stepper label={`players in ${roundName(p, k + 1)}`} value={n} min={2} max={p.fields[k] - 1} onChange={(v) => setField(k + 1, v)} />
                  </div>
                ))}
                <div className="row2">
                  {p.fields.length < 6 && p.fields.at(-1) > 2 && (
                    <button type="button" className="btn btn-ghost" onClick={() => put({ fields: [...p.fields, Math.max(2, Math.floor(p.fields.at(-1) / 2))] })}>
                      + Add a round
                    </button>
                  )}
                  {p.fields.length > 1 && (
                    <button type="button" className="btn btn-ghost" onClick={() => put({ fields: p.fields.slice(0, -1) })}>
                      − Remove last round
                    </button>
                  )}
                </div>
                {p.fields.length > 1 && (
                  <div className="count-row">
                    <div>
                      <strong>Top seeds skip round 1</strong>
                      <span className="muted">They start in {roundName(p, 1)}</span>
                    </div>
                    <Stepper label="seeds who skip round 1" value={p.byes} min={0} max={p.fields[1] - 1} onChange={(byes) => put({ byes })} />
                  </div>
                )}
                <ul className="lines po-plan">
                  {plan.map((r, i) => (
                    <li key={i}>
                      <strong>{roundName(p, i)}</strong>: {r.plays} play{i === plan.length - 1 ? ', best score wins' : `, top ${r.advance} move on`}
                      {r.byes ? ` (seeds 1–${r.byes} wait)` : ''}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </fieldset>
          <p className="label">Ties</p>
          <OptionCards value={p.tiebreak} options={TIEBREAKS} onChange={(tiebreak) => put({ tiebreak })} />
          <p className="hint">{describePlayoffs(p)}. Playoff rounds don’t count in the season standings.</p>
          <PayoutsEditor title="Playoff payouts" cfg={normalizePayouts(p.payouts)} entrants={p.qualifiers} onChange={(payouts) => put({ payouts })} />
        </>
      )}
    </section>
  );
}
