import { useState } from 'react';
import RyderSetup from './RyderSetup.jsx';
import CoursePicker from './CoursePicker.jsx';
import AddMembers from './AddMembers.jsx';
import { myTeeTime } from '../lib/league/pairings.js';
import { roundToPlay } from '../lib/league/groups.js';
import { shortFormat } from '../lib/league/format.js';
import { orderEvents } from '../lib/league/season.js';
import { placeText, pointsText, shortDate } from '../lib/display.js';
import { useLeagueComputed } from './useLeagueComputed.js';
import { leagueInviteText } from '../lib/appLinks.js';
import { addMember, addToField, createEvent, inviteLink, removeMember, setMemberRole, setPlaying, stopWatching, updateMember } from '../lib/leagueApi.js';
import { looksLikeEmail } from '../lib/account.js';
import { addRoundProblem } from '../lib/plans.js';
import PlanCard from './PlanCard.jsx';
import { ClubLogo } from './ClubPage.jsx';
import { saveCourse } from '../lib/storage.js';
import { courseProblems, formatIndex, parseIndex } from '../lib/roundSetup.js';
import { Seg } from './controls.jsx';
import FollowButton, { useFollowStates } from './FollowButton.jsx';
import TournamentBoard from './TournamentBoard.jsx';
import { PayoutsRow } from './Payouts.jsx';
import { ActionButton, AppHeader, Icon, LivePill, MoreMenu, PageTitle, SectionHead, StateNote, TextTabs, YouChip } from './ui.jsx';

export default function LeagueHome({ data, me, reload, onOpenEvent, onEditFormat, onBack }) {
  const computed = useLeagueComputed(data);
  const isAdmin = me?.role === 'commissioner';
  const { league, members, events } = data;
  // Ryder Cup: the commissioner sets it up step by step (teams, rounds, matches).
  const ryderSetup = isAdmin && computed.settings.unit === 'ryder';
  const [tab, setTab] = useState(() =>
    ryderSetup && (events.length === 0 || events.some((e) => !e.matchups.length)) ? 'setup' : 'standings',
  );

  // Tap Play to go straight to your foursome's scorecard.
  const today = new Date().toLocaleDateString('en-CA');
  const playRound = roundToPlay(events, me?.id, today);
  const playTee = playRound ? (myTeeTime(playRound, me?.id)?.label ?? null) : null;

  const viewer = me?.role === 'viewer';
  const { settings } = computed;
  const tournament = settings.kind === 'tournament';
  const planned = Math.max(settings.rounds ?? 1, events.length);
  // The next round to point at: mine to play, else the next one scheduled.
  const nextRound = playRound ?? orderEvents(events).find((e) => e.status !== 'final' && (e.date ?? '') >= today) ?? null;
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
  const dock = tournament && playRound && tab === 'standings';

  return (
    <div className={`screen lh ${dock ? 'has-dock' : ''}`}>
      <AppHeader
        layout="split"
        back={{ label: 'Golf', onClick: onBack }}
        action={
          <>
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
          ...(ryderSetup ? [['setup', 'Set up']] : []),
          ['standings', tournament ? (ryderSetup ? 'Board' : 'Leaderboard') : 'Standings'],
          ['rounds', 'Rounds'],
          ['members', tournament ? 'Players' : 'Members'],
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === 'setup' && ryderSetup && <RyderSetup data={data} computed={computed} me={me} reload={reload} onOpenEvent={onOpenEvent} />}
      {tab === 'standings' &&
        (tournament ? (
          <TournamentBoard computed={computed} data={data} reload={reload} onOpenEvent={onOpenEvent} isAdmin={isAdmin} meId={me?.id} />
        ) : (
          <>
            <Standings computed={computed} events={events} members={members} meId={me?.id} title="Season standings" />
            <PayoutsRow
              title="Season payouts"
              data={data}
              settings={settings}
              entrants={computed.standings.length}
              rows={computed.standings.map((r) => ({ key: r.key, name: r.name, position: (r.played ?? 1) > 0 ? r.position : null }))}
              final={false}
              meKey={me?.id}
              isAdmin={isAdmin}
              reload={reload}
            />
          </>
        ))}
      {tab === 'rounds' && <Rounds data={data} computed={computed} isAdmin={isAdmin} meId={me?.id} reload={reload} onOpenEvent={onOpenEvent} />}
      {tab === 'members' && <Members data={data} computed={computed} me={me} isAdmin={isAdmin} reload={reload} />}
      {tab !== 'setup' && !viewer && (
        <div className="code-row">
          <span>Invite code</span>
          <strong>{league.code}</strong>
          <button className="icon-btn cobalt" onClick={copyCode} aria-label={copied ? 'Invite code copied' : 'Copy invite code'}>
            <Icon name={copied ? 'check' : 'copy'} />
          </button>
        </div>
      )}
      {members.length < 2 && tab !== 'members' && tab !== 'setup' && (
        <p className="hint">Invite players with this code, or add them under {tournament ? 'Players' : 'Members'}.</p>
      )}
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

export function Standings({ computed, events, members = [], meId = null, title }) {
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
  const after =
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
                    {ev.tier === 'major' && computed.settings.season === 'points' && <span className="major-tag">Major</span>}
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
            leagueId={data.league.id}
            usesTiers={computed.settings.season === 'points'}
            count={events.length}
            label={tournament ? 'Round' : 'Week'}
            onDone={async (ev) => {
              setAdding(false);
              await reload();
              if (ev) onOpenEvent(ev.id);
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

function AddRound({ data, leagueId, usesTiers, count, label, onDone }) {
  const [name, setName] = useState(`${label} ${count + 1}`);
  const [date, setDate] = useState(() => new Date().toLocaleDateString('en-CA')); // local YYYY-MM-DD
  const [pick, setPick] = useState({ course: null, teeIdx: 0, notes: [] });
  const [tier, setTier] = useState('regular');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function save() {
    const { course, teeIdx } = pick;
    if (!course) return setError('Pick a course: search for it, or type its name and add it as a new course.');
    const raw = course.tees[teeIdx] ?? course.tees[0];
    const tee = { ...raw, rating: Number(raw.rating), slope: Number(raw.slope) };
    const problems = courseProblems(course, tee);
    if (problems.length) return setError(`${problems[0]} Fix it in a casual round's course editor first.`);
    const limit = addRoundProblem(data, date); // plan limits (off until payments go live)
    if (limit) return setError(limit);
    setBusy(true);
    setError('');
    try {
      await saveCourse({ ...course, tees: course.tees.map((t) => ({ ...t, rating: Number(t.rating), slope: Number(t.slope) })) }).catch(() => {});
      const ev = await createEvent(leagueId, {
        name: name.trim() || `${label} ${count + 1}`,
        date,
        tier: usesTiers ? tier : 'regular',
        course: { key: course.id, name: course.name, holes: course.holes, tee: { name: tee.name, rating: tee.rating, slope: tee.slope } },
      });
      onDone(ev);
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }

  return (
    <section className="card">
      <h2>Add a round</h2>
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
      {usesTiers && (
        <Seg
          value={tier}
          options={[
            ['regular', 'Regular round'],
            ['major', 'Major'],
          ]}
          onChange={setTier}
        />
      )}
      <CoursePicker
        course={pick.course}
        teeIdx={pick.teeIdx}
        notes={pick.notes}
        onChange={(next) => {
          setPick(next);
          setError('');
        }}
      />
      {error && <p className="search-error">{error}</p>}
      <div className="row2">
        <button className="btn btn-ghost" onClick={() => onDone(null)}>
          Cancel
        </button>
        <button className="btn btn-primary" onClick={save} disabled={busy}>
          {busy ? 'Saving…' : 'Add round'}
        </button>
      </div>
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

  const groups = usesTeams
    ? [...teamNames.map((t) => [t, members.filter((m) => m.team === t)]), ['No team yet', members.filter((m) => !m.team || !teamNames.includes(m.team))]]
    : [['', members]];

  return (
    <>
      {groups
        .filter(([, list]) => list.length || usesTeams)
        .map(([title, list]) => (
          <section key={title || 'all'} className="people">
            {title && <SectionHead sub={`${list.length} player${list.length === 1 ? '' : 's'}`}>{title}</SectionHead>}
            {list.length === 0 && <p className="muted">Nobody yet.</p>}
            <ul className="saved-players">
              {list.map((m) => (
                <li key={m.id} className="player-row">
                  <button
                    className="saved-player"
                    disabled={!isAdmin}
                    onClick={() =>
                      setEditing({
                        ...m,
                        email: m.inviteEmail ?? '',
                        indexText: m.index == null ? '' : formatIndex(m.index),
                        team: m.team ?? '',
                      })
                    }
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
              ))}
            </ul>
          </section>
        ))}

      <NotPlaying data={data} me={me} isAdmin={isAdmin} reload={reload} />

      {isAdmin &&
        (editing ? (
          <section className="card player-editor">
            <h3>{editing.id ? `Edit ${editing.name}` : 'Invite a player'}</h3>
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
function NotPlaying({ data, me, isAdmin, reload }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const people = data.people ?? data.members;
  const organizers = people.filter((m) => m.role === 'commissioner' && !m.plays);
  const watchers = people.filter((m) => m.role === 'viewer');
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
  if (!meAdmin && !organizers.length && !watchers.length) return null;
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
                ? 'Take yourself out of those matches first (Set up → Matches for a Ryder Cup, or the round’s Manage), then turn this off.'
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
      {error && <p className="search-error">{error}</p>}
    </section>
  );
}

