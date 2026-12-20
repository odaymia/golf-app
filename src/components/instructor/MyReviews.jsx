import { useCallback, useEffect, useState } from 'react';
import { listAllMyReviews } from '../../lib/instructors.js';
import { reviewStatus } from '../../lib/instructor/reviewThread.js';
import Avatar from '../social/Avatar.jsx';
import ReviewThread from './ReviewThread.jsx';

const who = (p) => p?.displayName || p?.username || 'Instructor';
const day = (iso) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

// My profile's Swing reviews tab: every swing I've sent, to every
// instructor, newest first, to look back on. Filter by instructor; tap one
// for the swing, the conversation and my rating.
export default function MyReviews({ meId, nav }) {
  const [list, setList] = useState(null);
  const [error, setError] = useState('');
  const [coach, setCoach] = useState('all');
  const [openId, setOpenId] = useState(null);

  const load = useCallback(() => {
    listAllMyReviews(meId)
      .then(setList)
      .catch((e) => {
        setError(e.message);
        setList((l) => l ?? []);
      });
  }, [meId]);
  useEffect(load, [load]);

  if (list === null) return <p className="muted center">Loading…</p>;
  const coaches = [...new Map(list.map((r) => [r.instructorId, r.instructor])).values()];
  const shown = coach === 'all' ? list : list.filter((r) => r.instructorId === coach);

  return (
    <div className="my-reviews">
      {error && <p className="search-error">{error}</p>}
      {!list.length && <p className="muted center">Swing videos you send to instructors show here.</p>}
      {coaches.length > 1 && (
        <div className="chip-row">
          <button className={`chip ${coach === 'all' ? 'on' : ''}`} onClick={() => setCoach('all')}>
            All ({list.length})
          </button>
          {coaches.map((c) => (
            <button key={c.id} className={`chip ${coach === c.id ? 'on' : ''}`} onClick={() => setCoach(c.id)}>
              {who(c)}
            </button>
          ))}
        </div>
      )}
      <ul className="review-list">
        {shown.map((r) => (
          <li key={r.id} className="card">
            <div className="review-head" onClick={() => setOpenId((x) => (x === r.id ? null : r.id))}>
              <Avatar profile={r.instructor} size={36} />
              <span>
                <strong>{who(r.instructor)}</strong>
                <em>
                  {day(r.createdAt)} · {reviewStatus(r, 'student')}
                </em>
              </span>
            </div>
            {openId !== r.id && r.note && <p className="muted small">“{r.note}”</p>}
            {openId === r.id && (
              <>
                <ReviewThread review={r} meId={meId} otherName={who(r.instructor)} onChanged={load} />
                <button className="link small-link" onClick={() => nav('user', { userId: r.instructorId })}>
                  {r.status === 'returned' ? `Send a new video to ${who(r.instructor)}` : `Open ${who(r.instructor)}’s page`}
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
