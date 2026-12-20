import { useCallback, useEffect, useRef, useState } from 'react';
import {
  deleteReviewMessage,
  finishReview,
  listReviewMessages,
  rateReview,
  returnReview,
  sendReviewMessage,
} from '../../lib/instructors.js';
import { canFinish, canRate, canReturn, canWrite, isReturned, STAR_WORDS, threadItems } from '../../lib/instructor/reviewThread.js';
import { saveVideoFile } from '../../lib/media.js';
import { timeAgo } from '../../lib/socialFormat.js';
import { Stars } from '../RoundRecap.jsx';

const RETURN_REASONS = ['Too dark', 'Too far away', 'Swing is cut off', 'Film from face-on or down the line'];

// One swing review, for the golfer or the instructor: the swing (Save),
// the conversation (text and videos either way) until the golfer marks it
// fulfilled, then their 1-5 star rating. The instructor can send a poor
// video back. `review` comes from listReviewsForInstructor / listMyReviews.
export default function ReviewThread({ review, meId, otherName, onChanged }) {
  const role = meId === review.instructorId ? 'instructor' : 'student';
  const [messages, setMessages] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    listReviewMessages(review.id)
      .then(setMessages)
      .catch((e) => {
        setError(e.message);
        setMessages((m) => m ?? []);
      });
  }, [review.id]);
  useEffect(() => {
    load();
    if (!canWrite(review, meId)) return undefined;
    const t = setInterval(() => document.visibilityState === 'visible' && load(), 15_000);
    return () => clearInterval(t);
  }, [load, review, meId]);

  const changed = () => {
    load();
    onChanged?.();
  };
  const items = threadItems(review, messages ?? []);

  return (
    <div className="rv-thread stack">
      {review.videoUrl ? (
        <div className="rv-swing">
          <video src={review.videoUrl} poster={review.posterUrl ?? undefined} controls playsInline preload="metadata" />
          <button className="btn btn-ghost outline small" onClick={() => saveVideoFile(review.videoUrl, 'swing')}>
            {role === 'instructor' ? 'Download video' : 'Save video'}
          </button>
        </div>
      ) : (
        <p className="muted">{isReturned(review) ? 'The video was removed.' : 'Video unavailable.'}</p>
      )}
      {review.note && <p className="rv-note">“{review.note}”</p>}

      {isReturned(review) && (
        <div className="card notice">
          <strong>{role === 'instructor' ? 'You asked for a new video.' : `${otherName} asked for a new video.`}</strong>
          {review.returnedReason && <p>{review.returnedReason}</p>}
          {role === 'student' && <p className="muted small">This one doesn’t count toward your month. Send a new swing video.</p>}
        </div>
      )}

      {items.length > 0 && (
        <ul className="rv-messages">
          {items.map((m) => (
            <Bubble key={m.id} m={m} mine={m.senderId === meId} name={m.senderId === meId ? 'You' : otherName} canDelete={!m.legacy && m.senderId === meId && canWrite(review, meId)} onDeleted={changed} onError={setError} />
          ))}
        </ul>
      )}
      {messages === null && <p className="muted small">Loading the conversation…</p>}

      {canWrite(review, meId) && <Composer review={review} meId={meId} role={role} onSent={changed} />}
      {role === 'instructor' && canReturn(review, meId) && <SendBack review={review} onDone={changed} />}
      {role === 'student' && canFinish(review, meId) && <Finish review={review} onDone={changed} />}
      {canRate(review, meId) && <Rate review={review} onDone={changed} />}
      {role === 'instructor' && review.status === 'done' && (
        <div className="rv-rated">
          {review.rating ? (
            <>
              <Stars value={review.rating} size="small" /> <span>{STAR_WORDS[review.rating]}</span>
              {review.ratingNote && <p>“{review.ratingNote}”</p>}
            </>
          ) : (
            <p className="muted small">Fulfilled. Not rated yet.</p>
          )}
        </div>
      )}
      {error && <p className="search-error">{error}</p>}
    </div>
  );
}

function Bubble({ m, mine, name, canDelete, onDeleted, onError }) {
  async function remove() {
    if (!confirm('Delete this message?')) return;
    try {
      await deleteReviewMessage(m);
      onDeleted();
    } catch (e) {
      onError(e.message);
    }
  }
  return (
    <li className={`rv-msg ${mine ? 'mine' : ''}`}>
      <span className="rv-who">
        {name} · {timeAgo(m.createdAt)}
      </span>
      {m.videoUrl && (
        <>
          <video src={m.videoUrl} poster={m.posterUrl ?? undefined} controls playsInline preload="metadata" />
          <button className="link small-link" onClick={() => saveVideoFile(m.videoUrl, 'swing-review')}>
            Save video
          </button>
        </>
      )}
      {m.body && <p>{m.body}</p>}
      {canDelete && (
        <button className="link small-link" onClick={remove}>
          Delete
        </button>
      )}
    </li>
  );
}

function Composer({ review, meId, role, onSent }) {
  const [text, setText] = useState('');
  const [file, setFile] = useState(null);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const input = useRef(null);
  const first = role === 'instructor' && review.status === 'open';

  async function send() {
    setError('');
    setProgress('Sending…');
    try {
      await sendReviewMessage({ review, meId, body: text, file, onProgress: (p) => setProgress(p || 'Sending…') });
      setText('');
      setFile(null);
      onSent();
    } catch (e) {
      setError(e.message);
    } finally {
      setProgress('');
    }
  }

  return (
    <div className="rv-compose">
      <textarea
        rows={first ? 4 : 2}
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={2000}
        placeholder={first ? 'Your feedback and a drill to try…' : role === 'instructor' ? 'Write to them…' : 'Ask a follow-up question…'}
      />
      <input ref={input} type="file" accept="video/*" hidden onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      <div className="rv-compose-row">
        <button className="btn btn-ghost outline" onClick={() => input.current?.click()} disabled={!!progress}>
          {file ? `Video: ${file.name}` : role === 'instructor' ? 'Add a video' : 'Add a swing video'}
        </button>
        {file && (
          <button className="link small-link" onClick={() => setFile(null)}>
            Remove
          </button>
        )}
        <button className="btn btn-primary" disabled={!!progress || (!text.trim() && !file)} onClick={send}>
          {progress || (first ? 'Send feedback' : 'Send')}
        </button>
      </div>
      {error && <p className="search-error">{error}</p>}
    </div>
  );
}

function SendBack({ review, onDone }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!open)
    return (
      <button className="link small-link rv-sendback" onClick={() => setOpen(true)}>
        Video too poor to review? Ask for a new one
      </button>
    );
  async function confirmIt() {
    setBusy(true);
    setError('');
    try {
      await returnReview(review, reason);
      onDone();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }
  return (
    <div className="card rv-box">
      <h4>Ask for a new video</h4>
      <p className="muted small">The video is removed and they get this review back to send again. Tell them what to fix:</p>
      <div className="chip-row">
        {RETURN_REASONS.map((r) => (
          <button key={r} className={`chip ${reason === r ? 'on' : ''}`} onClick={() => setReason(r)}>
            {r}
          </button>
        ))}
      </div>
      <textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} placeholder="What should they change?" />
      <div className="rv-compose-row">
        <button className="btn btn-ghost" onClick={() => setOpen(false)} disabled={busy}>
          Cancel
        </button>
        <button className="btn btn-primary" onClick={confirmIt} disabled={busy}>
          {busy ? 'Sending…' : 'Ask for a new video'}
        </button>
      </div>
      {error && <p className="search-error">{error}</p>}
    </div>
  );
}

function Finish({ review, onDone }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function finish() {
    if (!confirm('Mark this review fulfilled? The conversation closes and you can rate it.')) return;
    setBusy(true);
    try {
      await finishReview(review.id);
      onDone();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }
  return (
    <div className="rv-finish">
      <button className="btn btn-primary full" onClick={finish} disabled={busy}>
        {busy ? 'Saving…' : 'Mark as fulfilled'}
      </button>
      <p className="muted small">Got what you needed? Mark it fulfilled to close the conversation and rate it.</p>
      {error && <p className="search-error">{error}</p>}
    </div>
  );
}

function Rate({ review, onDone }) {
  const [editing, setEditing] = useState(!review.rating);
  const [stars, setStars] = useState(review.rating ?? 0);
  const [note, setNote] = useState(review.ratingNote ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!editing)
    return (
      <div className="rv-rated">
        <Stars value={review.rating} size="small" /> <span>{STAR_WORDS[review.rating]}</span>
        {review.ratingNote && <p>“{review.ratingNote}”</p>}
        <button className="link small-link" onClick={() => setEditing(true)}>
          Change rating
        </button>
      </div>
    );
  async function save() {
    setBusy(true);
    setError('');
    try {
      await rateReview(review.id, stars, note);
      setEditing(false);
      onDone();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="card rv-box">
      <h4>Rate this review</h4>
      <Stars value={stars} onChange={setStars} label="Rate this review" />
      {stars > 0 && <p className="muted small">{STAR_WORDS[stars]}</p>}
      <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} placeholder="Anything to add? (optional)" />
      <p className="muted small">Your stars, note and name show on the instructor’s page. Your swing and messages stay private.</p>
      <button className="btn btn-primary full" onClick={save} disabled={busy || !stars}>
        {busy ? 'Saving…' : 'Save rating'}
      </button>
      {error && <p className="search-error">{error}</p>}
    </div>
  );
}
