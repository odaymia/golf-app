import { useEffect, useMemo, useState } from 'react';
import { listRounds } from '../lib/storage.js';
import { pullMyRounds } from '../lib/casualRounds.js';
import { splitCasual } from '../lib/competitions.js';
import { CasualRoundRow, CompletedLink } from './PastCompetitions.jsx';
import { activeCasualRounds, casualCard, leagueCard, orderCards } from '../lib/homeRound.js';
import { JoinCode, LeagueDropdowns, useMyLeagues } from './LeaguesSection.jsx';
import { ComingUp, InviteCards, useHomeStatus } from './HomeLeagueCards.jsx';
import HomeHero, { OtherRounds } from './HomeHero.jsx';
import Dropdown from './Dropdown.jsx';
import RunningTabs from './RunningTabs.jsx';
import { ClubInvites, ClubLogo } from './ClubPage.jsx';
import { myClubs } from '../lib/clubs.js';
import CrewsSection from './crews/CrewsSection.jsx';
import { ActionButton, Icon, Logo, PageTitle, SectionHead } from './ui.jsx';

const greeting = (h = new Date().getHours()) => (h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening');

// The first screen everyone sees: the round to play or continue, what's
// coming up, then leagues, tournaments and past rounds.
// fetchers: overrides for previews ({ fetchStatus, fetchLeague }).
export default function Home({ profile, userId, onProfile, onNew, onOpen, onOpenLeague, onCreateLeague, onOpenEvent, onOpenClub, onOpenCrew, onNewCrew, onPast, fetchers, leagues: givenLeagues, clubs: givenClubs, crews }) {
  const [rounds, setRounds] = useState(null);
  const myLeagues = useMyLeagues();
  const leagues = givenLeagues ?? myLeagues;
  const { status, loading, leagues: leagueData, reload } = useHomeStatus(userId, fetchers);

  // Clubs I'm on the staff of, and clubs asking me to join (clubs.js).
  const [staffOf, setStaffOf] = useState(givenClubs ?? { clubs: [], invites: [] });
  useEffect(() => {
    if (!givenClubs) myClubs(userId).then(setStaffOf, () => {});
  }, [userId, givenClubs]);

  useEffect(() => {
    listRounds()
      .then(setRounds)
      .catch(() => setRounds([]));
    // Rounds other players started with me in them (and their latest scores).
    pullMyRounds(userId)
      .then((changed) => changed && listRounds().then(setRounds))
      .catch(() => {}); // no signal: the phone's copy is fine
  }, [userId]);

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
  // Only rounds being played are listed; finished ones are on the Completed page.
  const casual = useMemo(() => splitCasual(rounds ?? []), [rounds]);

  const openCard = (c) => (c.roundId ? onOpen(c.roundId, c.finished) : onOpenEvent(c.leagueId, c.eventId, c.finished ? 'results' : 'score'));
  const first = profile.name.trim().split(/\s+/)[0] || 'golfer';
  const [top, ...others] = cards;
  return (
    <div className="screen home">
      <header className="hm-head">
        <Logo />
        <button className="hm-me" onClick={onProfile} aria-label="Your profile">
          {profile.name.trim().charAt(0).toUpperCase()}
        </button>
      </header>
      <PageTitle sub={`${greeting()}, ${first}.`}>Your golf</PageTitle>

      {checking ? (
        <div className="panel hm-hero hm-wait" aria-busy="true" aria-label="Checking for rounds" />
      ) : (
        <HomeHero card={top} item={status.today.find((t) => t.event.id === top?.eventId)} onOpen={openCard} onNew={onNew} />
      )}
      <OtherRounds cards={others} onOpen={openCard} />
      {(top || checking) && (
        <ActionButton tone="outline" className="hm-new" onClick={onNew}>
          <Icon name="plus" /> New round
        </ActionButton>
      )}

      <ClubInvites
        invites={staffOf.invites}
        onAnswered={(c, yes) => {
          if (yes) onOpenClub(c.id);
          else setStaffOf((s) => ({ ...s, invites: s.invites.filter((x) => x.id !== c.id) }));
        }}
      />
      <InviteCards invites={status.invites} reload={reload} onOpenLeague={onOpenLeague} />
      <ComingUp upcoming={status.upcoming} asking={status.rounds} reload={reload} onOpen={(id, eventId) => onOpenEvent(id, eventId, 'results')} />

      {onOpenCrew && <CrewsSection meId={userId} onOpen={onOpenCrew} onNew={onNewCrew} crews={crews} />}

      <section aria-label="Your competitions">
        <SectionHead>Your competitions</SectionHead>
        {staffOf.clubs.map((c) => (
          <button key={c.id} className="hm-club" onClick={() => onOpenClub(c.id)}>
            <ClubLogo club={c} size={40} />
            <span>
              <strong>{c.name}</strong>
              <em>{c.role === 'owner' ? 'Your course account' : 'You’re on the course staff'}</em>
            </span>
            <Icon name="next" />
          </button>
        ))}
        <LeagueDropdowns leagues={leagues} onOpen={onOpenLeague} onCreate={onCreateLeague} onPast={onPast} />
        <Dropdown id="casual" title="Casual rounds" count={rounds === null ? null : casual.current.length}>
          {rounds === null && <p className="hg-empty">Loading…</p>}
          {rounds?.length === 0 && <p className="hg-empty">No rounds yet. Start one and it will be kept here.</p>}
          {rounds?.length > 0 && casual.current.length === 0 && <p className="hg-empty">No rounds being played right now.</p>}
          {casual.current.map((r) => (
            <CasualRoundRow key={r.id} round={r} userId={userId} onOpen={onOpen} onRemoved={() => listRounds().then(setRounds)} />
          ))}
          <CompletedLink label="Completed rounds" count={casual.completed.length} onClick={() => onPast('rounds')} />
        </Dropdown>
        <RunningTabs me={userId} myName={profile.name} />
      </section>

      <JoinCode profile={profile} onOpen={onOpenLeague} />
    </div>
  );
}
