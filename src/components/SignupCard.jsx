import { useState } from 'react';
import { updateLeague, withdrawSignup } from '../lib/leagueApi.js';
import { closesAtFor, closesDay, defaultLimit, normalizeSignup, signupCount, signupLink, signupState } from '../lib/signup.js';
import { SwitchRow } from './controls.jsx';
import { Disclosure } from './ui.jsx';

// Online sign-up for a league or tournament (supabase/signup.sql). The
// organizer turns it on, sets how many spots and when it closes, and shares
// the link; once it's open anyone in it can share the link too, and a player
// can give their spot back before they have scores.
export default function SignupCard({ data, me, isAdmin, reload, onLeft }) {
  const settings = data.league.settings ?? {};
  const saved = normalizeSignup(settings.signup);
  const [limit, setLimit] = useState(saved.limit ?? '');
  const [day, setDay] = useState(closesDay(saved.closesAt));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const players = data.members.length;
  const state = signupState(saved, players);
  const link = signupLink(data.league.code);
  const tournament = settings.kind === 'tournament';
  const mine = me && me.role === 'member' && me.plays && !Object.values(data.scores).some((byMember) => (byMember[me.id] ?? []).some((g) => g != null));

  if (!isAdmin && !saved.on) return null;

  async function save(next) {
    setBusy(true);
    setError('');
    try {
      await updateLeague(data.league.id, { settings: { ...settings, signup: normalizeSignup(next) } });
      await reload();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const draft = { ...saved, limit: limit === '' ? null : Number(limit), closesAt: closesAtFor(day) };
  const dirty = draft.limit !== saved.limit || draft.closesAt !== saved.closesAt;

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Couldn’t copy. Press and hold the link to copy it.');
    }
  }
  async function share() {
    try {
      await navigator.share({ title: `Sign up: ${data.league.name}`, text: `Sign up for ${data.league.name} on Scribble Golf Club:`, url: link });
    } catch {
      // closed the share sheet
    }
  }
  async function leave() {
    if (!window.confirm(`Give your spot in ${data.league.name} back? You can sign up again while there’s room.`)) return;
    setBusy(true);
    try {
      await withdrawSignup(data.league.id);
      onLeft?.();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }

  const status = !saved.on ? 'Off' : state.open ? 'Open' : state.reason === 'full' ? 'Full' : 'Closed';
  return (
    <Disclosure className="signup-card" title="Online sign-up" value={status} defaultOpen={saved.on && (isAdmin || state.open)}>
      <p className="hint">
        Share one link and players sign themselves up{tournament ? '' : ' for the league'}: no adding everyone by hand. Everyone needs a Scribble account (free).
      </p>
      {isAdmin && (
        <>
          <SwitchRow
            label="Let players sign up"
            checked={saved.on}
            onChange={(on) => !busy && save({ ...draft, on, limit: on && draft.limit == null && !saved.on ? defaultLimit(settings) : draft.limit })}
          />
          {saved.on && (
            <div className="row2 signup-fields">
              <label className="field">
                <span>Spots (blank = no limit)</span>
                <input inputMode="numeric" value={limit} onChange={(e) => setLimit(e.target.value.replace(/\D/g, '').slice(0, 3))} placeholder="No limit" />
              </label>
              <label className="field">
                <span>Closes (optional)</span>
                <input type="date" value={day} onChange={(e) => setDay(e.target.value)} />
              </label>
            </div>
          )}
          {saved.on && dirty && (
            <button className="btn btn-primary" disabled={busy} onClick={() => save(draft)}>
              Save
            </button>
          )}
        </>
      )}
      {saved.on && (
        <>
          <p className="signup-count">{signupCount(players, state.spotsLeft)}</p>
          {state.open ? (
            <>
              <p className="share-link">
                <a href={link} target="_blank" rel="noreferrer">
                  {link.replace('https://', '')}
                </a>
              </p>
              <div className="share-actions">
                <button className="btn btn-ghost outline" onClick={copy}>
                  {copied ? 'Copied' : 'Copy link'}
                </button>
                {typeof navigator !== 'undefined' && navigator.share && (
                  <button className="btn btn-ghost outline" onClick={share}>
                    Share
                  </button>
                )}
              </div>
            </>
          ) : (
            <p className="hint">{state.reason === 'full' ? 'Full: nobody else can sign up until you add spots.' : 'Closed: nobody else can sign up.'}</p>
          )}
        </>
      )}
      {mine && !isAdmin && saved.on && (
        <button className="text-btn signup-leave" disabled={busy} onClick={leave}>
          Can’t play? Give my spot back
        </button>
      )}
      {error && <p className="search-error">{error}</p>}
    </Disclosure>
  );
}
