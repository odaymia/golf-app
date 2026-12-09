import { useEffect, useState } from 'react';
import { findGolfers } from '../../lib/social.js';
import Avatar from '../social/Avatar.jsx';

// Search Scribble golfers (friends first) and pick several.
// picked: [{ id, name, avatarUrl }]; skip: ids already in the club.
// max: at most this many (picking one more drops the earliest pick).
export default function PeoplePicker({ meId, picked, onChange, skip = [], max = null }) {
  const [q, setQ] = useState('');
  const [found, setFound] = useState([]);
  useEffect(() => {
    const t = setTimeout(() => findGolfers(meId, q).then(setFound, () => setFound([])), q ? 250 : 0);
    return () => clearTimeout(t);
  }, [q, meId]);

  const has = (id) => picked.some((p) => p.id === id);
  const toggle = (g) => {
    const next = has(g.id) ? picked.filter((p) => p.id !== g.id) : [...picked, { id: g.id, name: g.name, avatarUrl: g.avatarUrl }];
    onChange(max && next.length > max ? next.slice(-max) : next);
  };
  const list = found.filter((g) => g.id !== meId);
  return (
    <div className="crew-pick">
      {picked.length > 0 && (
        <ul className="crew-chips" aria-label="Picked">
          {picked.map((p) => (
            <li key={p.id}>
              <button onClick={() => toggle(p)} aria-label={`Take ${p.name} off`}>
                {p.name} ✕
              </button>
            </li>
          ))}
        </ul>
      )}
      <input className="share-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search golfers by name or username" aria-label="Search golfers" />
      <ul className="people-pick">
        {list.map((g) => {
          const inClub = skip.includes(g.id);
          return (
            <li key={g.id}>
              <button onClick={() => !inClub && toggle(g)} disabled={inClub} aria-pressed={has(g.id)}>
                <Avatar profile={{ displayName: g.name, avatarUrl: g.avatarUrl }} size={40} />
                <span>
                  <strong>{g.name}</strong>
                  {g.username && g.username !== g.name ? <em>@{g.username}</em> : g.friend ? <em>You follow</em> : null}
                </span>
                {inClub ? <em className="crew-in">In the club</em> : <i className={`crew-check ${has(g.id) ? 'on' : ''}`} aria-hidden="true" />}
              </button>
            </li>
          );
        })}
      </ul>
      {q.trim().length >= 2 && list.length === 0 && <p className="muted small">No golfers found. They need the Scribble app first.</p>}
    </div>
  );
}
