// The pages of New league (NewLeague.jsx holds all the state).
// d: the draft; s: its settings; set(patch) changes them.
import { placesFor, POINT_PRESETS, SCORING, scoringOptions, SEASONS, seasonOptions, teamScoreHelp } from '../../lib/league/format.js';
import { leagueFeeCents } from '../../lib/league/fees.js';
import { teamType, TEAM_TYPES } from '../../lib/league/leagueSetup.js';
import { normalizePayouts } from '../../lib/league/payouts.js';
import { describePlayoffs } from '../../lib/league/playoffs.js';
import { formatMoney } from '../../lib/games/money.js';
import { leaguePlan } from '../../lib/plans.js';
import { OptionCards, Seg, Toggle } from '../controls.jsx';
import { HandicapFields, SidesFields, TeamNamesField, TeamScoreField } from '../formatFields.jsx';
import { PayoutsEditor } from '../Payouts.jsx';
import PlayoffsFields from '../PlayoffsFields.jsx';
import { BestWeeksField, PointsTable, RecordFields } from '../SeasonFields.jsx';
import { Part } from '../setup/ReviewStep.jsx';
import StablefordScoring from '../StablefordScoring.jsx';
import { BigCount } from '../tournament/steps.jsx';
import { Disclosure, PageTitle } from '../ui.jsx';

export function PlayersStep({ s, set, free, onTournament }) {
  const plan = leaguePlan(s.fieldSize); // null while plans are off
  return (
    <>
      <PageTitle stop={false} sub="A good guess is fine. You can change it later.">
        How many players?
      </PageTitle>
      <BigCount value={s.fieldSize} min={2} max={200} label="players" onChange={(fieldSize) => set({ fieldSize })} />
      <div className="chips count-chips">
        {[8, 12, 16, 24, 30, 40].map((n) => (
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
              ? `Free: leagues up to ${plan.maxPlayers} players don’t cost anything.`
              : `${plan.maxPlayers ? `Up to ${plan.maxPlayers} players` : 'Any number of players'}: ${formatMoney(plan.cents)} a season, paid by you, never by players. Your first ${plan.trialRounds} rounds are free.`}
        </p>
      )}
      <p className="hint teams-other">
        A league is many rounds over a season, with standings. Just one event?{' '}
        <button type="button" className="text-btn inline" onClick={onTournament}>
          Make a tournament
        </button>
      </p>
    </>
  );
}

export function TeamsStep({ s, set }) {
  const type = teamType(s);
  const teams = s.unit === 'teams';
  return (
    <>
      <PageTitle stop={false}>Singles or teams?</PageTitle>
      <OptionCards value={type} options={TEAM_TYPES} onChange={(k) => set(TEAM_TYPES[k].patch)} />
      {teams && (
        <>
          <p className="hint">
            {s.fieldSize % s.teamSize
              ? `${s.fieldSize} players don’t split evenly into teams of ${s.teamSize}. That’s fine for now; you can add players later.`
              : `${s.fieldSize} players make ${s.fieldSize / s.teamSize === 1 ? '1 team' : `${s.fieldSize / s.teamSize} teams`} of ${s.teamSize}.`}
          </p>
          <TeamNamesField s={s} set={set} />
        </>
      )}
      {s.unit === 'ryder' && (
        <>
          <p className="hint">Name the two teams. About {Math.ceil(s.fieldSize / 2)} players each.</p>
          <SidesFields s={s} set={set} />
        </>
      )}
    </>
  );
}

export function ScoringStep({ s, set }) {
  return (
    <>
      <PageTitle stop={false}>How is each round scored?</PageTitle>
      <OptionCards value={s.scoring} options={SCORING} only={scoringOptions(s.unit)} onChange={(scoring) => set({ scoring })} />
      {s.scoring === 'match' && s.unit !== 'individual' && (
        <p className="hint">
          {s.unit === 'ryder'
            ? 'Two big teams always play match play. You pick the matches and their format for each round.'
            : 'Teams play best ball against another team each round.'}
        </p>
      )}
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
      {s.unit === 'teams' && s.scoring !== 'match' && <TeamScoreField s={s} set={set} />}
      {s.scoring === 'stableford' && (
        <Disclosure title="Stableford points" sub="What a birdie, par or bogey is worth">
          <StablefordScoring value={s.stableford} net={s.net} onChange={(stableford) => set({ stableford })} />
        </Disclosure>
      )}
    </>
  );
}

export function SeasonStep({ s, set }) {
  const places = placesFor(s);
  return (
    <>
      <PageTitle stop={false}>How is the season won?</PageTitle>
      <OptionCards value={s.season} options={SEASONS} only={seasonOptions(s.unit, s.scoring)} onChange={(season) => set({ season })} />
      <div className="rv-options">
        <p className="rv-sub">Optional. These work well as they are.</p>
        {s.season === 'points' && (
          <Disclosure title="Points and majors" sub={`${s.pointsTable[0]} to win, ${places} places. Majors pay ${s.majorMultiplier}×`}>
            <PointsTable s={s} set={set} />
          </Disclosure>
        )}
        <Disclosure title="Best weeks only" value={s.bestOf ? `Best ${s.bestOf}` : 'Off'}>
          <p className="hint">Players can miss a week or two without falling behind.</p>
          <BestWeeksField s={s} set={set} />
        </Disclosure>
      </div>
    </>
  );
}

export function HandicapsStep({ s, set }) {
  return (
    <>
      <PageTitle stop={false} sub="Most leagues leave these as they are.">
        Handicaps
      </PageTitle>
      <HandicapFields s={s} set={set} />
    </>
  );
}

export function PayoutsStep({ d, s, set }) {
  return (
    <>
      <PageTitle stop={false} sub="All optional. Scribble keeps track; players pay you directly.">
        Any money in it?
      </PageTitle>
      <label className="field money">
        <span>Season fee per player</span>
        <div className="money-input">
          <span>$</span>
          <input inputMode="decimal" placeholder="0" value={d.raw.fee ?? ''} onChange={(e) => set({ fee: e.target.value })} />
        </div>
      </label>
      <p className="hint">You’ll mark who has paid under League fees.</p>
      <div className="side-games-edit">
        <PayoutsEditor
          title="Season payouts"
          cfg={normalizePayouts(s.payouts)}
          entrants={s.season === 'points' ? s.fieldSize : 0}
          onChange={(payouts) => set({ payouts })}
        />
        <PayoutsEditor
          title={s.season === 'points' ? 'Payouts every regular round' : 'Payouts every round'}
          cfg={s.roundPayouts.regular}
          entrants={s.fieldSize}
          onChange={(regular) => set({ roundPayouts: { ...s.roundPayouts, regular } })}
        />
        {s.season === 'points' && (
          <PayoutsEditor
            title="Payouts for majors"
            cfg={s.roundPayouts.major}
            entrants={s.fieldSize}
            onChange={(major) => set({ roundPayouts: { ...s.roundPayouts, major } })}
          />
        )}
      </div>
      {s.season === 'points' && s.roundPayouts.regular.on && !s.roundPayouts.major.on && <p className="hint">Majors pay like regular rounds unless you turn on their own.</p>}
    </>
  );
}

export function PlayoffsStep({ s, set }) {
  return (
    <>
      <PageTitle stop={false}>Playoffs at the end?</PageTitle>
      <PlayoffsFields s={s} set={set} />
    </>
  );
}

const lower = (label) => (label === 'Stableford' ? label : label.toLowerCase());

export function ReviewStep({ d, s, set, setTop, goTo, steps, club }) {
  const has = (key) => steps.some((x) => x.key === key);
  const payouts = [
    leagueFeeCents(d.raw) > 0 && `${formatMoney(leagueFeeCents(d.raw))} season fee`,
    normalizePayouts(s.payouts).on && 'Season payouts',
    s.roundPayouts.regular.on && 'Round payouts',
    s.season === 'points' && s.roundPayouts.major.on && 'Payouts for majors',
  ].filter(Boolean);
  return (
    <>
      <PageTitle stop={false}>Name it and check it</PageTitle>
      <label className="field">
        <span>League name</span>
        <input value={d.name} maxLength={80} placeholder="e.g. Tuesday Night League" onChange={(e) => setTop({ name: e.target.value })} />
      </label>
      {club && <p className="hint">For {club.name}. All of its staff can run it.</p>}
      <Toggle label="I’m playing in this league" checked={d.playing} onChange={(playing) => setTop({ playing })} />
      {!d.playing && <p className="hint">You’ll run it (rounds, groups, scores) without being in the standings.</p>}

      <Part title="Players" onEdit={() => goTo('players')}>
        <p className="rv-main">{s.fieldSize} players</p>
      </Part>
      <Part title="Teams" onEdit={() => goTo('teams')}>
        <p className="rv-main">{s.unit === 'ryder' ? `${s.sides[0]} vs ${s.sides[1]}` : TEAM_TYPES[teamType(s)].label}</p>
      </Part>
      <Part title="Scoring" onEdit={() => goTo('scoring')}>
        <p className="rv-main">
          {s.net ? 'Net' : 'Gross'} {lower(SCORING[s.scoring].label)}
        </p>
        {s.unit === 'teams' && s.scoring !== 'match' && <p className="rv-sub">{teamScoreHelp(s.teamScore, s.teamSize)}</p>}
      </Part>
      {has('season') && (
        <Part title="Season" onEdit={() => goTo('season')}>
          <p className="rv-main">{SEASONS[s.season].label}</p>
          <p className="rv-sub">
            {[s.season === 'points' && `${POINT_PRESETS[s.pointsPreset].label} points`, s.bestOf ? `Best ${s.bestOf} weeks count` : 'Every week counts'].filter(Boolean).join(' · ')}
          </p>
        </Part>
      )}
      {has('handicaps') && (
        <Part title="Handicaps" onEdit={() => goTo('handicaps')}>
          <p className="rv-main">
            {s.handicap.allowance}% allowance, {s.handicap.maxHandicap != null ? `max ${s.handicap.maxHandicap}` : 'no max'}
          </p>
        </Part>
      )}
      {has('payouts') && (
        <Part title="Payouts" onEdit={() => goTo('payouts')}>
          <p className="rv-main">{payouts.length ? payouts.join(' · ') : 'None'}</p>
        </Part>
      )}
      {has('playoffs') && (
        <Part title="Playoffs" onEdit={() => goTo('playoffs')}>
          <p className="rv-main">{s.playoffs.on ? describePlayoffs(s.playoffs) : 'None'}</p>
        </Part>
      )}
      {s.season === 'record' && (
        <div className="rv-options">
          <Disclosure title="Points for a win" value={`Win ${s.record.win}, tie ${s.record.tie}, loss ${s.record.loss}`}>
            <RecordFields s={s} set={set} />
          </Disclosure>
        </div>
      )}
      <p className="hint">Next you’ll add players and rounds, and you can write your league rules. You can change any of this later.</p>
    </>
  );
}
