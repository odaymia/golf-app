// Golf → My golf: the Tournaments, Leagues and Casual rounds screens. Each
// lists what's on now (and what's finished, on its second tab) and opens the
// same league, round and scorecard screens as before. Ordering and wording:
// lib/myGolf.js (tested).
import boardArt from '../../assets/art/leaderboard.webp';
import { useEffect, useMemo, useState } from 'react';
import { listRounds, deleteRound } from '../../lib/storage.js';
import { pullMyRounds, removeSharedRound } from '../../lib/casualRounds.js';
import { splitCasual, todayString } from '../../lib/competitions.js';
import { casualCard, leagueCard } from '../../lib/homeRound.js';
import { competitionLists, dayLabel, lastDate, leagueLines, nextRound, todayFor, tournamentLine } from '../../lib/myGolf.js';
import { myTeeTime } from '../../lib/league/pairings.js';
import { GAME_INFO } from '../../lib/roundSetup.js';
import { useMyLeagues } from '../LeaguesSection.jsx';
import { useHomeStatus } from '../HomeLeagueCards.jsx';
import { Icon, TextTabs } from '../ui.jsx';
import { GuideLink } from '../Guides.jsx';
import { Empty, FixedAction, GolfTitle, GolfTop } from './parts.jsx';
import { LeagueArt, LineIcon, Pic, ScorecardArt, TrophyArt } from './art.jsx';

const tabLabel = (word, n) => (n ? `${word} (${n})` : word);

// Today's Tee off / Resume round for one league or tournament, from Home's
// status (homeLeagueStatus().today) and, once loaded, whether it's started.
function useToday(userId, fetchers) {
  const { status, leagues: data } = useHomeStatus(userId, fetchers);
  return (leagueId) => {
    const t = todayFor(status.today, leagueId);
    if (!t) return null;
    let card = null;
    try {
      card = leagueCard(t, data[t.leagueId]);
    } catch {
      card = null;
    }
    if (card?.finished) return null;
    return { eventId: t.event.id, started: !!card?.started, tee: myTeeTime(t.event, t.memberId)?.label ?? null };
  };
}

function TeeOff({ today, onClick }) {
  return (
    <button className="mg-tee" onClick={onClick}>
      <span>{today.started ? 'Resume round' : 'Tee off'}</span>
      {!today.started && today.tee && <em>{today.tee}</em>}
      <Pic name="Arrow" size={22} />
    </button>
  );
}

const Badge = ({ role }) =>
  role === 'watching' ? <span className="mini-badge">Watching</span> : role === 'organizing' ? <span className="mini-badge">Organizer</span> : null;

// When it's on: "Today", "Sat, Dec 26"; rounds under way, "In progress".
function whenLabel(l, today, done) {
  if (done) return dayLabel(lastDate(l), today);
  const next = nextRound(l, today);
  if (next) return dayLabel(next.date, today);
  return (l.rounds ?? []).length ? 'In progress' : 'No rounds yet';
}
function courseOf(l, today) {
  const next = nextRound(l, today);
  if (next?.course) return next.course;
  const dated = (l.rounds ?? []).filter((r) => r.course).sort((a, b) => ((a.date ?? '') < (b.date ?? '') ? 1 : -1));
  return dated[0]?.course ?? null;
}

// --- Tournaments -----------------------------------------------------------

export function Tournaments({ profile, userId, onBack, onOpenLeague, onOpenEvent, onCreate, leagues: given, fetchers }) {
  const mine = useMyLeagues(!given);
  const lists = competitionLists(given ?? mine, todayString());
  const todayOf = useToday(userId, fetchers);
  const [tab, setTab] = useState('active');
  const today = todayString();
  const list = lists?.tournaments[tab];
  return (
    <div className="screen mg has-fixed">
      <GolfTop back={{ label: 'Golf', onClick: onBack }} profile={profile} onJoined={onOpenLeague} />
      <GolfTitle art={<TrophyArt size={54} />}>Tournaments</GolfTitle>
      <TextTabs
        tabs={[
          ['active', tabLabel('Active', lists?.tournaments.active.length)],
          ['completed', tabLabel('Completed', lists?.tournaments.completed.length)],
        ]}
        value={tab}
        onChange={setTab}
        label="Tournaments"
      />
      {!list && <Empty>Loading…</Empty>}
      {list?.length === 0 && <Empty art={tab === 'active' ? boardArt : null}>{tab === 'active' ? 'No tournaments on right now. Create one, or join one with its code.' : 'No finished tournaments yet.'}</Empty>}
      <ul className="mg-list">
        {list?.map((l) => {
          const t = tab === 'active' ? todayOf(l.id) : null;
          const course = courseOf(l, today);
          return (
            <li key={l.id} className="mg-item">
              <button className="mg-row" onClick={() => onOpenLeague(l.id)}>
                <span className="mg-text">
                  <span className="mg-when">{whenLabel(l, today, tab === 'completed')}</span>
                  <strong>
                    {l.name}
                    <Badge role={l.myRole} />
                  </strong>
                  {course && <span>{course}</span>}
                  <span>{tournamentLine(l.s)}</span>
                </span>
                <Pic name="Chevron" size={22} />
              </button>
              {t && <TeeOff today={t} onClick={() => onOpenEvent(l.id, t.eventId, 'score')} />}
            </li>
          );
        })}
      </ul>
      <GuideLink slug="tournaments">How to run a tournament</GuideLink>
      <FixedAction onClick={onCreate}>Create a tournament</FixedAction>
    </div>
  );
}

// --- Leagues ---------------------------------------------------------------

// League parts the card's rows open (LeagueHome tabs).
const PARTS = [
  ['standings', 'Standings', 'standings'],
  ['rounds', 'Schedule', 'schedule'],
  ['members', 'Players', 'people'],
];

export function Leagues({ profile, userId, onBack, onOpenLeague, onOpenPart, onOpenSeasons, onOpenEvent, onCreate, leagues: given, fetchers }) {
  const mine = useMyLeagues(!given);
  const lists = competitionLists(given ?? mine, todayString());
  const todayOf = useToday(userId, fetchers);
  const [tab, setTab] = useState('active');
  const active = lists?.leagues.active;
  // Past seasons: finished seasons of my leagues, then leagues that are over.
  const past = useMemo(() => {
    if (!lists) return null;
    const all = [...lists.leagues.active, ...lists.leagues.completed];
    const seasons = all.flatMap((l) => (l.seasons ?? []).filter((x) => x.endedAt).map((x) => ({ key: x.id, league: l, label: `${x.name} season`, open: () => onOpenSeasons(l.id) })));
    const over = lists.leagues.completed.map((l) => ({ key: l.id, league: l, label: dayLabel(lastDate(l), todayString()) ?? 'Finished', open: () => onOpenLeague(l.id) }));
    return [...seasons.sort((a, b) => (b.league.seasons[0]?.number ?? 0) - (a.league.seasons[0]?.number ?? 0)), ...over];
  }, [lists, onOpenSeasons, onOpenLeague]);
  return (
    <div className="screen mg has-fixed">
      <GolfTop back={{ label: 'Golf', onClick: onBack }} profile={profile} onJoined={onOpenLeague} />
      <GolfTitle art={<LeagueArt size={54} />}>Leagues</GolfTitle>
      <TextTabs
        tabs={[
          ['active', tabLabel('Active', active?.length)],
          ['past', 'Past seasons'],
        ]}
        value={tab}
        onChange={setTab}
        label="Leagues"
      />
      {!lists && <Empty>Loading…</Empty>}
      {tab === 'active' && active?.length === 0 && <Empty art={boardArt}>No leagues on right now. Create one, or join one with its code.</Empty>}
      {tab === 'active' &&
        active?.map((l) => {
          const [line1, line2] = leagueLines(l.s);
          const current = (l.seasons ?? []).find((x) => !x.endedAt);
          const t = todayOf(l.id);
          return (
            <section key={l.id} className="mg-league" aria-label={l.name}>
              <button className="mg-card" onClick={() => onOpenLeague(l.id)}>
                <span className="mg-card-text">
                  <span className="mg-card-tag">{current ? `${current.name} season` : 'Current season'}</span>
                  <strong>
                    {l.name}
                    <Badge role={l.myRole} />
                  </strong>
                  <span>{line1}</span>
                  {line2 && <span>{line2}</span>}
                </span>
                <Pic name="Chevron-White" size={22} />
              </button>
              {t && <TeeOff today={t} onClick={() => onOpenEvent(l.id, t.eventId, 'score')} />}
              <ul className="mg-parts">
                {PARTS.map(([key, label, icon]) => (
                  <li key={key}>
                    <button className="mg-part" onClick={() => onOpenPart(l.id, key)} aria-label={`${l.name}: ${label}`}>
                      <LineIcon name={icon} size={22} />
                      <span>{label}</span>
                      <Pic name="Chevron" size={20} />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      {tab === 'past' && past?.length === 0 && <Empty>No finished seasons yet. When a season ends, its champion and standings are kept here.</Empty>}
      {tab === 'past' && (
        <ul className="mg-list">
          {past?.map((p) => (
            <li key={p.key} className="mg-item">
              <button className="mg-row" onClick={p.open}>
                <span className="mg-text">
                  <span className="mg-when">{p.label}</span>
                  <strong>{p.league.name}</strong>
                  <span>{leagueLines(p.league.s).filter(Boolean).join(' · ')}</span>
                </span>
                <Pic name="Chevron" size={22} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <GuideLink slug="leagues">How to run a league</GuideLink>
      <FixedAction onClick={onCreate}>Create a league</FixedAction>
    </div>
  );
}

// --- Casual rounds ---------------------------------------------------------

const gamesText = (r) => r.games.map((g) => GAME_INFO[g.type]?.name).filter(Boolean).join(', ') || 'No games';
const playersText = (r) => `${r.players.length} player${r.players.length === 1 ? '' : 's'}`;
const holesDone = (r) => (r.players.length ? r.course.holes.filter((_, h) => r.players.every((p) => r.scores[p.id]?.[h] != null)).length : 0);
const dayOf = (ms) => new Date(ms).toLocaleDateString('en-CA');
const timeOf = (ms) => new Date(ms).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

// ✕ on a round: deletes it (or takes it off my list when someone else started it).
async function removeRound(r, userId) {
  if (r.shared) {
    const owner = r.ownerId === userId;
    if (!confirm(owner ? 'Delete this round for everyone in it? This cannot be undone.' : 'Remove this round from your list? It stays for the other players.')) return false;
    try {
      await removeSharedRound(r, userId);
    } catch (e) {
      alert(e.message);
      return false;
    }
    return true;
  }
  if (!confirm('Delete this round? This cannot be undone.')) return false;
  await deleteRound(r.id);
  return true;
}

export function CasualRounds({ profile, userId, onBack, onOpen, onNew, onOpenLeague, rounds: given }) {
  const [rounds, setRounds] = useState(given ?? null);
  const [tab, setTab] = useState('upcoming');
  const load = () =>
    listRounds()
      .then(setRounds)
      .catch(() => setRounds([]));
  useEffect(() => {
    if (given) return;
    load();
    pullMyRounds(userId)
      .then((changed) => changed && load())
      .catch(() => {});
  }, [userId, given]);
  const split = rounds && splitCasual(rounds);
  const today = todayString();
  async function remove(r) {
    if (await removeRound(r, userId)) load();
  }
  return (
    <div className="screen mg has-fixed">
      <GolfTop back={{ label: 'Golf', onClick: onBack }} profile={profile} onJoined={onOpenLeague} />
      <GolfTitle art={<ScorecardArt size={54} />}>Casual rounds</GolfTitle>
      <TextTabs
        tabs={[
          ['upcoming', 'Upcoming'],
          ['completed', 'Completed'],
        ]}
        value={tab}
        onChange={setTab}
        label="Casual rounds"
      />
      {!split && <Empty>Loading…</Empty>}
      {tab === 'upcoming' && split?.current.length === 0 && <Empty>No rounds going right now. Start one and it shows here while you play.</Empty>}
      {tab === 'completed' && split?.completed.length === 0 && <Empty>No finished rounds yet.</Empty>}
      <ul className="mg-list">
        {tab === 'upcoming' &&
          split?.current.map((r) => {
            let card = null;
            try {
              card = casualCard(r, userId);
            } catch {
              card = null; // a damaged round still lists
            }
            const done = holesDone(r);
            return (
              <li key={r.id} className="mg-item mg-live">
                <button className="mg-row" onClick={() => onOpen(r.id, card?.finished)}>
                  <span className="mg-text">
                    <span className="mg-when">{card?.finished ? 'Every hole is in' : done ? `In progress · Thru ${done}` : dayLabel(dayOf(r.createdAt), today)}</span>
                    <strong>{r.course.name}</strong>
                    <span>{[`Started ${timeOf(r.createdAt)}`, `${r.course.holes.length} holes`, gamesText(r)].join(' · ')}</span>
                    <span className="mg-people">
                      <LineIcon name="peopleMuted" size={18} /> {playersText(r)}
                    </span>
                  </span>
                  <Pic name="Chevron" size={22} />
                </button>
                <button className="mg-tee" onClick={() => onOpen(r.id, card?.finished)}>
                  <span>{card?.finished ? 'Settle up' : card?.started ? 'Resume round' : 'Tee off'}</span>
                  <Pic name="Arrow" size={22} />
                </button>
              </li>
            );
          })}
        {tab === 'completed' &&
          split?.completed.map((r) => (
            <li key={r.id} className="mg-item">
              <div className="mg-row-wrap">
                <button className="mg-row" onClick={() => onOpen(r.id)}>
                  <span className="mg-text">
                    <span className="mg-when">{dayLabel(dayOf(r.createdAt), today)}</span>
                    <strong>{r.course.name}</strong>
                    <span>{[r.status === 'final' ? 'Final' : `Thru ${holesDone(r)}`, `${r.course.holes.length} holes`, gamesText(r)].join(' · ')}</span>
                    <span className="mg-people">
                      <LineIcon name="peopleMuted" size={18} /> {r.players.map((p) => p.name.split(' ')[0]).join(', ')}
                    </span>
                  </span>
                </button>
                <button className="mg-del" onClick={() => remove(r)} aria-label={r.shared && r.ownerId !== userId ? 'Remove round from my list' : 'Delete round'}>
                  <Icon name="close" size={18} />
                </button>
              </div>
            </li>
          ))}
      </ul>
      <GuideLink slug="casual-rounds">How casual rounds work</GuideLink>
      <FixedAction onClick={onNew}>Start a round</FixedAction>
    </div>
  );
}
