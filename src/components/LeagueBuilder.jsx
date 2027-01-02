import { useState } from 'react';
import {
  describeLeague,
  leagueSettings,
  normalizeSettings,
  placesFor,
  teamSizes,
  scoringOptions,
  seasonOptions,
  SCORING,
  SEASONS,
  UNITS,
} from '../lib/league/format.js';
import { OptionCards, Seg, Stepper, Toggle } from './controls.jsx';
import { HandicapFields, SidesFields, TeamNamesField, TeamScoreField } from './formatFields.jsx';
import ConfirmDialog from './ConfirmDialog.jsx';
import StablefordScoring from './StablefordScoring.jsx';
import { PayoutsEditor } from './Payouts.jsx';
import { normalizePayouts } from '../lib/league/payouts.js';
import { playoffsAllowed } from '../lib/league/playoffs.js';
import PlayoffsFields from './PlayoffsFields.jsx';
import { BestWeeksField, PointsTable, RecordFields } from './SeasonFields.jsx';

// Edit an existing league's or tournament's format. New ones are made step by
// step instead (league/NewLeague.jsx, tournament/NewTournament.jsx).
// onSave({ name, settings }) may throw; its message is shown.
export default function LeagueBuilder({ league, club = null, onSave, onCancel, onDelete, onLeaveClub }) {
  const [name, setName] = useState(league.name);
  const [s, setS] = useState(() => leagueSettings(league.settings ?? {}));
  const isTournament = s.kind === 'tournament';
  const noun = isTournament ? 'tournament' : 'league';
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false); // taking it off its club

  const set = (patch) => setS((prev) => normalizeSettings({ ...prev, ...patch }));
  // Payouts (step 3) only for formats with a finishing order, not match play.
  const step = (n) => (s.scoring !== 'match' ? n + 1 : n);

  async function save() {
    if (!name.trim()) return setError(`Give the ${noun} a name.`);
    if (s.season === 'points' && !s.pointsTable.some((n) => n > 0)) return setError('Give at least 1st place some points.');
    if (s.unit === 'ryder' && (!s.sides[0].trim() || !s.sides[1].trim() || s.sides[0].trim() === s.sides[1].trim()))
      return setError('Give the two sides different names.');
    setBusy(true);
    setError('');
    try {
      await onSave({
        name: name.trim(),
        settings: { ...s, sides: s.sides.map((x) => x.trim()) },
      });
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }

  return (
    <div className="screen">
      <div className="topbar">
        <button className="btn btn-ghost" onClick={onCancel}>
          ‹ Back
        </button>
        <h1>{isTournament ? 'Tournament format' : 'League format'}</h1>
        <span />
      </div>

      <section className="card">
        <label className="field">
          <span>{isTournament ? 'Tournament name' : 'League name'}</span>
          <input
            value={name}
            placeholder={isTournament ? 'e.g. Member-Guest 2027' : 'e.g. Tuesday Night League'}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <p className="hint">{describeLeague(s)}</p>
        {isTournament && (
          <>
            <Toggle label="We play it every year" checked={!!s.annual} onChange={(annual) => set({ annual })} />
            <p className="hint">
              {s.annual
                ? 'Annual: when this year is done, Run it again starts next year with the same players. Past years and lifetime records stay.'
                : 'Annual tournaments keep every year’s results and give players lifetime records and championships.'}
            </p>
          </>
        )}
      </section>

      <section className="card">
        <h2>1. Who plays</h2>
        <OptionCards value={s.unit} options={UNITS} onChange={(unit) => set({ unit })} />
        <div className="count-row">
          <div>
            <strong>How many players?</strong>
            <span className="muted">
              {s.unit === 'teams'
                ? `${placesFor(s)} teams of ${s.teamSize}`
                : s.unit === 'ryder'
                  ? `About ${Math.ceil(s.fieldSize / 2)} a side`
                  : s.kind === 'tournament'
                    ? 'Everyone who’ll play'
                    : 'Sets how many places earn points'}
            </span>
          </div>
          <Stepper label="players" value={s.fieldSize} min={2} max={200} onChange={(fieldSize) => set({ fieldSize })} />
        </div>
        {s.unit === 'teams' && (
          <>
            <p className="hint">Players per team</p>
            <Seg value={s.teamSize} options={teamSizes(s.kind).map((n) => [n, `${n}-player teams`])} onChange={(teamSize) => set({ teamSize })} />
          </>
        )}
        {s.unit === 'ryder' && <SidesFields s={s} set={set} />}
      </section>

      <section className="card">
        <h2>2. How each round is scored</h2>
        <OptionCards value={s.scoring} options={SCORING} only={scoringOptions(s.unit, s.kind)} onChange={(scoring) => set({ scoring })} />
        <Seg value={s.net} options={[[true, 'Net (handicaps)'], [false, 'Gross']]} onChange={(net) => set({ net })} />
        {!s.net && <p className="hint">Gross: everyone plays off their real score, so there are no handicap settings.</p>}
        {s.scoring === 'stableford' && (
          <StablefordScoring value={s.stableford} net={s.net} onChange={(stableford) => set({ stableford })} />
        )}
        {s.unit === 'teams' && s.scoring !== 'match' && <TeamScoreField s={s} set={set} />}
        {s.unit === 'teams' && <TeamNamesField s={s} set={set} />}
        {s.scoring === 'match' && s.unit !== 'individual' && (
          <p className="hint">
            {s.unit === 'ryder'
              ? 'Each round you set the matches: singles (1 vs 1) or four-ball (2 vs 2, best ball).'
              : 'Teams play best ball against another team each round.'}
          </p>
        )}
      </section>

      {s.scoring !== 'match' && (
        <section className="card side-games-edit">
          <h2>3. Payouts</h2>
          <p className="hint">
            {isTournament
              ? 'Pay the top places on the final leaderboard, e.g. top 3 of 8. You can change it later on the leaderboard.'
              : 'Pay the top places in the season standings. You can change it later on Standings. Each round can also have its own payouts (round → Manage).'}
          </p>
          <PayoutsEditor
            title="Payouts by place"
            cfg={normalizePayouts(s.payouts)}
            entrants={s.fieldSize && s.season === 'points' ? s.fieldSize : 0}
            onChange={(payouts) => setS((prev) => ({ ...prev, payouts }))}
          />
          {!isTournament && (
            <>
              <p className="hint">Every round can pay its own top places too. Set it once here; a round can still change its own under the round’s Manage.</p>
              <PayoutsEditor
                title={s.season === 'points' ? 'Payouts every regular round' : 'Payouts every round'}
                cfg={s.roundPayouts.regular}
                entrants={s.fieldSize}
                onChange={(regular) => set({ roundPayouts: { ...s.roundPayouts, regular } })}
              />
              {s.season === 'points' && (
                <>
                  <PayoutsEditor
                    title="Payouts for majors"
                    cfg={s.roundPayouts.major}
                    entrants={s.fieldSize}
                    onChange={(major) => set({ roundPayouts: { ...s.roundPayouts, major } })}
                  />
                  {!s.roundPayouts.major.on && <p className="hint">Off: majors pay like regular rounds.</p>}
                </>
              )}
            </>
          )}
        </section>
      )}

      {isTournament ? (
        <section className="card">
          <h2>{step(3)}. Rounds</h2>
          <div className="count-row first">
            <div>
              <strong>How many rounds?</strong>
              <span className="muted">{s.rounds === 1 ? 'A one-day event' : `${s.rounds} rounds, totals add up`}</span>
            </div>
            <Stepper label="rounds" value={s.rounds} min={1} max={10} onChange={(rounds) => set({ rounds })} />
          </div>
          <p className="hint">
            {s.unit === 'ryder'
              ? 'Each round is a session of matches (singles or four-ball). Points add up across rounds, and the board shows every round plus the total, live.'
              : 'The leaderboard is live: every hole entered moves the standings, with each round and the total.'}{' '}
            Each round&apos;s course, day and pairings are under Set up.
          </p>
        </section>
      ) : (
      <section className="card">
        <h2>{step(3)}. Season</h2>
        <OptionCards
          value={s.season}
          options={SEASONS}
          only={seasonOptions(s.unit, s.scoring)}
          onChange={(season) => set({ season })}
        />
        {s.season === 'points' && <PointsTable s={s} set={set} />}
        {(s.season === 'points' || s.season === 'cumulative') && <BestWeeksField s={s} set={set} />}
        {s.season === 'record' && <RecordFields s={s} set={set} />}
      </section>
      )}

      {playoffsAllowed(s) && <PlayoffsFields s={s} set={set} number={step(4)} />}

      {/* Gross scoring doesn't use handicaps, so the step only shows for net. */}
      {s.net && (
        <section className="card">
          <h2>{step(4) + (playoffsAllowed(s) ? 1 : 0)}. Handicaps</h2>
          <HandicapFields s={s} set={set} />
        </section>
      )}

      {error && <div className="card error-box">{error}</div>}
      <button className="btn btn-primary btn-xl" onClick={save} disabled={busy}>
        {busy ? 'Saving…' : 'Save format'}
      </button>

      {club && onLeaveClub && (
        <section className="card">
          <h2>Run by {club.name}</h2>
          <p className="hint">Everyone on the club’s staff can run this {noun}, and players see the club’s name and logo.</p>
          <button type="button" className="btn btn-ghost outline full" onClick={() => setConfirmLeave(true)}>
            Take it off the club
          </button>
          {confirmLeave && (
            <ConfirmDialog
              title={`Take ${league.name} off ${club.name}?`}
              message="You and whoever created it keep running it. The rest of the club’s staff won’t, unless they’re playing, when they stay in as players."
              yes="Take it off"
              no="Keep it"
              busy={busy}
              onNo={() => setConfirmLeave(false)}
              onYes={async () => {
                setBusy(true);
                setError('');
                try {
                  await onLeaveClub();
                } catch (e) {
                  setError(e.message);
                }
                setBusy(false);
                setConfirmLeave(false);
              }}
            />
          )}
        </section>
      )}
      {onDelete && (
        <section className="card danger-zone">
          <h3>Delete {noun}</h3>
          <p className="hint">
            Removes the {noun} for everyone: players, rounds, scores and standings. This can&apos;t be undone.
          </p>
          <button
            className="btn btn-ghost full danger"
            disabled={busy}
            onClick={() => setConfirmDelete(true)}
          >
            Delete this {noun}
          </button>
        </section>
      )}
      {confirmDelete && (
        <ConfirmDialog
          title={`Delete ${league.name}?`}
          message={`Are you sure? Once it's deleted, everything in this ${noun} is gone for everyone: players, rounds, scores and standings. This can't be undone.`}
          yes="Yes, delete"
          no="No, do not delete"
          danger
          busy={busy}
          onNo={() => setConfirmDelete(false)}
          onYes={async () => {
            setBusy(true);
            setError('');
            try {
              await onDelete();
            } catch (e) {
              setError(e.message);
              setBusy(false);
              setConfirmDelete(false);
            }
          }}
        />
      )}
    </div>
  );
}
