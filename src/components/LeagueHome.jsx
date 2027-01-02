import { Fragment, useMemo, useState } from 'react';
import TournamentSetup from './tournament/TournamentSetup.jsx';
import AddRound from './AddRound.jsx';
import AddMembers from './AddMembers.jsx';
import LinkAccount from './LinkAccount.jsx';
import { myTeeTime } from '../lib/league/pairings.js';
import { roundToPlay } from '../lib/league/groups.js';
import { shortFormat } from '../lib/league/format.js';
import { opensOnSetup } from '../lib/league/tournamentSetup.js';
import { orderEvents } from '../lib/league/season.js';
import { placeText, pointsText, shortDate } from '../lib/display.js';
import { useLeagueComputed } from './useLeagueComputed.js';
import { leagueInviteText } from '../lib/appLinks.js';
import { addMember, addToField, acceptInvitesFor, inviteLink, updateLeague, mergeMember, removeMember, setMemberRole, setPlaying, stopWatching, updateMember } from '../lib/leagueApi.js';
import { looksLikeEmail } from '../lib/account.js';
import PlanCard from './PlanCard.jsx';
import ShareBoard from './ShareBoard.jsx';
import SignupCard from './SignupCard.jsx';
import { ClubLogo } from './ClubPage.jsx';
import { formatIndex, parseIndex } from '../lib/roundSetup.js';
import { Seg } from './controls.jsx';
import FollowButton, { useFollowStates } from './FollowButton.jsx';
import TournamentBoard from './TournamentBoard.jsx';
import { PayoutsRow } from './Payouts.jsx';
import Playoffs from './Playoffs.jsx';
import LeagueFees from './LeagueFees.jsx';
import PastFees from './seasons/PastFees.jsx';
import { isPlayoffEvent, playoffRoundOf, roundName } from '../lib/league/playoffs.js';
import { nextSeasonName, officialStandings, seasonSummary } from '../lib/league/seasons.js';
import { editionFinished, isAnnual, lifetimeStats, seasonsSoFar, yearDone } from '../lib/league/annual.js';
import { LifetimeTable } from './seasons/Lifetime.jsx';
import { hasSeasonMoney } from '../lib/league/seasonMoney.js';
import SeasonMoney from './SeasonMoney.jsx';
import { ActionButton, AppHeader, Icon, LivePill, MoreMenu, PageTitle, SectionHead, StateNote, TextTabs, YouChip } from './ui.jsx';

// past: a finished season (league_seasons.sql) shown read-only, with
// data from pastSeasonData(); realAdmin then says whether I run the league
// (to show that season's fee tracker). onSeasons opens the Seasons screen.
// Annual tournaments (league/annual.js): onRunAgain opens Run it again,
// onPlayerRecord(memberId) a player's lifetime record.
// onRules opens the League rules page (leagues only).
// initialTab: open on that tab (Golf → Leagues → Standings / Schedule / Players).
export default function LeagueHome({ data, me, reload, onOpenEvent, onEditFormat, onBack, onSeasons = null, onRules = null, onRunAgain = null, onPlayerRecord = null, past = null, realAdmin = false, initialTab = null }) {
  const computed = useLeagueComputed(data);
  const isAdmin = !past && me?.role === 'commissioner';
  const { league, members, events } = data;
  // Tournaments and Ryder Cups: the organizer's tab for each round.
  const hasSetup = isAdmin && (computed.settings.kind === 'tournament' || computed.settings.unit === 'ryder');
  const [tab, setTab] = useState(() => initialTab ?? (hasSetup && opensOnSetup(computed.settings, data) ? 'setup' : 'standings'));

  // Tap Play to go straight to your foursome's scorecard.
  const today = new Date().toLocaleDateString('en-CA');
  const playRound = roundToPlay(events, me?.id, today);
  const playTee = playRound ? (myTeeTime(playRound, me?.id)?.label ?? null) : null;

  const viewer = !past && me?.role === 'viewer';
  const { settings } = computed;
  // A past season with hand-entered standings shows those (seasons.js).
  const official = officialStandings(past?.summary);
  const table = official ? { ...computed, standings: official } : computed;
  // Season payouts by place: the standings, or an official season's own
  // payout finishes (summary.payoutPlaces, e.g. paid on the playoffs).
  const payoutPlaces = official ? past.summary.payoutPlaces : null;
  const seasonPayoutRows = (
    payoutPlaces
      ? table.standings.map((r) => ({ key: r.key, name: r.name, position: payoutPlaces[r.key] ?? null }))
      : table.standings.map((r) => ({ key: r.key, name: r.name, position: (r.played ?? 1) > 0 ? r.position : null }))
  ).sort((a, b) => (a.position ?? Infinity) - (b.position ?? Infinity));
  const tournament = settings.kind === 'tournament';
  // An annual tournament (or one that was): past years and lifetime records.
  const annual = tournament && !past && !!data.season && (isAnnual(settings) || (data.seasons ?? []).some((x) => x.endedAt));
  const runAgain = annual && isAdmin && isAnnual(settings) && onRunAgain && editionFinished(settings, events);
  // The year is over: the organizer taps Finish, then runs it again later.
  const done = annual && yearDone(league.settings, data.season);
  // A one-off tournament that went well: make it annual after the fact (this
  // year becomes its first year; then Run it again shows).
  const offerAnnual = !past && tournament && isAdmin && !isAnnual(settings) && editionFinished(settings, events);
  const [annualBusy, setAnnualBusy] = useState(false);
  async function makeAnnual() {
    setAnnualBusy(true);
    try {
      await updateLeague(league.id, { settings: { ...league.settings, annual: true } });
      await reload();
    } catch (e) {
      alert(e.message);
    } finally {
      setAnnualBusy(false);
    }
  }
  async function finishYear(on) {
    setAnnualBusy(true);
    try {
      const next = { ...league.settings };
      if (on) next.yearDone = { season: data.season.id, at: new Date().toISOString() };
      else delete next.yearDone;
      await updateLeague(league.id, { settings: next });
      await reload();
    } catch (e) {
      alert(e.message);
    } finally {
      setAnnualBusy(false);
    }
  }
  const lifetime = useMemo(
    () => (annual ? lifetimeStats(seasonsSoFar(data.seasons, league.settings, seasonSummary(data, computed))) : []),
    [annual, data, computed, league.settings],
  );
  const champ = done ? seasonSummary(data, computed) : null;
  const planned = Math.max(settings.rounds ?? 1, events.length);
  // The next round to point at: mine to play, else the next one scheduled.
  const nextRound = past ? null : playRound ?? orderEvents(events).find((e) => e.status !== 'final' && (e.date ?? '') >= today) ?? null;
  const live = events.some((e) => e.status !== 'final' && Object.values(computed.results[e.id]?.players ?? {}).some((p) => p.thru > 0));
  const started = playRound && me && (computed.results[playRound.id]?.players[me.id]?.thru ?? 0) > 0;
  // One link for everyone: players get their spot, anyone else follows along.
  async function share() {
    const text = leagueInviteText(league.name, league.code, inviteLink(league.code));
    try {
      if (navigator.share) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        alert('Invite copied');
      }
    } catch {
      // share sheet dismissed
    }
  }
  const [copied, setCopied] = useState(false);
  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(league.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard blocked; the code is on screen
    }
  };
  const leave = async () => {
    if (!confirm(`Stop watching ${league.name}?`)) return;
    await stopWatching(league.id).catch(() => {});
    onBack();
  };
  const dock = !past && tournament && playRound && tab === 'standings';

  return (
    <div className={`screen lh ${dock ? 'has-dock' : ''}`}>
      <AppHeader
        layout="split"
        back={{ label: past ? (tournament ? 'Past years' : 'Seasons') : 'Golf', onClick: onBack }}
        action={
          past ? null : <>
            {!tournament && !viewer && (
              <button className="text-btn" onClick={share}>
                Invite
              </button>
            )}
            {(tournament || viewer || isAdmin) && (
              <MoreMenu
                label={`${tournament ? 'Tournament' : 'League'} options`}
                items={[
                  (tournament || viewer) && { label: viewer ? 'Share' : 'Invite players', onClick: share },
                  isAdmin && { label: 'Edit format and settings', onClick: onEditFormat },
                  viewer && { label: 'Stop watching', danger: true, onClick: leave },
                ]}
              />
            )}
          </>
        }
      />
      {data.club && (
        <p className="club-brand">
          <ClubLogo club={data.club} size={32} /> {data.club.name}
        </p>
      )}
      <PageTitle
        aside={tournament && live ? <LivePill /> : null}
        sub={[tournament && (playRound ?? nextRound) && `${(playRound ?? nextRound).name}${planned > 1 ? ` of ${planned}` : ''}`, shortFormat(settings)].filter(Boolean).join(' · ')}
      >
        {league.name}
      </PageTitle>
      {past ? (
        <p className="watch-note ssn-past-note">
          <strong>{past.name}{tournament ? '' : ' season'}</strong> · finished {past.endedAt ? new Date(past.endedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : ''}. Read-only.
        </p>
      ) : annual && onSeasons ? (
        <button className="ssn-bar" onClick={onSeasons}>
          <strong>{data.season.name}</strong>
          <span className="ssn-bar-link">
            Past years &amp; records <Icon name="next" size={18} />
          </span>
        </button>
      ) : (
        !tournament &&
        data.season &&
        onSeasons && (
          <button className="ssn-bar" onClick={onSeasons}>
            <strong>{data.season.name} season</strong>
            <span className="ssn-bar-link">
              Seasons &amp; records <Icon name="next" size={18} />
            </span>
          </button>
        )
      )}
      {!past && onRules && (
        <button className="ssn-bar" onClick={onRules}>
          <strong>League rules</strong>
          <span className="ssn-bar-link">
            {isAdmin && !league.settings?.rules ? 'Write yours' : 'Read'} <Icon name="next" size={18} />
          </span>
        </button>
      )}
      {offerAnnual && (
        <section className="panel on-pine next-round run-again">
          <div>
            <p className="eyebrow">{league.name} is done</p>
            <h2>Play it again next year?</h2>
            <span>Make it annual: this year’s results are saved as its first year, next year you run it again with the same players, and everyone gets lifetime records and championships.</span>
          </div>
          <button className="btn citron-btn" onClick={makeAnnual} disabled={annualBusy}>
            {annualBusy ? 'Saving…' : 'Make it annual'}
          </button>
        </section>
      )}
      {runAgain && !done && (
        <section className="panel on-pine next-round run-again">
          <div>
            <p className="eyebrow">Every round is final</p>
            <h2>Finish {data.season.name}?</h2>
            <span>{data.season.name} moves to Past years with its champion. When it’s time, run it again for {nextSeasonName(data.seasons ?? [])}.</span>
          </div>
          <button className="btn citron-btn" onClick={() => finishYear(true)} disabled={annualBusy}>
            {annualBusy ? 'Saving…' : `Finish ${data.season.name}`}
          </button>
        </section>
      )}
      {done && (
        <section className="panel on-pine next-round run-again">
          <div>
            <p className="eyebrow">{data.season.name} is done</p>
            <h2>{champ?.champion ? `${champ.champion.names.join(' & ')} ${champ.champion.names.length > 1 ? 'tied' : 'won'}` : 'Final'}</h2>
            {champ?.score && <span>{champ.score}</span>}
          </div>
          {runAgain && (
            <>
              <button className="btn citron-btn" onClick={onRunAgain}>
                Run it again for {nextSeasonName(data.seasons ?? [])}
              </button>
              <button className="text-btn on-pine-link" onClick={() => finishYear(false)} disabled={annualBusy}>
                Not done yet? Reopen {data.season.name}
              </button>
            </>
          )}
        </section>
      )}
      {data.offline && <div className="card warn-box">No connection: showing the last copy on this phone.</div>}
      {data.pending > 0 && (
        <div className="card warn-box">
          {data.pending} score card{data.pending === 1 ? '' : 's'} saved on this phone, waiting for signal to send.
        </div>
      )}
      {viewer && (
        <p className="watch-note">
          <strong>You’re following along.</strong> Playing in this? Ask the organizer to add you to the field.
        </p>
      )}

      {nextRound && (!tournament || !playRound) && (
        <section className="panel on-pine next-round">
          <div>
            <p className="eyebrow">
              {nextRound.name} · {nextRound.date === today ? 'Today' : shortDate(nextRound.date)}
            </p>
            <h2>{nextRound.course?.name}</h2>
            {playTee && !started && <span>Your tee time: {playTee}</span>}
          </div>
          <button className="btn citron-btn" onClick={() => onOpenEvent(nextRound.id, playRound ? 'score' : 'results')}>
            {started ? 'Back to round' : 'Open round'}
          </button>
        </section>
      )}

      <TextTabs
        label={tournament ? 'Tournament' : 'League'}
        tabs={[
          ...(hasSetup ? [['setup', 'Set up']] : []),
          ['standings', tournament ? (hasSetup ? 'Board' : 'Leaderboard') : 'Standings'],
          ...(!tournament && settings.playoffs.on ? [['playoffs', 'Playoffs']] : []),
          ...(!tournament && hasSeasonMoney(settings) ? [['money', 'Payouts']] : []),
          ['rounds', 'Rounds'],
          ['members', tournament || past ? 'Players' : 'Members'],
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === 'setup' && hasSetup && (
        <TournamentSetup data={data} computed={computed} me={me} reload={reload} onPlayers={() => setTab('members')} onFormat={onEditFormat} onOpenEvent={onOpenEvent} />
      )}
      {tab === 'standings' &&
        (tournament ? (
          <TournamentBoard computed={computed} data={data} reload={reload} onOpenEvent={onOpenEvent} isAdmin={isAdmin} meId={me?.id} />
        ) : (
          <>
            <Standings computed={table} events={events} members={members} meId={me?.id} title={past ? `${past.name} standings` : 'Season standings'} note={official ? past.summary.note || 'Official final standings' : null} />
            <PayoutsRow
              title="Season payouts"
              data={data}
              settings={settings}
              entrants={table.standings.length}
              rows={seasonPayoutRows}
              final={!!past}
              settle={false}
              meKey={me?.id}
              isAdmin={isAdmin}
              reload={reload}
            />
          </>
        ))}
      {tab === 'money' && !tournament && (
        <SeasonMoney
          settings={settings}
          members={members}
          events={events}
          results={computed.results}
          scores={data.scores}
          official={official ? past.summary : null}
          seasonRows={seasonPayoutRows}
          meId={me?.id}
          final={!!past}
          onOpenEvent={onOpenEvent}
        />
      )}
      {tab === 'playoffs' && settings.playoffs.on && (
        <Playoffs data={data} computed={computed} me={me} isAdmin={isAdmin} reload={reload} onOpenEvent={onOpenEvent} />
      )}
      {tab === 'rounds' && <Rounds data={data} computed={computed} isAdmin={isAdmin} meId={me?.id} reload={reload} onOpenEvent={onOpenEvent} />}
      {tab === 'members' && !viewer && !past && <SignupCard data={data} me={me} isAdmin={isAdmin} reload={reload} onLeft={onBack} />}
      {tab === 'members' && <Members data={data} computed={computed} me={me} isAdmin={isAdmin} reload={reload} />}
      {tab === 'members' && annual && lifetime.length > 0 && onPlayerRecord && (
        <section className="season life-home">
          <SectionHead sub={`Every year of ${league.name}${data.season ? `, ${data.season.name} so far` : ''}. Tap a name for their record.`}>Lifetime records</SectionHead>
          <LifetimeTable rows={lifetime} match={settings.scoring === 'match'} meId={me?.id} onOpen={onPlayerRecord} />
        </section>
      )}
      {tab === 'members' && isAdmin && !tournament && <LeagueFees data={data} reload={reload} />}
      {tab === 'members' && past && realAdmin && <PastFees data={data} season={past} />}
      {tab !== 'setup' && !viewer && !past && (
        <div className="code-row">
          <span>Invite code</span>
          <strong>{league.code}</strong>
          <button className="icon-btn cobalt" onClick={copyCode} aria-label={copied ? 'Invite code copied' : 'Copy invite code'}>
            <Icon name={copied ? 'check' : 'copy'} />
          </button>
        </div>
      )}
      {!past && members.length < 2 && tab !== 'members' && tab !== 'setup' && (
        <p className="hint">Invite players with this code, or add them under {tournament ? 'Players' : 'Members'}.</p>
      )}
      {tab === 'standings' && !past && <ShareBoard data={data} isAdmin={isAdmin} reload={reload} />}
      {tab === 'standings' && isAdmin && <PlanCard data={data} reload={reload} />}

      {dock && (
        <div className="dock">
          {!started && (
            <p className="dock-note">
              {[playRound.date === today ? 'Today' : shortDate(playRound.date), playRound.course?.name, playTee && `your tee time is ${playTee}`].filter(Boolean).join(' · ')}
            </p>
          )}
          <ActionButton arrow onClick={() => onOpenEvent(playRound.id, 'score')}>
            {started ? 'Back to my round' : `Play ${playRound.name}`}
          </ActionButton>
        </div>
      )}
    </div>
  );
}

export function Standings({ computed, events, members = [], meId = null, title, note = null }) {
  const { settings, standings } = computed;
  const finals = events.filter((e) => e.status === 'final').length;
  if (!standings.length) return <StateNote title="No players yet">Standings start once players join.</StateNote>;
  const myKey = settings.unit === 'individual' ? meId : members.find((m) => m.id === meId)?.team;
  const places = standings.map((r) => r.position);
  const cols =
    settings.season === 'ryder'
      ? [['cup', 'Points']]
      : settings.season === 'record'
        ? [
            ['w', 'W'],
            ['l', 'L'],
            ['t', 'T'],
            ['points', 'Points'],
          ]
        : settings.season === 'cumulative'
          ? settings.scoring === 'stableford'
            ? [
                ['played', 'Rds'],
                ['total', 'Points'],
              ]
            : [
                ['played', 'Rds'],
                ['average', 'Avg'],
              ]
          : [
              ['played', 'Rds'],
              ['points', 'Points'],
            ];
  const after = note ??
    (finals === 0 ? 'Fills in as rounds are marked final' : `After ${finals} completed round${finals > 1 ? 's' : ''}`) + (settings.bestOf ? ` · best ${settings.bestOf} weeks count` : '');
  return (
    <section className="season">
      {title ? <SectionHead sub={after}>{title}</SectionHead> : <p className="hint">{after}</p>}
      <table className={`season-table cols-${cols.length}`}>
        <thead>
          <tr>
            <th scope="col">Rank</th>
            <th scope="col">{settings.unit === 'individual' ? 'Player' : settings.unit === 'ryder' ? 'Side' : 'Team'}</th>
            {cols.map(([, label]) => (
              <th scope="col" key={label}>
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {standings.map((r) => (
            <tr key={r.key} className={r.key === myKey ? 'mine' : ''}>
              <td>{placeText(r.position, places)}</td>
              <th scope="row">
                {r.name} {r.key === myKey && <em className="you-text">{settings.unit === 'individual' ? 'You' : 'Your team'}</em>}
              </th>
              {cols.map(([k]) => (
                <td key={k}>{pointsText(r[k])}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function Rounds({ data, computed, isAdmin, meId, reload, onOpenEvent }) {
  const [adding, setAdding] = useState(false);
  const { events } = data;
  const tournament = computed.settings.kind === 'tournament';
  return (
    <section className="rounds">
      {events.length === 0 && <StateNote title="No rounds scheduled yet">{isAdmin ? 'Add the first one to get going.' : 'The commissioner adds them here.'}</StateNote>}
      <ul className="hm-others">
        {events.map((ev) => {
          const r = computed.results[ev.id];
          const scored = Object.values(r.players).some((p) => p.thru > 0);
          const progress = r.board[0]
            ? `${r.board.filter((e) => e.position === r.board[0].position).length > 1 ? 'Tied lead' : ev.status === 'final' ? 'Winner' : 'Leader'}: ${r.board[0].name}`
            : r.matches.length
              ? `${r.matches.filter((m) => m.result).length} of ${r.matches.length} matches done`
              : null;
          const tee = ev.status !== 'final' && meId ? myTeeTime(ev, meId) : null;
          const d = ev.date ? new Date(`${ev.date}T12:00:00`) : null;
          return (
            <li key={ev.id}>
              <button className="up-row" onClick={() => onOpenEvent(ev.id)}>
                <span className="up-date" aria-hidden="true">
                  <span>{d ? d.toLocaleDateString(undefined, { month: 'short' }) : 'Date'}</span>
                  <b>{d ? d.getDate() : '–'}</b>
                </span>
                <span className="up-text">
                  <strong>
                    {ev.name}
                    {tournament && Math.max(computed.settings.rounds, events.length) > 1 && ` of ${Math.max(computed.settings.rounds, events.length)}`}
                    {isPlayoffEvent(computed.settings, ev.id) ? (
                      <span className="major-tag">Playoffs · {roundName(computed.settings.playoffs, playoffRoundOf(computed.settings, ev.id))}</span>
                    ) : (
                      ev.tier === 'major' && computed.settings.season === 'points' && <span className="major-tag">Major</span>
                    )}
                  </strong>
                  <span>
                    {ev.course.name}
                    {ev.course.tee?.name ? ` · ${ev.course.tee.name} tees` : ''}
                  </span>
                  {tee?.label && <span className="round-tee">Your tee time: {tee.label}</span>}
                  <span>{[ev.status === 'final' ? 'Final' : scored ? 'In progress' : 'Not started', progress].filter(Boolean).join(' · ')}</span>
                </span>
                <Icon name="next" size={20} />
              </button>
            </li>
          );
        })}
      </ul>
      {isAdmin &&
        (adding ? (
          <AddRound
            data={data}
            settings={computed.settings}
            name={`${tournament ? 'Round' : 'Week'} ${events.length + 1}`}
            onCancel={() => setAdding(false)}
            onDone={async (ev) => {
              setAdding(false);
              await reload();
              onOpenEvent(ev.id);
            }}
          />
        ) : (
          <ActionButton tone={events.length ? 'outline' : 'pine'} onClick={() => setAdding(true)}>
            Add round
          </ActionButton>
        ))}
    </section>
  );
}

const blankMember = { id: null, name: '', email: '', indexText: '', ghinNumber: '', team: '' };

function Members({ data, computed, me, isAdmin, reload }) {
  const { members } = data;
  const { settings } = computed;
  const [editing, setEditing] = useState(null);
  const [adding, setAdding] = useState(false);
  const meUser = me?.userId ?? null;
  const [follows, setFollow] = useFollowStates(meUser, members.map((m) => m.userId));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const usesTeams = settings.unit !== 'individual';
  const teamNames = settings.unit === 'ryder' ? settings.sides : [...new Set(members.map((m) => m.team).filter(Boolean))];

  async function save() {
    if (!editing.name.trim()) return setError('Enter a name.');
    const index = parseIndex(editing.indexText);
    if (index === null) return setError('Index should be a number like 12.4, or +2.1.');
    // Everyone plays with a Scribble account: players without one are invited by email.
    const needsEmail = !editing.userId;
    if (needsEmail && !looksLikeEmail(editing.email ?? '')) return setError('Enter their email so they can join with a Scribble account.');
    setBusy(true);
    setError('');
    try {
      const m = { ...editing, index: editing.indexText.trim() === '' ? null : index };
      if (!needsEmail) delete m.email;
      if (editing.id) await updateMember(editing.id, m);
      else await addMember(data.league.id, m);
      setEditing(null);
      await reload();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function act(fn) {
    setBusy(true);
    setError('');
    try {
      await fn();
      setEditing(null);
      await reload();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  // A player's options open right under their name (a new invite at the bottom).
  const editorCard = editing && (
    <section className="card player-editor">
      <h3>{editing.id ? `Edit ${editing.name}` : 'Invite a player'}</h3>
      {editing.id && !editing.userId && (
        <div className="hint this-is-row">
          Already on Scribble? <LinkAccount spot={editing} people={data.people ?? members} meId={me?.userId} busy={busy} act={act} />
        </div>
      )}
      {!editing.userId && (
        <p className="hint">
          Every player needs a Scribble account. When they sign in with this email (or open your invite link), this
          spot becomes theirs. Until then they can&apos;t be grouped or scored.
        </p>
      )}
      <label className="field">
        <span>Name</span>
        <input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
      </label>
      {!editing.userId && (
        <label className="field">
          <span>Email</span>
          <input
            type="email"
            autoCapitalize="none"
            value={editing.email ?? ''}
            onChange={(e) => setEditing({ ...editing, email: e.target.value })}
            placeholder="player@example.com"
          />
        </label>
      )}
      <div className="row2">
        <label className="field">
          <span>Index</span>
          <input
            inputMode="decimal"
            value={editing.indexText}
            onChange={(e) => setEditing({ ...editing, indexText: e.target.value })}
          />
        </label>
        <label className="field">
          <span>GHIN number</span>
          <input
            inputMode="numeric"
            value={editing.ghinNumber}
            placeholder="Optional"
            onChange={(e) => setEditing({ ...editing, ghinNumber: e.target.value.replace(/\D/g, '') })}
          />
        </label>
      </div>
      {usesTeams && (
        <>
          <p className="hint">{settings.unit === 'ryder' ? 'Side' : 'Team'}</p>
          {settings.unit === 'ryder' ? (
            <Seg
              value={editing.team}
              options={settings.sides.map((x) => [x, x])}
              onChange={(team) => setEditing({ ...editing, team })}
            />
          ) : (
            <>
              <input
                list="team-names"
                value={editing.team}
                placeholder="Team name, e.g. Eagles"
                onChange={(e) => setEditing({ ...editing, team: e.target.value })}
              />
              <datalist id="team-names">
                {teamNames.map((t) => (
                  <option key={t} value={t} />
                ))}
              </datalist>
            </>
          )}
        </>
      )}
      {error && <p className="search-error">{error}</p>}
      <div className="row2">
        <button className="btn btn-ghost" onClick={() => setEditing(null)}>
          Cancel
        </button>
        <button className="btn btn-primary" onClick={save} disabled={busy}>
          Save
        </button>
      </div>
      {editing.id && !editing.userId && (
        <>
          <p className="hint this-is-row">
            Already joined under another name? <ThisIs spot={editing} people={data.people ?? members} busy={busy} act={act} />
          </p>
        </>
      )}
      {editing.id && editing.id !== me?.id && (
        <>
          <button
            className="btn btn-ghost full"
            disabled={busy}
            onClick={() =>
              act(() => setMemberRole(editing.id, editing.role === 'commissioner' ? 'member' : 'commissioner'))
            }
          >
            {editing.role === 'commissioner' ? 'Remove commissioner rights' : 'Make co-commissioner'}
          </button>
          <button
            className="btn btn-ghost full danger"
            disabled={busy}
            onClick={() => confirm(`Remove ${editing.name} from the league?`) && act(() => removeMember(editing.id))}
          >
            Remove from league
          </button>
        </>
      )}
    </section>
  );
  const open = (m) =>
    setEditing(editing?.id === m.id ? null : { ...m, email: m.inviteEmail ?? '', indexText: m.index == null ? '' : formatIndex(m.index), team: m.team ?? '' });

  const groups = usesTeams
    ? [...teamNames.map((t) => [t, members.filter((m) => m.team === t)]), ['No team yet', members.filter((m) => !m.team || !teamNames.includes(m.team))]]
    : [['', members]];

  const waiting = isAdmin ? members.filter((m) => m.userId && m.pending) : [];

  return (
    <>
      {waiting.length > 0 && <AcceptFor waiting={waiting} reload={reload} />}
      {groups
        .filter(([, list]) => list.length || usesTeams)
        .map(([title, list]) => (
          <section key={title || 'all'} className="people">
            {title && <SectionHead sub={`${list.length} player${list.length === 1 ? '' : 's'}`}>{title}</SectionHead>}
            {list.length === 0 && <p className="muted">Nobody yet.</p>}
            <ul className="saved-players">
              {list.map((m) => (
                <Fragment key={m.id}>
                <li className={`player-row${editing?.id === m.id ? ' open' : ''}`}>
                  <button
                    className="saved-player"
                    disabled={!isAdmin}
                    onClick={() => open(m)}
                    aria-expanded={editing?.id === m.id}
                  >
                    <strong>
                      {m.name} {m.id === me?.id && <YouChip />}
                    </strong>
                    <span className="muted">
                      {m.role === 'commissioner' ? 'Commissioner · ' : ''}
                      {m.index == null ? 'No index' : `Index ${formatIndex(m.index)}`}
                      {m.userId ? (m.pending ? ' · waiting to accept' : '') : m.inviteEmail ? ' · invited, waiting to join' : ' · needs an account'}
                    </span>
                  </button>
                  {m.userId && (
                    <FollowButton
                      meId={meUser}
                      userId={m.userId}
                      name={m.name}
                      info={follows.get(m.userId)}
                      onChange={(state) => setFollow(m.userId, state)}
                    />
                  )}
                </li>
                {isAdmin && editing?.id === m.id && <li className="player-edit-row">{editorCard}</li>}
                </Fragment>
              ))}
            </ul>
          </section>
        ))}

      <NotPlaying data={data} me={me} isAdmin={isAdmin} reload={reload} />

      {isAdmin &&
        (editing && !editing.id ? (
          editorCard
        ) : (
          <>
            {adding ? (
              <AddMembers
                league={data.league}
                members={members}
                meId={me?.userId}
                onClose={() => setAdding(false)}
                onAdded={async () => {
                  await reload();
                }}
              />
            ) : (
              <ActionButton onClick={() => setAdding(true)}>Add Scribble members</ActionButton>
            )}
            <button className="btn btn-ghost outline full invite-email-btn" onClick={() => setEditing({ ...blankMember })}>
              Invite someone by email
            </button>
          </>
        ))}
      {!isAdmin && <p className="hint center">Only the commissioner can change members and teams.</p>}
    </>
  );
}

// People in the league who aren't playing: organizers running it and
// spectators watching with the code. A commissioner can put themself in or
// out of the field, and remove watchers.
export function NotPlaying({ data, me, isAdmin, reload }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const people = data.people ?? data.members;
  const organizers = people.filter((m) => m.role === 'commissioner' && !m.plays);
  const watchers = people.filter((m) => m.role === 'viewer');
  // Name-only spots that aren't playing: players from past seasons (or
  // imported ones) who haven't been linked to an account yet.
  const pastPlayers = people.filter((m) => m.role === 'member' && !m.plays && !m.userId && !m.inviteEmail);
  const act = async (fn) => {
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
  };
  const meAdmin = isAdmin && me;
  // Rounds that keep me in the field: I'm in one of its matches, or I have a
  // real score there (an empty card doesn't count).
  const stuck = me
    ? data.events.flatMap((e) =>
        (e.matchups ?? []).some((mu) => (mu.sides ?? []).flat().includes(me.id))
          ? [{ name: e.name, why: 'match' }]
          : (data.scores[e.id]?.[me.id] ?? []).some((g) => g != null)
            ? [{ name: e.name, why: 'score' }]
            : [],
      )
    : [];
  if (!meAdmin && !organizers.length && !watchers.length && !pastPlayers.length) return null;
  return (
    <section className="people">
      <SectionHead>Not playing</SectionHead>
      {meAdmin && (
        <>
          <div className="toggle">
            <span>I’m playing in this</span>
            <button
              type="button"
              role="switch"
              aria-checked={me.plays}
              aria-label="I'm playing in this"
              disabled={busy || (me.plays && stuck.length > 0)}
              className={`switch ${me.plays ? 'on' : ''}`}
              onClick={() => act(() => setPlaying(data.league.id, me.userId, !me.plays))}
            >
              <span />
            </button>
          </div>
          {me.plays && stuck.length > 0 && (
            <p className="hint fg-warn">
              You can’t switch this off while you’re {stuck.some((x) => x.why === 'match') ? 'in a match' : 'scored'} in{' '}
              {stuck.map((x) => x.name).join(', ')}.{' '}
              {stuck.some((x) => x.why === 'match')
                ? 'Take yourself out of those matches first (under the round’s Manage), then turn this off.'
                : 'Clear your scores in that round first, then turn this off.'}
            </p>
          )}
          {!me.plays && <p className="hint">You’re running this without playing: no card, not on the leaderboard.</p>}
        </>
      )}
      {organizers.length > 0 && (
        <p className="hint">
          Running it without playing: {organizers.map((m) => (m.id === me?.id ? `${m.name} (you)` : m.name)).join(', ')}
        </p>
      )}
      <p className="muted small">
        {watchers.length
          ? `Watching (${watchers.length})`
          : 'Nobody watching yet. Anyone who enters the code without a spot in the field follows along here.'}
      </p>
      {watchers.length > 0 && (
        <ul className="lines watchers">
          {watchers.map((m) => (
            <li key={m.id}>
              <span>
                {m.name}
                {m.id === me?.id ? ' (you)' : ''}
              </span>
              {isAdmin && (
                <span className="watcher-actions">
                  <button className="btn btn-ghost btn-small" disabled={busy} onClick={() => act(() => addToField(m.id, data.league.id))}>
                    Add as player
                  </button>
                  <button className="btn btn-ghost btn-small" disabled={busy} onClick={() => act(() => removeMember(m.id))} aria-label={`Remove ${m.name}`}>
                    ✕
                  </button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {pastPlayers.length > 0 && (
        <>
          <p className="muted small">From past seasons, no account yet ({pastPlayers.length})</p>
          <ul className="lines watchers">
            {pastPlayers.map((m) => (
              <li key={m.id}>
                <span>{m.name}</span>
                {isAdmin && (
                  <>
                    <LinkAccount spot={m} people={people} meId={me?.userId} busy={busy} act={act} />
                    <ThisIs spot={m} people={people} busy={busy} act={act} />
                  </>
                )}
              </li>
            ))}
          </ul>
          {isAdmin && <p className="hint">On Scribble already? Tap Link to their account and pick them: their history becomes theirs.</p>}
        </>
      )}
      {error && <p className="search-error">{error}</p>}
    </section>
  );
}

// "This is…": link a name-only spot to someone in the league with an account.
export function ThisIs({ spot, people, busy, act }) {
  const [open, setOpen] = useState(false);
  const choices = people.filter((p) => p.userId && p.id !== spot.id).sort((a, b) => a.name.localeCompare(b.name));
  if (!open)
    return (
      <span className="watcher-actions">
        <button className="btn btn-ghost btn-small" disabled={busy} onClick={() => setOpen(true)}>
          This is…
        </button>
      </span>
    );
  return (
    <span className="watcher-actions">
      <select
        aria-label={`Who is ${spot.name}?`}
        defaultValue=""
        disabled={busy}
        onChange={(e) => {
          const into = choices.find((p) => p.id === e.target.value);
          if (!into) return;
          if (confirm(`Move everything of ${spot.name} (scores, past seasons, records) onto ${into.name}? The ${spot.name} spot is then removed. This can't be undone.`)) {
            act(() => mergeMember(spot.id, into.id));
          } else e.target.value = '';
        }}
      >
        <option value="">{choices.length ? 'Pick who joined…' : 'Nobody with an account yet'}</option>
        {choices.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
      <button className="btn btn-ghost btn-small" disabled={busy} onClick={() => setOpen(false)} aria-label="Cancel">
        ✕
      </button>
    </span>
  );
}


// Organizers: players who haven't tapped Accept yet. Accept for them (one or
// all) when they've said yes some other way.
function AcceptFor({ waiting, reload }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function accept(ids) {
    setBusy(true);
    setError('');
    try {
      await acceptInvitesFor(ids);
      await reload();
    } catch (e) {
      setError(/accept_invites_for/.test(e.message) ? 'Run the latest supabase/invites.sql in Supabase first.' : e.message);
    }
    setBusy(false);
  }
  return (
    <section className="card accept-for">
      <h3>
        {waiting.length} {waiting.length === 1 ? "player hasn't" : "players haven't"} accepted yet
      </h3>
      <p className="hint">They can still play and be scored. Accept for them if they've already said yes.</p>
      <ul className="accept-for-list">
        {waiting.map((m) => (
          <li key={m.id}>
            <span>{m.name}</span>
            <button className="btn btn-ghost small" disabled={busy} onClick={() => accept([m.id])}>
              Accept for them
            </button>
          </li>
        ))}
      </ul>
      {waiting.length > 1 && (
        <button className="btn btn-primary full" disabled={busy} onClick={() => accept(waiting.map((m) => m.id))}>
          Accept for all {waiting.length}
        </button>
      )}
      {error && <p className="search-error">{error}</p>}
    </section>
  );
}
