import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MAX_PHOTO_TAGS, mentionCandidates } from '../../lib/social.js';
import { tagName } from '../../lib/chatTags.js';
import Avatar from './Avatar.jsx';
import { FeedIcon } from './FeedIcons.jsx';

// Tag who's in a post's photos: tap a spot, pick the person; tap a name to
// take it off. photos: [{ key, url, tags: [{ person, x, y }] }].
export default function TagPeople({ photos, meId, onChange, onClose }) {
  const [at, setAt] = useState(0);
  const [spot, setSpot] = useState(null); // { x, y } waiting for a name
  const photo = photos[Math.min(at, photos.length - 1)];
  const tags = photo.tags ?? [];
  const full = photos.reduce((n, p) => n + (p.tags?.length ?? 0), 0) >= MAX_PHOTO_TAGS;

  function tapPhoto(e) {
    if (full) return;
    const r = e.currentTarget.getBoundingClientRect();
    const part = (v, from, len) => Math.round(Math.min(1, Math.max(0, (v - from) / len)) * 1000) / 1000;
    setSpot({ x: part(e.clientX, r.left, r.width), y: part(e.clientY, r.top, r.height) });
  }
  function pick(person) {
    onChange(photo.key, [...tags.filter((t) => t.person.id !== person.id), { person, ...spot }]);
    setSpot(null);
  }

  return createPortal(
    <div className="tp sheet-backdrop" role="dialog" aria-modal="true" aria-label="Tag people" onClick={(e) => e.target === e.currentTarget && (spot ? setSpot(null) : onClose())}>
      <header className="tp-head">
        {spot ? (
          <button onClick={() => setSpot(null)}>Cancel</button>
        ) : (
          <span className="tp-count">{photos.length > 1 ? `${at + 1} of ${photos.length}` : ''}</span>
        )}
        <h2>{spot ? 'Who’s this?' : 'Tag people'}</h2>
        {spot ? <span /> : <button onClick={onClose}>Done</button>}
      </header>
      {spot ? (
        <PersonPicker meId={meId} onPick={pick} />
      ) : (
        <>
          <div className="tp-stage">
            <div className="tp-photo">
              <img src={photo.url} alt="Tap someone to tag them" onClick={tapPhoto} draggable="false" />
              {tags.map((t) => (
                <button
                  key={t.person.id}
                  className="pt-tag"
                  style={{ left: `clamp(64px, ${t.x * 100}%, calc(100% - 64px))`, top: `min(${t.y * 100}%, calc(100% - 54px))` }}
                  onClick={() => onChange(photo.key, tags.filter((x) => x !== t))}
                  aria-label={`Remove ${tagName(t.person)}`}
                >
                  {tagName(t.person)} <span aria-hidden="true">✕</span>
                </button>
              ))}
            </div>
          </div>
          <footer className="tp-foot">
            {photos.length > 1 && (
              <button onClick={() => setAt(at - 1)} disabled={at === 0} aria-label="Previous photo">
                <FeedIcon name="back" size={24} />
              </button>
            )}
            <p>{full ? `That’s the most people for one post (${MAX_PHOTO_TAGS}).` : tags.length ? 'Tap someone else, or tap a name to take it off.' : 'Tap someone in the photo.'}</p>
            {photos.length > 1 && (
              <button className="tp-next" onClick={() => setAt(at + 1)} disabled={at === photos.length - 1} aria-label="Next photo">
                <FeedIcon name="back" size={24} />
              </button>
            )}
          </footer>
        </>
      )}
    </div>,
    document.body,
  );
}

// Friends first, then anyone on Scribble (2+ letters).
function PersonPicker({ meId, onPick }) {
  const [q, setQ] = useState('');
  const [people, setPeople] = useState(null);
  const box = useRef(null);
  useEffect(() => box.current?.focus(), []);
  useEffect(() => {
    let live = true;
    const t = setTimeout(
      () =>
        mentionCandidates(meId, q, { anyone: true }).then(
          (list) => live && setPeople(list),
          () => live && setPeople([]),
        ),
      q ? 200 : 0,
    );
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [q, meId]);
  return (
    <div className="tp-search">
      <input ref={box} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a name" aria-label="Search a name" autoComplete="off" />
      <ul>
        {people?.map((p) => (
          <li key={p.id}>
            <button onClick={() => onPick(p)}>
              <Avatar profile={p} size={40} />
              <span>
                <strong>{tagName(p)}</strong>
                {p.username && p.displayName && <em>@{p.username}</em>}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {people?.length === 0 && <p>{q.trim().length < 2 ? 'Type a name to find golfers on Scribble.' : 'Nobody on Scribble by that name.'}</p>}
    </div>
  );
}
