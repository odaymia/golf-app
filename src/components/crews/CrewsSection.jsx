import { GuideLink } from '../Guides.jsx';
import { useEffect, useState } from 'react';
import { listMyCrews } from '../../lib/crews.js';
import { initials } from '../../lib/crewChat.js';
import { timeAgoLong } from '../../lib/socialFormat.js';
import { Icon } from '../ui.jsx';
import chatArt from '../../assets/art/chat.webp';
import { Empty, FixedAction, GolfTitle, GolfTop } from '../golf/parts.jsx';
import { ClubhouseArt, Pic } from '../golf/art.jsx';

// A club's round picture, or its initials.
// tone 'citron' | 'pine' (the Clubs list alternates them; elsewhere sage).
export function CrewBadge({ crew, size = 44, tone = '' }) {
  return crew.photoUrl ? (
    <img className="crew-badge" src={crew.photoUrl} alt="" width={size} height={size} style={{ width: size, height: size }} />
  ) : (
    <span className={`crew-badge ${tone}`} style={{ width: size, height: size, fontSize: size * (initials(crew.name).length > 2 ? 0.3 : 0.36) }} aria-hidden="true">
      {initials(crew.name)}
    </span>
  );
}

// The Clubs tab: my clubs (private groups of golf friends, each with its
// group chat), newest message first. crews: given for previews.
export default function CrewsSection({ meId, profile, onOpen, onNew, onOpenLeague, crews: given }) {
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

  // Unread: the new message. Else when it was last active, or how many are in it.
  const active = (iso) => {
    const t = timeAgoLong(iso); // "3 hours ago", "Yesterday", "December 16"
    return /^\d|^Just|^Yesterday/.test(t) ? t.toLowerCase() : `on ${t}`;
  };
  const sub = (c) =>
    c.unread && c.last ? c.last.body : c.last ? `Last active ${active(c.last.createdAt)}` : `${c.memberCount} ${c.memberCount === 1 ? 'member' : 'members'}`;
  return (
    <div className="screen mg clubs-tab has-fixed">
      <GolfTop profile={profile} onJoined={onOpenLeague} />
      <GolfTitle art={<ClubhouseArt size={56} />}>Clubs</GolfTitle>
      <div className="mg-rule" />
      {crews === null && <Empty>Loading…</Empty>}
      {crews?.length === 0 && <Empty art={chatArt}>A club is a private group for your golf friends: one chat, round plans, photos, polls and tournament sign-ups.</Empty>}
      <ul className="mg-list">
        {(crews ?? []).map((c, i) => (
          <li key={c.id}>
            <button className={`crew-row ${c.unread ? 'unread' : ''}`} onClick={() => onOpen(c.id)}>
              <CrewBadge crew={c} size={54} tone={i % 2 ? 'pine' : 'citron'} />
              <span className="crew-row-text">
                <strong>{c.name}</strong>
                <em>{sub(c)}</em>
              </span>
              {c.unread && <i className="unread-dot" aria-label="New messages" />}
              <Pic name="Chevron" size={22} />
            </button>
          </li>
        ))}
      </ul>
      <GuideLink slug="clubs">How clubs work</GuideLink>
      <FixedAction onClick={onNew}>Create a club</FixedAction>
    </div>
  );
}
