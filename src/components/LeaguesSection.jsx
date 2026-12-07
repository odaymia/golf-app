import { useEffect, useState } from 'react';
import { joinLeague, listMyLeagues } from '../lib/leagueApi.js';
import { leagueSettings } from '../lib/league/format.js';
import { splitLeagues, todayString } from '../lib/competitions.js';
import { CompletedLink, LeagueRow } from './PastCompetitions.jsx';
import Dropdown from './Dropdown.jsx';
import { Icon } from './ui.jsx';

// My leagues and tournaments (null while loading), with their settings.
export function useMyLeagues() {
  const [leagues, setLeagues] = useState(null);
  useEffect(() => {
    listMyLeagues()
      .then((list) => setLeagues(list.map((l) => ({ ...l, s: leagueSettings(l.settings) }))))
      .catch(() => setLeagues([]));
  }, []);
  return leagues;
}

// Tournaments and Leagues rows for the home screen: only ones on now or
// coming up; finished ones are a "Completed …" row that opens the
// Completed page (onPast(tab), lib/competitions.js).
export function LeagueDropdowns({ leagues, onOpen, onCreate, onPast }) {
  const { current, completed } = splitLeagues(leagues, todayString());
  const isT = (l) => l.s.kind === 'tournament';
  const tournaments = current.filter(isT);
  const regular = current.filter((l) => !isT(l));
  const rows = (items, empty, pastCount) => (
    <>
      {leagues === null && <p className="hg-empty">Loading…</p>}
      {leagues !== null && items.length === 0 && <p className="hg-empty">{pastCount ? empty.replace('yet', 'on now') : empty}</p>}
      {items.map((l) => (
        <LeagueRow key={l.id} league={l} onOpen={onOpen} />
      ))}
    </>
  );
  const pastT = completed.filter(isT).length;
  const pastL = completed.length - pastT;
  return (
    <>
      <Dropdown id="tournaments" title="Tournaments" count={leagues === null ? null : tournaments.length}>
        {rows(tournaments, 'No tournaments yet.', pastT)}
        <button className="hg-add" onClick={() => onCreate('tournament')}>
          + Create a tournament
        </button>
        <CompletedLink label="Completed tournaments" count={pastT} onClick={() => onPast('tournaments')} />
      </Dropdown>
      <Dropdown id="leagues" title="Leagues" count={leagues === null ? null : regular.length}>
        {rows(regular, 'No leagues yet.', pastL)}
        <button className="hg-add" onClick={() => onCreate('league')}>
          + Create a league
        </button>
        <CompletedLink label="Completed leagues" count={pastL} onClick={() => onPast('leagues')} />
      </Dropdown>
    </>
  );
}

// Join a league or tournament with its code: your reserved spot if you're
// playing, otherwise you follow along (supabase/join_code.sql).
export function JoinCode({ profile, onOpen }) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState('');

  async function join(e) {
    e.preventDefault();
    if (code.trim().length < 6) return setError('Codes are 6 letters and numbers.');
    setJoining(true);
    setError('');
    try {
      onOpen(await joinLeague(code.trim(), profile));
    } catch (err) {
      setError(err.message);
      setJoining(false);
    }
  }

  if (!open)
    return (
      <button className="hm-join" onClick={() => setOpen(true)}>
        <Icon name="ticket" size={28} /> <span>Join with a code</span>
      </button>
    );
  return (
    <section className="home-join">
      <p>Enter the 6-character code for the league or tournament.</p>
      <form className="join-row" onSubmit={join}>
        <input
          autoFocus
          value={code}
          placeholder="ABC123"
          autoCapitalize="characters"
          aria-label="Invite code"
          onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
        />
        <button className="btn btn-primary" disabled={joining}>
          {joining ? 'Joining…' : 'Join'}
        </button>
      </form>
      {error && <p className="search-error">{error}</p>}
    </section>
  );
}
