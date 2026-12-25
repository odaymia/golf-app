import { useEffect, useMemo, useState } from 'react';
import {
  CHAT_VIDEO_MAX_MB,
  CHAT_VIDEO_MAX_SECONDS,
  MAX_POLL_OPTIONS,
  MORE_REACTIONS,
  QUICK_REACTIONS,
  cleanPlan,
  cleanPoll,
  eventData,
  pinText,
  planProblem,
  planTally,
  pollProblem,
  reactionEmoji,
  videoProblem,
} from '../../lib/crewChat.js';
import { addCrewMembers, myOrganizedLeagues, openSignupFor, personName } from '../../lib/crews.js';
import { canShrinkVideo } from '../../lib/media.js';
import { MAX_VIDEO_PICK_BYTES, videoPreview } from '../../lib/upload.js';
import { appInviteText } from '../../lib/appLinks.js';
import { Pic } from '../golf/art.jsx';
import Avatar from '../social/Avatar.jsx';
import PeoplePicker from './PeoplePicker.jsx';
import { ChatIcon } from './chatIcons.jsx';
import { shortDate } from '../../lib/display.js';
import { listCourses } from '../../lib/storage.js';
import { SwitchRow } from '../controls.jsx';
import CourseSearch from '../CourseSearch.jsx';
import { PlanPanel, Sheet } from './CrewCards.jsx';

// Bottom sheets in a club chat: the + menu, polls, rounds, tournaments and
// leagues to share, a photo or video before it's sent, Invite, the
// long-press menu and who reacted. Each draws on the page (Sheet).

// The + menu.
export function AddSheet({ onPick, onClose }) {
  const items = [
    ['camera', 'Camera', 'Take a photo or video', <ChatIcon key="i" name="camera" size={24} />],
    ['library', 'Photo library', 'Photos and videos on your phone', <ChatIcon key="i" name="gallery" size={24} />],
    ['plan', 'Share a casual round', 'A day, a course, a tee time: who’s in?', <Pic key="i" name="Casual-Rounds" size={30} />],
    ['tournament', 'Share a tournament', 'Everyone can see it and sign up', <Pic key="i" name="Tournaments" size={30} />],
    ['league', 'Share a league', 'Everyone can see it and sign up', <Pic key="i" name="Leagues" size={30} />],
    ['poll', 'Create a poll', 'Ask the club', <ChatIcon key="i" name="poll" size={24} strokeWidth={2.2} />],
  ];
  return (
    <Sheet title="Share with the club" onClose={onClose}>
      <ul className="cc-add">
        {items.map(([key, label, sub, icon]) => (
          <li key={key}>
            <button onClick={() => onPick(key)}>
              <span className="cc-add-icon">{icon}</span>
              <span className="cc-add-text">
                <strong>{label}</strong>
                <em>{sub}</em>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

// A photo or video picked: see it, add a caption, Send. A video longer than
// the limit can't be sent (checked before any shrinking).
export function MediaSheet({ media, onReady, onSend, onClose }) {
  const [caption, setCaption] = useState('');
  const [problem, setProblem] = useState('');
  const [ready, setReady] = useState(media.kind === 'photo');
  const url = useMemo(() => URL.createObjectURL(media.file), [media.file]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  useEffect(() => {
    if (media.kind !== 'video') return;
    if (media.file.size > MAX_VIDEO_PICK_BYTES || (!canShrinkVideo() && media.file.size > CHAT_VIDEO_MAX_MB * 1024 * 1024))
      setProblem(`That video is too big to send (${Math.ceil(media.file.size / 1024 / 1024)} MB).`);
  }, [media]);
  const video = media.kind === 'video';
  return (
    <Sheet title={video ? 'Send a video' : 'Send a photo'} onClose={onClose} className="cc-media-sheet">
      <div className="cc-media-preview">
        {video ? (
          <video
            src={videoPreview(url)}
            controls
            playsInline
            preload="metadata"
            onLoadedMetadata={(e) => {
              const v = e.currentTarget;
              onReady?.(v.videoWidth, v.videoHeight);
              const p = videoProblem({ size: 0, duration: v.duration });
              if (p) setProblem(p);
              setReady(true);
            }}
            onError={() => setReady(true)} // an iPhone HEVC video this browser can't show: it gets converted
          />
        ) : (
          <img src={url} alt="" onLoad={(e) => onReady?.(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight)} />
        )}
      </div>
      <label className="field">
        <span>Caption (optional)</span>
        <input value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={300} placeholder={video ? 'What a shot…' : 'Add a caption'} />
      </label>
      {video && !problem && (
        <p className="muted small">Videos up to {Math.round(CHAT_VIDEO_MAX_SECONDS / 60)} minutes. It’s made smaller on your phone first, so it sends faster.</p>
      )}
      {problem && <p className="crew-err">{problem}</p>}
      <button className="btn btn-primary btn-xl" onClick={() => onSend(caption.trim())} disabled={!!problem || !ready}>
        Send
      </button>
    </Sheet>
  );
}

// Invite: add Scribble members to the club, or send someone the app.
export function InviteSheet({ crew, meId, onClose, onAdded }) {
  const [picked, setPicked] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  async function add() {
    setBusy(true);
    setError('');
    try {
      await addCrewMembers(
        crew.id,
        picked.map((p) => p.id),
      );
      setDone(`${picked.length === 1 ? 'Added 1 person' : `Added ${picked.length} people`} to ${crew.name}.`);
      setPicked([]);
      onAdded?.();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function share() {
    const text = appInviteText();
    try {
      if (navigator.share) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        setDone('Invite copied. Paste it in a text or email.');
      }
    } catch {
      // closed the share sheet
    }
  }
  return (
    <Sheet title={`Invite to ${crew.name}`} onClose={onClose} closeLabel="Done">
      <p className="muted small">Add people who are on Scribble. They’ll see the club on their Clubs tab.</p>
      <PeoplePicker meId={meId} picked={picked} onChange={setPicked} skip={crew.members.map((p) => p.id)} />
      {error && <p className="crew-err">{error}</p>}
      {done && <p className="cc-done">{done}</p>}
      <button className="btn btn-primary btn-xl" onClick={add} disabled={busy || !picked.length}>
        {busy ? 'Adding…' : picked.length ? `Add ${picked.length} to the club` : 'Pick people to add'}
      </button>
      <div className="cc-invite-new">
        <p>Not on Scribble yet?</p>
        <button className="btn btn-ghost outline" onClick={share}>
          <ChatIcon name="share" size={18} /> Invite someone to Scribble
        </button>
      </div>
    </Sheet>
  );
}

// Long press on a message: react (six emoji, more under +), then Reply,
// Copy, Edit, Pin, Save, Delete; Report / Block on someone else's.
export function MessageMenu(props) {
  const { m, mine, mineReaction, seenLine, canEdit, canDelete, canCopy, pinFull, name, onClose } = props;
  const [moreOpen, setMoreOpen] = useState(false);
  const act = (fn) => () => {
    onClose();
    fn();
  };
  const row = (icon, label, fn, extra = {}) => (
    <li>
      <button onClick={act(fn)} className={extra.danger ? 'danger' : ''} disabled={extra.disabled} title={extra.title}>
        <ChatIcon name={icon} size={21} />
        {label}
      </button>
    </li>
  );
  return (
    <Sheet title="Message" onClose={onClose} className="cc-menu">
      <p className="cc-menu-quote">{pinText(m)}</p>
      <div className="cc-react-bar" role="group" aria-label="React">
        {QUICK_REACTIONS.map((e) => (
          <button key={e} className={mineReaction === e ? 'on' : ''} aria-pressed={mineReaction === e} onClick={act(() => props.onReact(e))}>
            {e}
          </button>
        ))}
        <button className={`cc-react-more ${moreOpen ? 'on' : ''}`} aria-label="More reactions" aria-expanded={moreOpen} onClick={() => setMoreOpen((x) => !x)}>
          <ChatIcon name="plus" size={20} />
        </button>
      </div>
      {moreOpen && (
        <div className="cc-react-grid" role="group" aria-label="More reactions">
          {MORE_REACTIONS.map((e) => (
            <button key={e} className={mineReaction === e ? 'on' : ''} aria-pressed={mineReaction === e} onClick={act(() => props.onReact(e))}>
              {e}
            </button>
          ))}
        </div>
      )}
      <ul className="cc-menu-list">
        {row('reply', 'Reply', props.onReply)}
        {canCopy && row('copy', 'Copy', props.onCopy)}
        {canEdit && row('edit', 'Edit', props.onEdit)}
        {row('pin', m.pinnedAt ? 'Unpin' : 'Pin', props.onPin, { disabled: pinFull, title: pinFull ? 'Three are pinned. Unpin one first.' : undefined })}
        {m.kind === 'video' && m.videoUrl && row('download', 'Save video', () => saveVideo(m))}
        {mineReaction && row('smile', `Take back my ${mineReaction}`, () => props.onReact(mineReaction))}
        {canDelete && row('trash', 'Delete', props.onDelete, { danger: true })}
        {!mine && row('report', 'Report', props.onReport)}
        {!mine && row('block', `Block ${name}`, props.onBlock, { danger: true })}
      </ul>
      {seenLine && <p className="cc-menu-seen">{seenLine}</p>}
    </Sheet>
  );
}

// Save a video: the phone's share sheet (Save Video) where it can take a
// file, else download it.
async function saveVideo(m) {
  try {
    const blob = await (await fetch(m.videoUrl)).blob();
    const file = new File([blob], `scribble-video.${blob.type.includes('quicktime') ? 'mov' : 'mp4'}`, { type: blob.type || 'video/mp4' });
    if (navigator.canShare?.({ files: [file] })) return await navigator.share({ files: [file] });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  } catch {
    window.open(m.videoUrl, '_blank', 'noopener');
  }
}

// Who reacted: each person and their emoji; mine can be taken back here.
export function ReactorsSheet({ m, meId, hidden, people, onRemove, onClose }) {
  const list = (m.reactions ?? []).filter((r) => !hidden.has(r.userId)).sort((a, b) => (a.at ?? '').localeCompare(b.at ?? ''));
  return (
    <Sheet title="Reactions" onClose={onClose} closeLabel="Close">
      <ul className="cc-reactors">
        {list.map((r) => {
          const p = people.get(r.userId);
          return (
            <li key={r.userId}>
              <Avatar profile={p ?? { displayName: '?' }} size={36} />
              <span className="cc-reactor-name">
                {r.userId === meId ? 'You' : p ? personName(p) : 'Former member'}
                {r.userId === meId && (
                  <button
                    className="link small-link"
                    onClick={() => {
                      onRemove(m);
                      onClose();
                    }}
                  >
                    Remove
                  </button>
                )}
              </span>
              <span className="cc-reactor-emoji">{reactionEmoji(r.reaction)}</span>
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}

export function PollSheet({ onSend, onClose }) {
  const [poll, setPoll] = useState({ question: '', options: ['', ''], multi: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const setOption = (i, v) => setPoll((p) => ({ ...p, options: p.options.map((o, j) => (j === i ? v : o)) }));
  async function send() {
    const problem = pollProblem(poll);
    if (problem) return setError(problem);
    setBusy(true);
    try {
      await onSend('poll', cleanPoll(poll));
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }
  return (
    <Sheet title="New poll" onClose={onClose}>
      <label className="field">
        <span>Question</span>
        <input value={poll.question} onChange={(e) => setPoll({ ...poll, question: e.target.value })} maxLength={200} placeholder="Where should we play Saturday?" autoFocus />
      </label>
      {poll.options.map((o, i) => (
        <label key={i} className="field">
          <span>Choice {i + 1}</span>
          <input value={o} onChange={(e) => setOption(i, e.target.value)} maxLength={80} />
        </label>
      ))}
      {poll.options.length < MAX_POLL_OPTIONS && (
        <button className="link" onClick={() => setPoll({ ...poll, options: [...poll.options, ''] })}>
          + Add a choice
        </button>
      )}
      <SwitchRow label="People can pick more than one" checked={poll.multi} onChange={(v) => setPoll({ ...poll, multi: v })} />
      {error && <p className="crew-err">{error}</p>}
      <button className="btn btn-primary btn-xl" onClick={send} disabled={busy}>
        {busy ? 'Sending…' : 'Send poll'}
      </button>
    </Sheet>
  );
}

export function PlanSheet({ onSend, onClose }) {
  const today = new Date().toLocaleDateString('en-CA');
  const [plan, setPlan] = useState({ date: '', time: '', course: '', courseKey: null, place: '', spots: '', note: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (k, v) => setPlan((p) => ({ ...p, [k]: v }));
  const setCourse = (course, courseKey = null, place = '') => setPlan((p) => ({ ...p, course, courseKey, place }));
  async function send() {
    const problem = planProblem(plan, today);
    if (problem) return setError(problem);
    setBusy(true);
    try {
      await onSend('plan', cleanPlan(plan));
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }
  const preview = cleanPlan(plan);
  return (
    <Sheet title="Share a casual round" onClose={onClose}>
      <div className="field">
        {plan.course && <span>Course</span>}
        <PlanCourse plan={plan} onPick={setCourse} />
      </div>
      <div className="row2">
        <label className="field">
          <span>Day</span>
          <input type="date" min={today} value={plan.date} onChange={(e) => set('date', e.target.value)} />
        </label>
        <label className="field">
          <span>Tee time (optional)</span>
          <input type="time" value={plan.time} onChange={(e) => set('time', e.target.value)} />
        </label>
      </div>
      <label className="field">
        <span>Spots (optional)</span>
        <input inputMode="numeric" value={plan.spots} onChange={(e) => set('spots', e.target.value.replace(/\D/g, ''))} placeholder="e.g. 8 for two foursomes" />
      </label>
      <label className="field">
        <span>Note (optional)</span>
        <input value={plan.note} onChange={(e) => set('note', e.target.value)} maxLength={300} placeholder="$20 skins, carts booked" />
      </label>
      <p className="crew-preview-label">What the club sees</p>
      <div className="crew-preview">
        <PlanPanel d={{ ...preview, date: preview.date || '' }} t={planTally(preview, [], null)} meId={null} nameOf={() => ''} />
      </div>
      {error && <p className="crew-err">{error}</p>}
      <button className="btn btn-primary btn-xl" onClick={send} disabled={busy}>
        {busy ? 'Sending…' : 'Share the round'}
      </button>
    </Sheet>
  );
}

// The course: the same search as New round (course database, courses on this
// phone, misspellings), or a name typed in for a course that isn't there.
function PlanCourse({ plan, onPick }) {
  const [recent, setRecent] = useState([]);
  useEffect(() => {
    listCourses()
      .then(setRecent)
      .catch(() => {});
  }, []);
  if (plan.course)
    return (
      <div className="tagged home-course plan-course">
        <div>
          <strong>{plan.course}</strong>
          {plan.place && <span className="muted">{plan.place}</span>}
        </div>
        <button type="button" className="btn btn-ghost btn-small" onClick={() => onPick('')}>
          Change
        </button>
      </div>
    );
  return (
    <CourseSearch
      onPick={({ course }) => onPick(course.name, course.id, course.place ?? '')}
      recent={recent}
      onPickRecent={(c) => onPick(c.name, c.id, c.place ?? '')}
      onCustom={(name) => onPick(name)}
    />
  );
}

// Pick one of the leagues/tournaments I run. Sending it turns its online
// sign-up on, so I’m in works for everyone in the club.
// kind: 'tournament' | 'league' (from the + menu).
export function EventSheet({ kind = null, meId, onSend, onClose }) {
  const word = kind === 'tournament' ? 'tournament' : kind === 'league' ? 'league' : 'tournament or league';
  const isKind = (x) => !kind || (x.league.settings.kind === 'tournament') === (kind === 'tournament');
  const [list, setList] = useState(null);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    myOrganizedLeagues(meId).then(
      (l) => setList(l.filter((x) => !x.finished && isKind(x))),
      (e) => {
        setError(e.message);
        setList([]);
      },
    );
  }, [meId]); // eslint-disable-line react-hooks/exhaustive-deps
  async function send(x) {
    setBusy(x.league.id);
    setError('');
    try {
      await openSignupFor(x.league);
      await onSend('event', eventData(x.league, x.firstRound));
    } catch (e) {
      setError(e.message);
      setBusy(null);
    }
  }
  return (
    <Sheet title={`Share a ${word}`} onClose={onClose}>
      <p className="muted small">Everyone in the club sees it as a card. Tapping the card shows the details and an I’m in button that signs them up, so the field fills itself. Online sign-up turns on if it was off.</p>
      {list === null && <p className="muted">Loading…</p>}
      {list?.length === 0 && !error && (
        <p className="muted">
          You aren’t running a {word} yet. Make one from Golf → My golf → {kind === 'league' ? 'Leagues' : kind === 'tournament' ? 'Tournaments' : 'Tournaments or Leagues'}, then share it here.
        </p>
      )}
      <ul className="crew-add">
        {(list ?? []).map((x) => (
          <li key={x.league.id}>
            <button onClick={() => send(x)} disabled={!!busy}>
              <strong>{x.league.name}</strong>
              <em>
                {x.league.settings.kind === 'tournament' ? 'Tournament' : 'League'}
                {x.firstRound ? ` · ${shortDate(x.firstRound.date)}` : ''}
                {busy === x.league.id ? ' · sending…' : ''}
              </em>
            </button>
          </li>
        ))}
      </ul>
      {error && <p className="crew-err">{error}</p>}
    </Sheet>
  );
}
