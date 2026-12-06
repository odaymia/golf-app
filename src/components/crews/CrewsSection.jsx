import { useEffect, useState } from 'react';
import { listMyCrews } from '../../lib/crews.js';
import { initials } from '../../lib/crewChat.js';
import { timeAgo } from '../../lib/socialFormat.js';
import { Icon, SectionHead } from '../ui.jsx';

// A club's round picture, or its initials.
export function CrewBadge({ crew, size = 44 }) {
  return crew.photoUrl ? (
    <img className="crew-badge" src={crew.photoUrl} alt="" width={size} height={size} style={{ width: size, height: size }} />
  ) : (
    <span className="crew-badge" style={{ width: size, height: size, fontSize: size * 0.36 }} aria-hidden="true">
      {initials(crew.name)}
    </span>
  );
}

// Home: "Your clubs" (private groups of friends, each with its group chat).
// crews: given for previews.
export default function CrewsSection({ meId, onOpen, onNew, crews: given }) {
  const [crews, setCrews] = useState(given ?? null);
  useEffect(() => {
    if (given) return;
    const load = () => listMyCrews(meId).then(setCrews, () => setCrews((c) => c ?? []));
    load();
    const t = setInterval(load, 30000);
    const onShow = () => document.visibilityState === 'visible' && load();
    document.addEventListener('visibilitychange', onShow);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', onShow);
    };
  }, [meId, given]);

  const preview = (c) => (c.last ? `${c.last.senderId === meId ? 'You: ' : ''}${c.last.body}` : `${c.memberCount} ${c.memberCount === 1 ? 'member' : 'members'}`);
  return (
    <section aria-label="Your clubs" className="crews-home">
      <SectionHead
        sub={crews?.length ? null : 'A private group for your golf friends: one chat, round plans, photos, polls and tournament sign-ups.'}
        action={
          <button className="btn btn-ghost outline crew-new" onClick={onNew}>
            <Icon name="plus" size={18} /> New club
          </button>
        }
      >
        Your clubs
      </SectionHead>
      {(crews ?? []).map((c) => (
        <button key={c.id} className={`crew-row ${c.unread ? 'unread' : ''}`} onClick={() => onOpen(c.id)}>
          <CrewBadge crew={c} />
          <span className="crew-row-text">
            <strong>{c.name}</strong>
            <em>{preview(c)}</em>
          </span>
          {c.last && <span className="crew-row-time">{timeAgo(c.last.createdAt)}</span>}
          {c.unread && <i className="unread-dot" aria-label="New messages" />}
        </button>
      ))}
    </section>
  );
}
