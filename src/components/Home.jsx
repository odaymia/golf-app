import { useEffect, useMemo, useState } from 'react';
import { listRounds, deleteRound } from '../lib/storage.js';
import { pullMyRounds, removeSharedRound } from '../lib/casualRounds.js';
import { GAME_INFO } from '../lib/roundSetup.js';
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
export default function Home({ profile, userId, onProfile, onNew, onOpen, onOpenLeague, onCreateLeague, onOpenEvent, onOpenClub, onOpenCrew, onNewCrew, fetchers, leagues: givenLeagues, clubs: givenClubs, crews }) {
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

  async function remove(r) {
    if (r.shared) {
      const owner = r.ownerId === userId;
      if (!confirm(owner ? 'Delete this round for everyone in it? This cannot be undone.' : 'Remove this round from your list? It stays for the other players.'))
        return;
      try {
        await removeSharedRound(r, userId);
      } catch (e) {
        alert(e.message);
        return;
      }
    } else {
      if (!confirm('Delete this round? This cannot be undone.')) return;
      await deleteRound(r.id);
    }
    setRounds(await listRounds());
  }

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
        <LeagueDropdowns leagues={leagues} onOpen={onOpenLeague} onCreate={onCreateLeague} />
        <Dropdown id="casual" title="Casual rounds" value={rounds?.length ? 'View history' : null} count={rounds?.length === 0 ? 0 : null}>
          {rounds === null && <p className="hg-empty">Loading…</p>}
          {rounds?.length === 0 && <p className="hg-empty">No rounds yet. Start one and it will be kept here.</p>}
          {rounds?.map((r) => {
            const done = r.players.length ? r.course.holes.filter((_, h) => r.players.every((p) => r.scores[p.id]?.[h] != null)).length : 0;
            return (
              <div key={r.id} className="hg-item-row">
                <button className="hg-item" onClick={() => onOpen(r.id)}>
                  <span className="hg-item-text">
                    <strong>{r.course.name}</strong>
                    <span>
                      {new Date(r.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} ·{' '}
                      {r.status === 'final' ? 'Final' : `Thru ${done}`} · {r.players.map((p) => p.name.split(' ')[0]).join(', ')}
                    </span>
                    <span>{r.games.map((g) => GAME_INFO[g.type]?.name).join(', ') || 'No games'}</span>
                  </span>
                </button>
                <button className="hg-del" onClick={() => remove(r)} aria-label={r.shared && r.ownerId !== userId ? 'Remove round from my list' : 'Delete round'}>
                  ✕
                </button>
              </div>
            );
          })}
        </Dropdown>
        <RunningTabs me={userId} myName={profile.name} />
      </section>

      <JoinCode profile={profile} onOpen={onOpenLeague} />
    </div>
  );
}
