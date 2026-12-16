import { useEffect, useState } from 'react';
import { findGolfers } from '../lib/social.js';
import { linkAccount } from '../lib/leagueApi.js';
import { formatIndex } from '../lib/roundSetup.js';
import Avatar from './social/Avatar.jsx';

// A commissioner links a name-only spot (an imported or invited player) to
// that golfer's Scribble account: search, tap, confirm. Everything on the
// spot (scores, past years) becomes theirs; they accept on Home.
export default function LinkAccount({ spot, people, meId, act, busy }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState(spot.name);
  const [list, setList] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return undefined;
    let live = true;
    const t = setTimeout(
      () =>
        findGolfers(meId, q)
          .then((g) => live && setList(g))
          .catch((e) => live && (setError(e.message), setList([]))),
      q.trim() ? 250 : 0,
    );
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [open, q, meId]);

  if (!open)
    return (
      <button className="btn btn-ghost btn-small" disabled={busy} onClick={() => setOpen(true)}>
        Link to their account
      </button>
    );

  const pick = (g) => {
    const already = people.find((p) => p.userId === g.id);
    const text = already
      ? `${g.name} is already in here as ${already.name}. Move everything of ${spot.name} (scores, past years) onto them? The ${spot.name} spot is then removed.`
      : `Link ${spot.name} to ${g.name}'s Scribble account? Their scores and past years become ${g.name}'s, and ${g.name} gets an Accept / Decline on their Home screen.`;
    if (confirm(text)) act(() => linkAccount(spot, g, people));
  };

  return (
    <div className="card add-members link-account">
      <div className="pro-card-head">
        <h3>Who is {spot.name} on Scribble?</h3>
        <button className="btn btn-ghost btn-small" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
      <input
        className="share-search"
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search golfers on Scribble"
        aria-label="Search golfers"
      />
      {list === null && <p className="muted">Searching…</p>}
      {list && list.length === 0 && (
        <p className="muted small">{q.trim().length >= 2 ? 'Nobody by that name on Scribble yet. Send them the invite link instead.' : 'Type their name.'}</p>
      )}
      <ul className="people-pick">
        {(list ?? []).map((g) => (
          <li key={g.id}>
            <button onClick={() => pick(g)} disabled={busy}>
              <Avatar profile={g} size={40} />
              <span>
                <strong>{g.name}</strong>
                <em>
                  {g.username ? `@${g.username}` : ''}
                  {g.index != null ? ` · index ${formatIndex(g.index)}` : ''}
                </em>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {error && <p className="search-error">{error}</p>}
    </div>
  );
}
