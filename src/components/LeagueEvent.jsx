import { useState } from 'react';
import { deleteEvent, updateEvent } from '../lib/leagueApi.js';
import { roundRobinWeek } from '../lib/league/season.js';
import { entityKey, MATCH_FORMATS, matchFormat } from '../lib/league/event.js';
import { formatIndex } from '../lib/roundSetup.js';
import { pointsText, shortDate, toParText } from '../lib/display.js';
import MatchCard from './MatchCard.jsx';
import { MatchDetail } from './ScoreTable.jsx';
import { useLiveRefresh } from './useLiveRefresh.js';
import { useLiveLeaderboard } from './useLiveLeaderboard.js';
import { useLeagueComputed } from './useLeagueComputed.js';
import { Seg } from './controls.jsx';
import PairingsEditor, { MyTeeTime, TeeSheet } from './PairingsEditor.jsx';
import { SideGamesBoard, SideGamesEditor } from './SideGames.jsx';
import { PayoutsBoard } from './Payouts.jsx';
import RyderLive from './RyderLive.jsx';
import Leaderboard from './Leaderboard.jsx';
import { byStretch, defaultSplit, discrepancies, isSplit, matchLabel, parseSplit, resplitMatchups, roundFormatText, splitMatchups, splitProblem, splitText } from '../lib/league/ryder.js';
import SplitEditor from './SplitEditor.jsx';
import LeagueScore from './LeagueScore.jsx';
import FoursomeGames from './FoursomeGames.jsx';
import { groupOf } from '../lib/league/groups.js';
import { roundField } from '../lib/league/foursomeGames.js';
import LeagueChat, { ChatButton, useChatUnread } from './LeagueChat.jsx';
import { ActionButton, AppHeader, LivePill, PageTitle, StateNote, StatusChip, TextTabs } from './ui.jsx';

// initialTab: 'results' | 'score' | 'manage'; onTab(tab) when it changes.
export default function LeagueEvent({ data, eventId, me, reload, onBack, initialTab = 'results', onTab = () => {} }) {
  const computed = useLeagueComputed(data);
  const event = data.events.find((e) => e.id === eventId);
  const isAdmin = me?.role === 'commissioner';
  const viewer = me?.role === 'viewer'; // watching only: Results, nothing to enter
  const [tab, setTabState] = useState(() =>
    (initialTab === 'score' && (viewer || (event?.status === 'final' && !isAdmin))) || (initialTab === 'manage' && !isAdmin) ? 'results' : initialTab,
  );
  const setTab = (t) => {
    setTabState(t);
    onTab(t);
  };
  const [chat, setChat] = useState(false);
  const chatUnread = useChatUnread(data.league?.id, me?.userId, chat);
  useLiveLeaderboard(data, event, computed, me); // iPhone lock-screen board
  if (!event) return null;
  const result = computed.results[event.id];
  const { settings } = computed;
  const final = event.status === 'final';
  const canScore = !final || isAdmin;

  const leagueName = data.league.name;
  // Short on screen so it never cuts off next to the logo.
  const back = { label: data.league.settings?.kind === 'tournament' ? 'Tournament' : 'League', ariaLabel: `Back to ${leagueName}`, onClick: onBack };
  const chatBtn = me ? <ChatButton unread={chatUnread} onClick={() => setChat(true)} /> : null;
  const chatPanel = chat && (
    <LeagueChat leagueId={data.league.id} title={leagueName} people={data.people ?? data.members} me={me} isAdmin={isAdmin} onClose={() => setChat(false)} />
  );

  if (tab === 'score')
    return (
      <>
        {chatPanel}
        {canScore ? (
          <LeagueScore
            data={data}
            event={event}
            me={me}
            result={result}
            indexes={computed.indexes[event.id]}
            settings={settings}
            reload={reload}
            back={back}
            chat={chatBtn}
            onResults={() => setTab('results')}
            onManage={isAdmin ? () => setTab('manage') : null}
          />
        ) : (
          <div className="screen play">
            <AppHeader back={back} title={event.name} action={chatBtn} />
            <StateNote title="This round is final" action={{ label: 'Round results', onClick: () => setTab('results') }}>
              Ask the commissioner to reopen it to change scores.
            </StateNote>
          </div>
        )}
      </>
    );

  const canEnter = canScore && me && !viewer;
  return (
    <div className={`screen ${canEnter && tab === 'results' ? 'has-dock' : ''}`}>
      {chatPanel}
      <AppHeader layout="split" back={back} action={chatBtn} />
      <PageTitle
        aside={final ? <StatusChip>Final</StatusChip> : Object.values(result.players).some((p) => p.thru > 0) ? <LivePill /> : null}
        sub={
          <>
            {event.tier === 'major' && settings.season === 'points' && <span className="major-tag">Major</span>} {[shortDate(event.date), event.course.name].filter(Boolean).join(' · ')}
            <br />
            {event.course.tee.name} tees · {event.course.tee.rating}/{event.course.tee.slope}
          </>
        }
      >
        {event.name}
      </PageTitle>
      <MyTeeTime event={event} members={data.members} meId={me?.id} />
      {isAdmin && (
        <TextTabs
          tabs={[
            ['results', 'Results'],
            ['manage', 'Manage'],
          ]}
          value={tab}
          onChange={setTab}
          label="Round"
        />
      )}

      {tab === 'results' && (
        <>
          <Results
            settings={settings}
            result={result}
            members={data.members}
            holes={event.course.holes}
            live={!final}
            reload={reload}
            standings={computed.standings}
            event={event}
            meId={me?.id}
            indexes={computed.indexes}
          />
          <ScoreChecks data={data} event={event} />
          <SideGamesBoard event={event} members={data.members} scores={data.scores[event.id] ?? {}} indexes={computed.indexes[event.id] ?? {}} handicap={settings.handicap} meId={me?.id} />
          {final && me && !viewer && (
            <MyFoursomeGames event={event} members={data.members} scores={data.scores[event.id] ?? {}} indexes={computed.indexes[event.id] ?? {}} handicap={settings.handicap} me={me} />
          )}
          {settings.scoring !== 'match' && (
            <PayoutsBoard
              title="Payouts · this round"
              config={event.sideGames?.payouts}
              rows={result.board.map((e) => ({ key: e.key, name: e.name, position: e.position ?? null }))}
              final={final || (result.board.length > 0 && result.board.every((e) => e.complete))}
              people={settings.unit === 'individual'}
              meKey={me?.id}
            />
          )}
          <TeeSheet event={event} members={data.members} meId={me?.id} />
          {canEnter && (
            <div className="dock">
              <ActionButton arrow onClick={() => setTab('score')}>
                {final ? 'Edit scores' : 'Enter scores'}
              </ActionButton>
            </div>
          )}
        </>
      )}
      {tab === 'manage' && isAdmin && <Manage data={data} event={event} computed={computed} reload={reload} onDeleted={onBack} />}
    </div>
  );
}

// A final round's side games that I or my foursome are in: scores are closed
// to players by now, so this is where they settle up.
function MyFoursomeGames({ event, members, scores, indexes, handicap, me }) {
  const group = groupOf(event, me.id);
  const field = roundField(event, members, scores, group).map((p) => ({ id: p.id, name: p.name, index: indexes[p.id] ?? p.index ?? 0, userId: p.userId ?? null }));
  const players = group.map((id) => field.find((p) => p.id === id)).filter(Boolean);
  if (!players.length) return null;
  return <FoursomeGames readOnly event={event} players={players} field={field} scores={scores} indexes={indexes} handicap={handicap ?? {}} meId={me.userId} />;
}

function Results({ settings, result, members, holes, live, reload, standings = [], event, meId, indexes }) {
  useLiveRefresh(live, reload);
  const [open, setOpen] = useState(null);
  if (settings.scoring === 'match') {
    if (!result.matches.length) return <StateNote title="No matches set yet">The commissioner sets them under Manage.</StateNote>;
    // Ryder Cup: points won so far, plus where the matches still out on the course stand.
    const cup = settings.unit === 'ryder' ? settings.sides.map((s) => result.cup[s] ?? 0) : null;
    const leading = settings.unit === 'ryder' ? settings.sides.map(() => 0) : null;
    if (leading) {
      for (const m of result.matches) {
        if (m.result || m.status.up === 0) continue;
        const side = settings.sides.indexOf(m.keys[m.status.up > 0 ? 0 : 1]);
        if (side >= 0) leading[side]++;
      }
    }
    if (settings.unit === 'ryder')
      return (
        <>
          <RyderLive board sides={settings.sides} standings={standings} result={result} members={members} title={event?.name} holes={holes} net={settings.net} />
          <p className="hint center">Tap a match to open its scorecard.{live ? ' Live: updates every 20 seconds as groups enter scores.' : ''}</p>
        </>
      );
    return (
      <>
        {cup && (
          <section className="card cup-board plain">
            <div>
              <span className="muted">{settings.sides[0]}</span>
              <strong className="side-a-text">{cup[0]}</strong>
            </div>
            <span className="cup-vs">Points</span>
            <div>
              <span className="muted">{settings.sides[1]}</span>
              <strong className="side-b-text">{cup[1]}</strong>
            </div>
            {(leading[0] > 0 || leading[1] > 0) && (
              <p className="cup-leading">
                Leading on the course: {settings.sides[0]} {leading[0]}, {settings.sides[1]} {leading[1]}
              </p>
            )}
          </section>
        )}
        {byStretch(result.matches).map(({ m, i }) => (
          <div key={i} className="match-open">
            <MatchCard
              names={m.names}
              status={m.status}
              results={m.results}
              range={m.range ?? null}
              label={settings.unit === 'individual' ? null : matchLabel(m, true)}
              onOpen={() => setOpen(open === i ? null : i)}
            />
            {open === i && (
              <MatchDetail
                match={m}
                holes={holes}
                grossOf={(id) => result.players[id]?.gross ?? holes.map(() => null)}
                nameOf={(id) => members.find((x) => x.id === id)?.name ?? '?'}
                net={settings.net}
              />
            )}
          </div>
        ))}
        <p className="match-legend">
          <span>
            <i className="mh a" />
            {settings.unit === 'ryder' ? settings.sides[0] : 'Left side'} won
          </span>
          <span>
            <i className="mh b" />
            {settings.unit === 'ryder' ? settings.sides[1] : 'Right side'} won
          </span>
          <span>
            <i className="mh halved" />
            Halved
          </span>
        </p>
        {live && <p className="hint center">Live: updates every 20 seconds as groups enter scores.</p>}
      </>
    );
  }
  const stableford = settings.scoring === 'stableford';
  if (!result.board.length) return <StateNote title="No scores yet">The leaderboard starts with the first score.</StateNote>;
  const posText = (e, i) => (result.board.some((o, j) => j !== i && o.position === e.position) ? `T${e.position}` : String(e.position));
  const rows = result.board.map((e, i) => ({
    key: e.key,
    pos: posText(e, i),
    name: e.name,
    ids: e.ids,
    value: stableford ? pointsText(e.value) : toParText(e.toPar),
    thru: e.complete ? 'F' : e.thru,
    detail: settings.season === 'points' && e.points != null ? `${pointsText(e.points)} season points` : null,
  }));
  const seasonPts = settings.season === 'points';
  return (
    <>
      <Leaderboard
        rows={rows}
        valueLabel={stableford ? 'Pts' : settings.net ? 'Net' : 'Gross'}
        nameLabel={settings.unit === 'individual' ? 'Player' : 'Team'}
        meId={meId}
        members={members}
        cards={{ rounds: [{ id: event.id, name: event.name, holes, course: event.course, players: result.players }], settings, indexes }}
      />
      {seasonPts && <p className="hint">Season points go to finished rounds once the commissioner marks the round final.</p>}
    </>
  );
}

const FORMAT_HELP = {
  fourball: 'Everyone plays their own ball; the better score on each hole counts.',
  shamble: 'Pick the best drive, then everyone plays their own ball in. Both balls are added together for the team score.',
  scramble: 'Everyone hits, the team picks the best shot every time; one team score per hole.',
  foursomes: 'Partners take turns hitting one ball; one team score per hole.',
  singles: 'One player against one player.',
};

function Manage({ data, event, computed, reload, onDeleted }) {
  const { settings } = computed;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sideA, setSideA] = useState([]);
  const [sideB, setSideB] = useState([]);
  const members = data.members;
  // Only players with a Scribble account can be paired, grouped or scored.
  const playable = members.filter((m) => m.active);
  const waiting = members.length - playable.length;
  // Team formats: the commissioner picks one format for the round.
  const usesFormats = settings.unit !== 'individual';
  const [roundFormat, setRoundFormat] = useState(() =>
    isSplit(event.matchFormat) ? 'split' : event.matchups[0] ? matchFormat(event.matchups[0]) : usesFormats ? 'fourball' : 'singles',
  );
  // Split round: stretches of holes, each its own match (team formats only).
  const nHoles = event.course.holes.length;
  const [segs, setSegs] = useState(() => parseSplit(event.matchFormat, nHoles) ?? defaultSplit(nHoles));
  const split = roundFormat === 'split';
  const size = split ? 2 : MATCH_FORMATS[roundFormat].size;
  const nextSet = () => Math.max(0, ...event.matchups.map((mu) => mu.set ?? 0)) + 1;

  function changeFormat(f) {
    if (f === 'split' || split) {
      if (f === roundFormat) return;
      if (event.matchups.length) return setError('Remove this round’s matches first to change to or from a split round.');
      setError('');
      setRoundFormat(f);
      setSideA([]);
      setSideB([]);
      act(() => updateEvent(event.id, { matchFormat: f === 'split' ? splitText(segs) : null }));
      return;
    }
    const need = MATCH_FORMATS[f].size;
    if (event.matchups.some((mu) => mu.sides[0].length !== need)) {
      return setError(
        need === 1
          ? 'These matches have two players a side. Remove them to switch this round to singles.'
          : 'These are singles matches. Remove them to switch this round to a team format.',
      );
    }
    setError('');
    setRoundFormat(f);
    setSideA([]);
    setSideB([]);
    if (event.matchups.length) setMatchups(event.matchups.map((mu) => ({ ...mu, format: f })));
  }
  const name = (id) => members.find((m) => m.id === id)?.name ?? '?';

  async function act(fn) {
    setBusy(true);
    setError('');
    try {
      await fn();
      await reload();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const setMatchups = (matchups) => act(() => updateEvent(event.id, { matchups }));

  function autoPair() {
    const week = data.events.filter((e) => (e.date ?? '') < (event.date ?? '') || (e.date === event.date && e.id < event.id)).length;
    let matchups;
    if (settings.unit === 'individual') {
      matchups = roundRobinWeek(playable.map((m) => m.id), week).map(([a, b]) => ({ sides: [[a], [b]] }));
    } else {
      const teams = [...new Set(playable.map((m) => m.team).filter(Boolean))];
      const playersOf = (t) => playable.filter((m) => m.team === t).slice(0, size).map((m) => m.id);
      const pairs = roundRobinWeek(teams, week);
      matchups = split
        ? pairs.flatMap(([a, b], k) => splitMatchups(playersOf(a), playersOf(b), segs, k + 1))
        : pairs.map(([a, b]) => ({ sides: [playersOf(a), playersOf(b)], format: roundFormat }));
    }
    setMatchups(matchups);
  }

  function addMatch() {
    if (sideA.length !== size || sideB.length !== size)
      return setError(size === 1 ? 'Pick one player for each side.' : 'Pick two players for each side.');
    if (settings.unit !== 'individual') {
      const word = settings.unit === 'ryder' ? 'side' : 'team';
      const noTeam = [...sideA, ...sideB].map((id) => members.find((m) => m.id === id)).filter((m) => !m?.team);
      if (noTeam.length) return setError(`Give ${noTeam.map((m) => m.name).join(' and ')} a ${word} under Players first.`);
      const ka = entityKey(settings, members, sideA);
      const kb = entityKey(settings, members, sideB);
      if (ka === kb) return setError(`Both sides are on ${ka}. Pick players from different ${settings.unit === 'ryder' ? 'sides' : 'teams'}.`);
    }
    setMatchups(split ? [...event.matchups, ...splitMatchups(sideA, sideB, segs, nextSet())] : [...event.matchups, { sides: [sideA, sideB], format: roundFormat }]);
    setSideA([]);
    setSideB([]);
  }

  const used = new Set(event.matchups.flatMap((m) => m.sides.flat()));
  const pick = (side, setSide, other) => (
    <div className="chips">
      {playable
        .filter((m) => !used.has(m.id) && !other.includes(m.id))
        .map((m) => (
          <button
            key={m.id}
            className={`chip ${side.includes(m.id) ? 'on' : ''}`}
            onClick={() => setSide(side.includes(m.id) ? side.filter((x) => x !== m.id) : side.length < size ? [...side, m.id] : side)}
          >
            {m.name}
            {m.team ? ` (${m.team})` : ''}
          </button>
        ))}
    </div>
  );

  return (
    <>
      {settings.scoring === 'match' && settings.unit === 'ryder' && isSplit(event.matchFormat) && (
        <section className="card">
          <h3>Split round</h3>
          <p className="split-plan">{roundFormatText(event.matchFormat, event.course.holes.length)}</p>
          <p className="hint">Each stretch of holes is its own match and point. Change the formats under Ryder Cup setup → Rounds, and the foursomes under Matches.</p>
        </section>
      )}
      {settings.scoring === 'match' && !(settings.unit === 'ryder' && isSplit(event.matchFormat)) && (
        <section className="card">
          {usesFormats && (
            <>
              <h3>Format for this round</h3>
              <div className="stack format-pick">
                {Object.entries(MATCH_FORMATS).map(([k, f]) => (
                  <button key={k} className={`option ${roundFormat === k ? 'on' : ''}`} onClick={() => changeFormat(k)} disabled={busy}>
                    {f.label}
                    <span className="option-help">{FORMAT_HELP[k]}</span>
                  </button>
                ))}
                <button className={`option ${split ? 'on' : ''}`} onClick={() => changeFormat('split')} disabled={busy}>
                  Split round
                  <span className="option-help">Different formats over different holes, e.g. 1–6 scramble, 7–12 best ball, 13–18 singles. Each stretch is its own match.</span>
                </button>
              </div>
              {split && (
                <SplitEditor
                  segs={segs}
                  n={nHoles}
                  hint={event.matchups.length ? 'Change any stretch: the matches are rebuilt with the same pairs, and scores already in stay.' : undefined}
                  onChange={(next) => {
                    setSegs(next);
                    if (splitProblem(next, nHoles)) return;
                    // Matches already set: rebuild them with the same pairs.
                    const patch = { matchFormat: splitText(next) };
                    if (event.matchups.length) patch.matchups = resplitMatchups(event.matchups, next);
                    act(() => updateEvent(event.id, patch));
                  }}
                />
              )}
            </>
          )}
          <h3>Matches</h3>
          {event.matchups.length === 0 && <p className="muted">No matches yet.</p>}
          <ul className="lines">
            {event.matchups.map((mu, i) => (
              <li key={i} className="match-line">
                <span>
                  {mu.sides[0].map(name).join(' & ')} <em className="muted">vs</em> {mu.sides[1].map(name).join(' & ')}
                  {usesFormats && (
                    <span className="muted small">
                      {' '}
                      · {mu.holes ? `Holes ${mu.holes[0]}–${mu.holes[1]} ` : ''}
                      {MATCH_FORMATS[matchFormat(mu)].short}
                    </span>
                  )}
                </span>
                <button
                  className="btn btn-ghost btn-small"
                  disabled={busy}
                  onClick={() => setMatchups(event.matchups.filter((x, j) => (mu.set != null ? x.set !== mu.set : j !== i)))}
                  aria-label={mu.set != null ? 'Remove this foursome’s matches' : 'Remove match'}
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
          {settings.unit !== 'ryder' && (
            <button className="btn btn-ghost full" disabled={busy} onClick={autoPair}>
              Auto-pair (everyone plays everyone over the season)
            </button>
          )}
          <p className="hint">Side 1 ({size === 1 ? 'one player' : 'two players'})</p>
          {pick(sideA, setSideA, sideB)}
          <p className="hint">Side 2</p>
          {pick(sideB, setSideB, sideA)}
          <button className="btn btn-primary full" disabled={busy} onClick={addMatch}>
            Add match
          </button>
        </section>
      )}

      <RoundDetails event={event} busy={busy} onSave={(patch) => act(() => updateEvent(event.id, patch))} />

      {settings.season === 'points' && (
        <section className="card">
          <h3>Round type</h3>
          <Seg
            value={event.tier}
            options={[
              ['regular', 'Regular round'],
              ['major', `Major (${settings.majorMultiplier}× points)`],
            ]}
            onChange={(tier) => act(() => updateEvent(event.id, { tier }))}
          />
        </section>
      )}

      {waiting > 0 && (
        <p className="hint center">
          {waiting} invited player{waiting === 1 ? ' hasn’t' : 's haven’t'} joined yet, so they can&apos;t be paired or scored.
        </p>
      )}
      <RsvpList event={event} members={members} />
      <PairingsEditor
        data={data}
        event={event}
        computed={computed}
        playable={playable}
        roundFormat={roundFormat}
        busy={busy}
        setError={setError}
        teeTimesOnly={settings.unit === 'ryder'}
        onSave={(patch) => act(() => updateEvent(event.id, patch))}
      />

      <SideGamesEditor
        key={event.id}
        event={event}
        members={members}
        payouts={settings.scoring !== 'match'}
        busy={busy}
        onSave={(sideGames) => act(() => updateEvent(event.id, { sideGames }))}
      />

      <section className="card">
        <h3>Handicaps this round</h3>
        <ul className="lines">
          {members.map((m) => (
            <li key={m.id}>
              {m.name}: index {formatIndex(computed.indexes[event.id]?.[m.id] ?? m.index ?? 0)}, plays off{' '}
              {computed.results[event.id].players[m.id].playing}
            </li>
          ))}
        </ul>
      </section>

      {error && <div className="card error-box">{error}</div>}
      <section className="card stack">
        {event.status === 'final' ? (
          <button className="btn btn-ghost btn-xl" disabled={busy} onClick={() => act(() => updateEvent(event.id, { status: 'scheduled' }))}>
            Reopen round
          </button>
        ) : (
          <button
            className="btn btn-primary btn-xl"
            disabled={busy}
            onClick={() =>
              confirm('Mark this round final? It will count in the standings and members can no longer change scores.') &&
              act(() => updateEvent(event.id, { status: 'final' }))
            }
          >
            Mark round final
          </button>
        )}
        <button
          className="btn btn-ghost full danger"
          disabled={busy}
          onClick={async () => {
            if (!confirm(`Delete ${event.name} and all its scores? This cannot be undone.`)) return;
            setBusy(true);
            try {
              await deleteEvent(event.id);
              await reload();
              onDeleted();
            } catch (e) {
              setError(e.message);
              setBusy(false);
            }
          }}
        >
          Delete round
        </button>
      </section>
    </>
  );
}

function RoundDetails({ event, busy, onSave }) {
  const [name, setName] = useState(event.name);
  const [date, setDate] = useState(event.date ?? '');
  const changed = name.trim() !== event.name || (date || null) !== (event.date || null);
  return (
    <section className="card">
      <h3>Round details</h3>
      <div className="row2">
        <label className="field">
          <span>Name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="field">
          <span>Date</span>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
      </div>
      {changed && (
        <button className="btn btn-primary full" disabled={busy || !name.trim()} onClick={() => onSave({ name: name.trim(), date })}>
          Save details
        </button>
      )}
    </section>
  );
}

// Holes where two scorekeepers entered different scores, for everyone to see.
function ScoreChecks({ data, event }) {
  const disc = discrepancies(data.entries?.[event.id] ?? []);
  const items = Object.entries(disc).flatMap(([memberId, holes]) =>
    Object.entries(holes).map(([h, vals]) => ({ memberId, hole: Number(h) + 1, vals })),
  );
  if (!items.length) return null;
  const name = (id) => data.members.find((m) => m.id === id)?.name ?? '?';
  const scorer = (uid) => (data.people ?? data.members).find((m) => m.userId === uid)?.name ?? 'Someone';
  return (
    <section className="card disc-list plain">
      <h3>Scores to check</h3>
      <ul className="lines">
        {items.map((d) => (
          <li key={`${d.memberId}-${d.hole}`}>
            <strong>{name(d.memberId)}</strong>, hole {d.hole}: {d.vals.map((v) => `${scorer(v.scorerId)} has ${v.value}`).join(' · ')}
          </li>
        ))}
      </ul>
      <p className="hint">The scorekeepers fix it by entering the same score. Until then the latest one counts.</p>
    </section>
  );
}

// Commissioner: who answered "I'm in" / "Can't make it" for this round
// (from the home-screen prompt; supabase/invites.sql).
function RsvpList({ event, members }) {
  const rsvp = event.rsvp ?? {};
  const grouped = new Set((event.groups ?? []).flat());
  if (!Object.keys(rsvp).length && !grouped.size) return null;
  const nameOf = (id) => members.find((m) => m.id === id)?.name ?? '?';
  const yes = Object.keys(rsvp).filter((id) => rsvp[id] === true);
  const no = Object.keys(rsvp).filter((id) => rsvp[id] === false);
  const waiting = [...grouped].filter((id) => rsvp[id] === undefined && members.find((m) => m.id === id)?.userId);
  return (
    <section className="card rsvp">
      <h3>Who’s playing</h3>
      <p>
        <strong>In:</strong> {yes.length ? yes.map(nameOf).join(', ') : '–'}
      </p>
      <p>
        <strong>Can’t make it:</strong> {no.length ? no.map(nameOf).join(', ') : '–'}
      </p>
      {waiting.length > 0 && (
        <p className="muted">
          <strong>No answer yet:</strong> {waiting.map(nameOf).join(', ')}
        </p>
      )}
      <p className="hint">Players answer from the home screen once they’re in a group for this round.</p>
    </section>
  );
}
