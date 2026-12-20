import { useCallback, useEffect, useState } from 'react';
import { homeLeagueStatus, loadLeague, respondLeagueInvite, respondRound } from '../lib/leagueApi.js';
import { myTeeTime } from '../lib/league/pairings.js';
import { Icon, SectionHead } from './ui.jsx';

const EMPTY = { invites: [], rounds: [], today: [], upcoming: [] };

// Today's rounds (with each league's data, for my score and position),
// invites waiting for an answer, and upcoming rounds. Checked when the home
// screen opens and when the app comes back to the foreground.
// fetchStatus / fetchLeague: the database, overridable for previews.
export function useHomeStatus(userId, { fetchStatus = homeLeagueStatus, fetchLeague = loadLeague } = {}) {
  const [status, setStatus] = useState(null); // null = still checking
  const [leagues, setLeagues] = useState({}); // leagueId -> loadLeague()
  const load = useCallback(() => {
    fetchStatus(userId, new Date().toLocaleDateString('en-CA')).then((s) => {
      setStatus({ ...EMPTY, ...s });
      for (const t of s.today)
        fetchLeague(t.leagueId)
          .then((data) => setLeagues((l) => ({ ...l, [t.leagueId]: data })))
          .catch(() => {}); // no signal: the card shows the name and course
    });
  }, [userId, fetchStatus, fetchLeague]);
  useEffect(() => {
    load();
    const onShow = () => document.visibilityState === 'visible' && load();
    document.addEventListener('visibilitychange', onShow);
    return () => document.removeEventListener('visibilitychange', onShow);
  }, [load]);
  return { status: status ?? EMPTY, loading: status === null, leagues, reload: load };
}

// Run an answer (accept, decline, I'm in…), then refresh.
export function useAnswer(reload) {
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState('');
  async function answer(key, fn) {
    setBusy(key);
    setError('');
    try {
      await fn();
      reload();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  }
  return { busy, error, answer };
}

// Leagues / tournaments that added you: Accept / Decline.
export function InviteCards({ invites, reload, onOpenLeague }) {
  const { busy, error, answer } = useAnswer(reload);
  if (!invites.length) return null;
  return (
    <div className="hm-invites">
      {invites.map((inv) => (
        <div key={inv.leagueId} className="hm-invite">
          <p>
            You’ve been added to the {inv.kind === 'tournament' ? 'tournament' : 'league'} <strong>{inv.name}</strong>.
          </p>
          <div className="hm-answers">
            <button className="btn btn-primary" disabled={busy === inv.leagueId} onClick={() => answer(inv.leagueId, () => respondLeagueInvite(inv.leagueId, true))}>
              Accept
            </button>
            <button
              className="btn outline"
              disabled={busy === inv.leagueId}
              onClick={() => {
                if (confirm(`Decline ${inv.name}? You'll be taken off it.`)) answer(inv.leagueId, () => respondLeagueInvite(inv.leagueId, false));
              }}
            >
              Decline
            </button>
            <button className="text-btn" onClick={() => onOpenLeague(inv.leagueId)}>
              View
            </button>
          </div>
        </div>
      ))}
      {error && <p className="search-error">{error}</p>}
    </div>
  );
}

const SHORT = 2; // rows before "View all"

// Upcoming league / tournament rounds I'm in. Ones still waiting for an
// answer (within a week) ask "I'm in" / "Can't make it" under the row.
export function ComingUp({ upcoming, asking, reload, onOpen, title = 'Coming up' }) {
  const [all, setAll] = useState(false);
  const { busy, error, answer } = useAnswer(reload);
  if (!upcoming.length) return null;
  const ask = new Set(asking.map((r) => r.event.id));
  const shown = all ? upcoming : upcoming.filter((r, i) => i < SHORT || ask.has(r.event.id));
  return (
    <section>
      <SectionHead
        action={
          (all || shown.length < upcoming.length) && (
            <button className="text-btn" onClick={() => setAll(!all)} aria-expanded={all}>
              {all ? 'Show less' : 'View all'}
            </button>
          )
        }
      >
        {title}
      </SectionHead>
      {shown.map((r) => {
        const d = r.event.date ? new Date(`${r.event.date}T12:00:00`) : null;
        const tee = myTeeTime(r.event, r.memberId)?.label;
        return (
          <div key={r.event.id} className="up">
            <button className="up-row" onClick={() => onOpen(r.leagueId, r.event.id)}>
              {d && (
                <span className="up-date" role="img" aria-label={d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}>
                  <span>{d.toLocaleDateString(undefined, { weekday: 'short' })}</span>
                  <b>{String(d.getDate()).padStart(2, '0')}</b>
                </span>
              )}
              <span className="up-text">
                <strong>{r.leagueName}</strong>
                <span>{[r.event.name, r.event.course?.name, tee].filter(Boolean).join(' · ')}</span>
              </span>
              <Icon name="next" />
            </button>
            {ask.has(r.event.id) && (
              <div className="hm-answers">
                <button className="btn btn-primary" disabled={busy === r.event.id} onClick={() => answer(r.event.id, () => respondRound(r.event.id, true))}>
                  I’m in
                </button>
                <button className="btn outline" disabled={busy === r.event.id} onClick={() => answer(r.event.id, () => respondRound(r.event.id, false))}>
                  Can’t make it
                </button>
              </div>
            )}
          </div>
        );
      })}
      {error && <p className="search-error">{error}</p>}
    </section>
  );
}
