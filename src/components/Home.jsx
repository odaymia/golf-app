import { useEffect, useMemo, useState } from 'react';
import { listRounds } from '../lib/storage.js';
import { pullMyRounds } from '../lib/casualRounds.js';
import { splitCasual, todayString } from '../lib/competitions.js';
import { casualCard, leagueCard, orderCards, activeCasualRounds } from '../lib/homeRound.js';
import { competitionLists, dateParts, firstName, gameDay, greeting, upNext } from '../lib/myGolf.js';
import { myTeeTime } from '../lib/league/pairings.js';
import { useMyLeagues } from './LeaguesSection.jsx';
import { ComingUp, InviteCards, useAnswer, useHomeStatus } from './HomeLeagueCards.jsx';
import { OtherRounds } from './HomeHero.jsx';
import RunningTabs from './RunningTabs.jsx';
import { ClubInvites, ClubLogo } from './ClubPage.jsx';
import { myClubs } from '../lib/clubs.js';
import { respondRound } from '../lib/leagueApi.js';
import { Icon, SectionHead, StatRow } from './ui.jsx';
import { GuideLink } from './Guides.jsx';
import NewVersion from './NewVersion.jsx';
import { GolfTop } from './golf/parts.jsx';
import { BannerArt, LeagueArt, Pic, ScorecardArt, TrophyArt } from './golf/art.jsx';

// The Golf tab's first screen. Everyday: Start a round, what's up next, and
// My golf (Tournaments, Leagues, Casual rounds, each its own screen).
// Game day (a round to tee off or resume today, lib/myGolf.js gameDay): the
// pine card with Tee off / Resume round in place of the banner and Up next.
// fetchers / leagues / clubs / rounds: given for previews and tests.
export default function Home({ profile, userId, onNew, onOpen, onOpenLeague, onOpenEvent, onOpenClub, onMyGolf, fetchers, leagues: givenLeagues, clubs: givenClubs, rounds: givenRounds }) {
  const [rounds, setRounds] = useState(givenRounds ?? null);
  const myLeagues = useMyLeagues(!givenLeagues);
  const leagues = givenLeagues ?? myLeagues;
  const { status, loading, leagues: leagueData, reload } = useHomeStatus(userId, fetchers);
  const today = todayString();

  // Course accounts I'm on the staff of, and ones asking me to join (clubs.js).
  const [staffOf, setStaffOf] = useState(givenClubs ?? { clubs: [], invites: [] });
  useEffect(() => {
    if (!givenClubs) myClubs(userId).then(setStaffOf, () => {});
  }, [userId, givenClubs]);

  useEffect(() => {
    if (givenRounds) return;
    listRounds()
      .then(setRounds)
      .catch(() => setRounds([]));
    // Rounds other players started with me in them (and their latest scores).
    pullMyRounds(userId)
      .then((changed) => changed && listRounds().then(setRounds))
      .catch(() => {}); // no signal: the phone's copy is fine
  }, [userId, givenRounds]);

  const cards = useMemo(() => {
    const casual = activeCasualRounds(rounds).map((r) => {
      try {
        return casualCard(r, userId);
      } catch {
        return null; // a damaged round must not take the home screen down
      }
    });
    return orderCards([...status.today.map((t) => leagueCard(t, leagueData[t.leagueId])), ...casual.filter(Boolean)]);
  }, [rounds, status.today, leagueData, userId]);
  const checking = loading && rounds === null;
  const { top, others, done } = gameDay(cards);
  const lists = competitionLists(leagues, today);
  const playingCasual = rounds ? splitCasual(rounds).current.length : null;
  const next = top ? null : upNext({ upcoming: status.upcoming, leagues, today });

  const openCard = (c) => (c.roundId ? onOpen(c.roundId, c.finished) : onOpenEvent(c.leagueId, c.eventId, c.finished ? 'results' : 'score'));
  // Rounds asking "Are you playing?" (Up next answers its own).
  const asking = status.rounds.filter((r) => r.event.id !== next?.eventId);
  return (
    <div className="screen home gh">
      <GolfTop profile={profile} onJoined={onOpenLeague} />
      <h1 className="gh-hello">
        {greeting()}, {firstName(profile.name)}
      </h1>

      {checking ? (
        <div className="gh-wait" aria-busy="true" aria-label="Checking for rounds" />
      ) : top ? (
        <GameDayCard card={top} item={status.today.find((t) => t.event.id === top.eventId)} onOpen={openCard} />
      ) : (
        <button className="gh-start" onClick={onNew}>
          <span>
            Start a round <Pic name="Arrow-Lime" size={28} />
          </span>
          <BannerArt />
        </button>
      )}
      <OtherRounds cards={[...others, ...done]} onOpen={openCard} />
      {!checking && !top && <NewVersion />}

      <ClubInvites
        invites={staffOf.invites}
        onAnswered={(c, yes) => {
          if (yes) onOpenClub(c.id);
          else setStaffOf((s) => ({ ...s, invites: s.invites.filter((x) => x.id !== c.id) }));
        }}
      />
      <InviteCards invites={status.invites} reload={reload} onOpenLeague={onOpenLeague} />

      {next && (
        <UpNext
          next={next}
          asking={status.rounds.some((r) => r.event.id === next.eventId)}
          reload={reload}
          onOpen={() => (next.eventId ? onOpenEvent(next.leagueId, next.eventId, 'results') : onOpenLeague(next.leagueId))}
        />
      )}
      {asking.length > 0 && (
        <ComingUp title="Are you playing?" upcoming={asking} asking={asking} reload={reload} onOpen={(id, eventId) => onOpenEvent(id, eventId, 'results')} />
      )}

      <section className="gh-mine" aria-label="My golf">
        <SectionHead
          action={
            top && (
              <button className="gh-new" onClick={onNew}>
                <Pic name="Plus" size={22} /> New round
              </button>
            )
          }
        >
          My golf
        </SectionHead>
        <MyGolfRow art={<TrophyArt />} title="Tournaments" count={lists?.tournaments.active.length} onClick={() => onMyGolf('tournaments')} />
        <MyGolfRow art={<LeagueArt />} title="Leagues" count={lists?.leagues.active.length} onClick={() => onMyGolf('leagues')} />
        <MyGolfRow art={<ScorecardArt />} title="Casual rounds" count={playingCasual} word="playing" hideZero onClick={() => onMyGolf('casual')} />
        {staffOf.clubs.map((c) => (
          <button key={c.id} className="hm-club" onClick={() => onOpenClub(c.id)}>
            <ClubLogo club={c} size={40} />
            <span>
              <strong>{c.name}</strong>
              <em>{c.role === 'owner' ? 'Your course account' : 'You’re on the course staff'}</em>
            </span>
            <Pic name="Chevron" size={22} />
          </button>
        ))}
      </section>
      <RunningTabs me={userId} myName={profile.name} />
      <GuideLink>How-to guides</GuideLink>
    </div>
  );
}

// One My golf row: drawing, title, "2 active", chevron.
function MyGolfRow({ art, title, count, word = 'active', hideZero = false, onClick }) {
  const show = count != null && !(hideZero && count === 0);
  return (
    <button className="gh-row" onClick={onClick}>
      <span className="gh-art">{art}</span>
      <strong>{title}</strong>
      {show && (
        <em>
          {count} {word}
        </em>
      )}
      <Pic name="Chevron" size={22} />
    </button>
  );
}

// The nearest round coming up: date tile, name, course. When the organizer
// asks who's playing, I'm in / Can't make it under it.
function UpNext({ next, asking, reload, onOpen }) {
  const { busy, error, answer } = useAnswer(reload);
  const d = dateParts(next.date);
  return (
    <section className="gh-next" aria-label="Up next">
      <SectionHead>Up next</SectionHead>
      <button className="up-row" onClick={onOpen}>
        <span className="up-date gh-date" role="img" aria-label={new Date(`${next.date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}>
          <span>{d.month}</span>
          <b>{d.day}</b>
        </span>
        <span className="up-text">
          <strong>{next.title}</strong>
          {next.sub && <span>{next.sub}</span>}
        </span>
        <Pic name="Chevron" size={22} />
      </button>
      {asking && (
        <div className="hm-answers gh-answers">
          <button className="btn btn-primary" disabled={busy === next.eventId} onClick={() => answer(next.eventId, () => respondRound(next.eventId, true))}>
            I’m in
          </button>
          <button className="btn outline" disabled={busy === next.eventId} onClick={() => answer(next.eventId, () => respondRound(next.eventId, false))}>
            Can’t make it
          </button>
        </div>
      )}
      {error && <p className="search-error">{error}</p>}
    </section>
  );
}

// Game day: the round to tee off (or resume), opening its scorecard the
// same way Home always has (casual Play, or the round's Enter scores).
export function GameDayCard({ card, item, onOpen }) {
  const tee = item && !card.started ? myTeeTime(item.event, item.memberId)?.label : null;
  return (
    <section className="gh-day" aria-label={card.started ? 'Round in progress' : 'Today'}>
      <div className="gh-day-top">
        <span className="gh-day-tag">
          <Pic name="Today-Dot" size={10} />
          {card.started ? 'In progress' : 'Today'}
        </span>
        {tee && <span className="gh-day-tee">{tee}</span>}
      </div>
      <h2>{card.title}</h2>
      {card.sub && <p>{card.sub}</p>}
      {card.started && card.stats.length > 0 && (
        <div className="hm-stats">
          <StatRow items={card.stats} />
        </div>
      )}
      <button className="gh-day-go" onClick={() => onOpen(card)}>
        <span>{card.started ? 'Resume round' : 'Tee off'}</span>
        <Pic name="Arrow" size={28} />
      </button>
    </section>
  );
}
