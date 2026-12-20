import { useEffect, useState } from 'react';
import { MAX_POLL_OPTIONS, cleanPlan, cleanPoll, eventData, planProblem, planTally, pollProblem } from '../../lib/crewChat.js';
import { myOrganizedLeagues, openSignupFor } from '../../lib/crews.js';
import { shortDate } from '../../lib/display.js';
import { listCourses } from '../../lib/storage.js';
import { SwitchRow } from '../controls.jsx';
import CourseSearch from '../CourseSearch.jsx';
import { PlanPanel } from './CrewCards.jsx';

// Bottom sheets from the + in a club chat. Each calls onSend(kind, data).

function Sheet({ title, onClose, children }) {
  return (
    <div className="sheet-backdrop" onClick={onClose} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <div className="sheet crew-sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="crew-sheet-head">
          <h2>{title}</h2>
          <button className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

// The + menu.
export function AddSheet({ onPick, onClose }) {
  const items = [
    ['photo', 'Photo', 'From your phone'],
    ['plan', 'Round plan', 'A day, a course: who’s in?'],
    ['poll', 'Poll', 'Ask the group'],
    ['event', 'Tournament or league', 'Everyone can tap I’m in to sign up'],
  ];
  return (
    <Sheet title="Send to the club" onClose={onClose}>
      <ul className="crew-add">
        {items.map(([key, label, sub]) => (
          <li key={key}>
            <button onClick={() => onPick(key)}>
              <strong>{label}</strong>
              <em>{sub}</em>
            </button>
          </li>
        ))}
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
    <Sheet title="Plan a round" onClose={onClose}>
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
        {busy ? 'Sending…' : 'Send round plan'}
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
export function EventSheet({ meId, onSend, onClose }) {
  const [list, setList] = useState(null);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    myOrganizedLeagues(meId).then(
      (l) => setList(l.filter((x) => !x.finished)),
      (e) => {
        setError(e.message);
        setList([]);
      },
    );
  }, [meId]);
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
    <Sheet title="Send a tournament or league" onClose={onClose}>
      <p className="muted small">Everyone in the club sees the details and an I’m in button. Tapping it signs them up, so the field fills itself. Online sign-up turns on if it was off.</p>
      {list === null && <p className="muted">Loading…</p>}
      {list?.length === 0 && !error && <p className="muted">You aren’t running a tournament or league yet. Make one from Golf → My golf → Tournaments or Leagues, then send it here.</p>}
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
