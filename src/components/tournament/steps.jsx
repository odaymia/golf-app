// The steps of New tournament (NewTournament.jsx holds all the state).
// d: the draft; s: its settings; rounds: plannedRounds(d).
import { SCORING, teamScoreHelp } from '../../lib/league/format.js';
import { normalizePayouts } from '../../lib/league/payouts.js';
import { FLIGHT_COUNTS, flightSizes, normalizeFlights } from '../../lib/league/flights.js';
import { MAX_ROUNDS, roundFormatLine, TEAM_TYPES, teamChoices, teamType } from '../../lib/league/tournamentSetup.js';
import { formatMoney } from '../../lib/games/money.js';
import { tournamentPlan } from '../../lib/plans.js';
import { shortDate } from '../../lib/display.js';
import CoursePicker from '../CoursePicker.jsx';
import { OptionCards, Seg, Stepper, Toggle } from '../controls.jsx';
import { HandicapFields, SidesFields, TeamNamesField, TeamScoreField } from '../formatFields.jsx';
import { PayoutsEditor } from '../Payouts.jsx';
import { Part } from '../setup/ReviewStep.jsx';
import StablefordScoring from '../StablefordScoring.jsx';
import { Disclosure, PageTitle } from '../ui.jsx';
import RoundFormatFields from './RoundFormatFields.jsx';

export function PlayersStep({ s, set, free = false }) {
  const plan = tournamentPlan(s.fieldSize); // null until plans go live
  return (
    <>
      <PageTitle stop={false} sub="Count everyone who’ll play. A good guess is fine; you can change it later.">
        How many players?
      </PageTitle>
      <BigCount value={s.fieldSize} min={2} max={200} label="players" onChange={(fieldSize) => set({ fieldSize })} />
      <div className="chips count-chips">
        {[8, 12, 16, 24, 40, 72].map((n) => (
          <button key={n} type="button" aria-pressed={s.fieldSize === n} className={`chip ${s.fieldSize === n ? 'on' : ''}`} onClick={() => set({ fieldSize: n })}>
            {n}
          </button>
        ))}
      </div>
      {plan && (
        <p className="hint center">
          {free
            ? 'Free for you, any size.'
            : plan.free
            ? `Free: tournaments up to ${plan.maxPlayers} players don’t cost anything.`
            : plan.cents == null
              ? 'This is bigger than any tournament plan. A club plan covers any size.'
              : `Up to ${plan.maxPlayers} players: ${formatMoney(plan.cents)}, paid by you, never by players. Your first tournament is free.`}
        </p>
      )}
    </>
  );
}

export function RoundsStep({ s, set }) {
  return (
    <>
      <PageTitle stop={false} sub="Next you’ll pick a day and a course for each one.">
        How many rounds?
      </PageTitle>
      <BigCount value={s.rounds} min={1} max={MAX_ROUNDS} label="rounds" onChange={(rounds) => set({ rounds })} />
      <p className="hint center">{s.rounds === 1 ? 'A one-day tournament.' : 'All the rounds add up to one winner.'}</p>
    </>
  );
}

export function BigCount({ label, ...props }) {
  return (
    <div className="big-count">
      <Stepper label={label} {...props} />
    </div>
  );
}

export function CoursesStep({ rounds, d, setR }) {
  return (
    <>
      <PageTitle stop={false} sub={rounds.length > 1 ? 'Pick the first course and the other rounds follow it. Change any of them.' : null}>
        {rounds.length > 1 ? 'Where is each round?' : 'Where are you playing?'}
      </PageTitle>
      {rounds.map((r, i) => {
        // A course picked earlier that this round could go back to following.
        const before = i > 0 && d.rounds[i].pick !== undefined && rounds.slice(0, i).some((x) => x.pick?.course);
        return (
          <section key={r.id} className="card round-card">
            <h2>Round {i + 1}</h2>
            <div className="row2">
              <label className="field">
                <span>Round name</span>
                <input value={r.name} maxLength={60} onChange={(e) => setR(i, { name: e.target.value })} />
              </label>
              <label className="field">
                <span>Day</span>
                <input type="date" value={r.date} onChange={(e) => setR(i, { date: e.target.value })} />
              </label>
            </div>
            <CoursePicker
              compact
              course={r.pick?.course ?? null}
              teeIdx={r.pick?.teeIdx ?? 0}
              notes={r.sameAs == null ? r.pick?.notes : []}
              onChange={(pick) => setR(i, { pick: pick.course ? pick : null })}
            />
            {r.sameAs != null && <p className="hint">Same as Round {r.sameAs + 1}.</p>}
            {before && (
              <button type="button" className="text-btn" onClick={() => setR(i, { pick: undefined })}>
                Use the same course as the round before
              </button>
            )}
          </section>
        );
      })}
    </>
  );
}

const FORMATS = {
  ...SCORING,
  match: { label: 'Match play', help: 'Two teams, Ryder Cup style. Each round is a set of head-to-head matches, and you pick the format of each round.' },
};

export function FormatsStep({ s, set, rounds, setR }) {
  const match = s.scoring === 'match';
  const many = rounds.length > 1;
  return (
    <>
      <PageTitle stop={false}>What’s the format?</PageTitle>
      <OptionCards value={s.scoring} options={FORMATS} onChange={(scoring) => set({ scoring, unit: scoring === 'match' ? 'ryder' : 'individual' })} />
      <div className="net-pick">
        <Seg
          value={s.net}
          options={[
            [true, 'Net (handicaps)'],
            [false, 'Gross'],
          ]}
          onChange={(net) => set({ net })}
        />
        <p className="hint">{s.net ? 'Players get strokes from their handicap.' : 'Everyone plays off their real score.'}</p>
      </div>
      {match ? (
        rounds.map((r, i) => (
          <section key={r.id} className="card round-card">
            <h2>{r.name.trim() || `Round ${i + 1}`}</h2>
            <p className="muted">{[shortDate(r.date), r.pick?.course?.name].filter(Boolean).join(' · ')}</p>
            <RoundFormatFields value={r} n={r.holes} onChange={({ format, split, points }) => setR(i, { format, split, points })} />
          </section>
        ))
      ) : (
        <>
          {many && (
            <ul className="format-rows" aria-label="Format of each round">
              {rounds.map((r, i) => (
                <li key={r.id}>
                  <span>{r.name.trim() || `Round ${i + 1}`}</span>
                  <strong>{SCORING[s.scoring].label}</strong>
                </li>
              ))}
            </ul>
          )}
          <p className="hint">Next you’ll pick singles, or teams of 2, 4 or 8.</p>
          {many && <p className="hint">Every round is scored the same way, so they add up to one leaderboard.</p>}
          {s.scoring === 'stableford' && (
            <Disclosure title="Stableford points" sub="What a birdie, par or bogey is worth">
              <StablefordScoring value={s.stableford} net={s.net} onChange={(stableford) => set({ stableford })} />
            </Disclosure>
          )}
        </>
      )}
    </>
  );
}

export function TeamsStep({ d, s, set, setTop, goTo }) {
  const type = teamType(d);
  const t = TEAM_TYPES[type];
  if (type === 'ryder')
    return (
      <>
        <PageTitle stop={false} sub={`Match play is two big teams, about ${Math.ceil(s.fieldSize / 2)} players each. You’ll pick who’s on each team next.`}>
          Name the two teams
        </PageTitle>
        <SidesFields s={s} set={set} />
        <p className="hint teams-other">
          Want singles, or teams of 2, 4 or 8? Those go with stroke play or Stableford.{' '}
          <button type="button" className="text-btn inline" onClick={() => goTo(3)}>
            Change the format
          </button>
        </p>
      </>
    );
  const left = t.teamSize ? s.fieldSize % t.teamSize : 0;
  return (
    <>
      <PageTitle stop={false}>Singles or teams?</PageTitle>
      <OptionCards value={type} options={TEAM_TYPES} only={teamChoices(s.scoring)} onChange={(team) => setTop({ team })} />
      {t.teamSize && (
        <>
          <TeamScoreField s={s} set={set} teamSize={t.teamSize} />
          <TeamNamesField s={s} set={set} />
          <p className="hint">
            {s.fieldSize <= t.teamSize
              ? `${s.fieldSize} players is only one team. You need more players for teams of ${t.teamSize}.`
              : left
              ? `${s.fieldSize} players don’t split evenly into teams of ${t.teamSize}: one team would have ${left}.`
              : `${s.fieldSize} players make ${s.fieldSize / t.teamSize} teams of ${t.teamSize}.`}
          </p>
        </>
      )}
      <p className="hint teams-other">
        Want a Ryder Cup, two teams playing matches? That goes with match play.{' '}
        <button type="button" className="text-btn inline" onClick={() => goTo(3)}>
          Change the format
        </button>
      </p>
    </>
  );
}

export function ReviewStep({ d, s, set, setTop, rounds, goTo, club }) {
  const t = TEAM_TYPES[teamType(d)];
  const ryder = t.unit === 'ryder';
  const payouts = normalizePayouts(s.payouts);
  return (
    <>
      <PageTitle stop={false}>Name it and check it</PageTitle>
      <label className="field">
        <span>Tournament name</span>
        <input value={d.name} maxLength={80} placeholder="e.g. Member-Guest 2027" onChange={(e) => setTop({ name: e.target.value })} />
      </label>
      {club && <p className="hint">For {club.name}. All of its staff can run it.</p>}
      <Toggle label="I’m playing in this tournament" checked={d.playing} onChange={(playing) => setTop({ playing })} />
      {!d.playing && <p className="hint">You’ll run it (rounds, groups, scores) without being on the leaderboard.</p>}
      <Toggle label="We play it every year" checked={!!s.annual} onChange={(annual) => set({ annual })} />
      <p className="hint">
        {s.annual
          ? 'Annual: when it’s done, run it again next year with the same players. Every year’s results stay, and everyone gets lifetime records and championships.'
          : 'Turn on for a yearly tournament (a club championship, your group’s Ryder Cup) to keep every year’s results and lifetime records.'}
      </p>

      <Part title="Players" onEdit={() => goTo(0)}>
        <p className="rv-main">{s.fieldSize} players</p>
      </Part>
      <Part title={rounds.length === 1 ? 'Round' : `${rounds.length} rounds`} onEdit={() => goTo(2)}>
        {rounds.map((r, i) => (
          <div key={r.id} className="rv-game">
            <p className="rv-main">
              {r.name.trim() || `Round ${i + 1}`} · {shortDate(r.date)}
            </p>
            <p className="rv-sub">
              {r.pick?.course?.name} · {r.pick?.course && (r.pick.course.tees[r.pick.teeIdx] ?? r.pick.course.tees[0]).name} tees
            </p>
            {ryder && <p className="rv-sub">{roundFormatLine(r, r.holes)}</p>}
          </div>
        ))}
      </Part>
      <Part title="Format" onEdit={() => goTo(3)}>
        <p className="rv-main">
          {s.net ? 'Net' : 'Gross'} {SCORING[s.scoring].label === 'Stableford' ? 'Stableford' : SCORING[s.scoring].label.toLowerCase()}
        </p>
      </Part>
      <Part title="Teams" onEdit={() => goTo(4)}>
        <p className="rv-main">{ryder ? `${s.sides[0]} vs ${s.sides[1]}` : t.label}</p>
        {t.teamSize && <p className="rv-sub">{teamScoreHelp(s.teamScore, t.teamSize)}</p>}
      </Part>

      <div className="rv-options">
        <p className="rv-sub">Optional. You can change these later too.</p>
        {s.net && (
          <Disclosure title="Handicaps" value={`${s.handicap.allowance}%${s.handicap.maxHandicap != null ? `, max ${s.handicap.maxHandicap}` : ''}`}>
            <HandicapFields s={s} set={set} />
          </Disclosure>
        )}
        {t.unit === 'individual' && s.scoring !== 'match' && <FlightsOption s={s} set={set} />}
        {!ryder && (
          <Disclosure title="Payouts" value={payouts.on ? `${payouts.places.length} place${payouts.places.length === 1 ? '' : 's'} paid` : 'Off'}>
            <p className="hint">
              {t.unit === 'individual' && normalizeFlights(s.flights).count
                ? 'Pay the top places in each flight: each flight’s entries make its own purse (a fixed purse is per flight).'
                : 'Pay the top places on the final leaderboard.'}
            </p>
            <PayoutsEditor cfg={payouts} entrants={t.unit === 'individual' ? s.fieldSize : 0} onChange={(next) => set({ payouts: next })} />
          </Disclosure>
        )}
      </div>
    </>
  );
}

// Flights: A, B, C… by handicap index, each with its own leaderboard.
export function FlightsOption({ s, set }) {
  const { count } = normalizeFlights(s.flights);
  const sizes = count ? flightSizes(s.fieldSize, count) : [];
  return (
    <Disclosure title="Flights" value={count ? `${count} flights` : 'Off'}>
      <p className="hint">Split the field by handicap index so players compete with golfers near their level. Lowest indexes play in Flight A.</p>
      <Seg value={count} options={FLIGHT_COUNTS.map((n) => [n, n ? String(n) : 'Off'])} onChange={(n) => set({ flights: { count: n, moved: {} } })} />
      {count > 0 && (
        <p className="hint">
          {sizes.map((n, i) => `${String.fromCharCode(65 + i)}: ${n}`).join(' · ')} players. Each flight gets its own leaderboard
          {normalizePayouts(s.payouts).on ? ' and its own payouts' : ''}. You can move players between flights in Set up.
        </p>
      )}
    </Disclosure>
  );
}
