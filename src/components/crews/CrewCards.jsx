import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { voteMessage } from '../../lib/crews.js';
import { namesText, planTally, planWhen, pollChoose, pollTally } from '../../lib/crewChat.js';
import { eventInfo, signUp, withdrawSignup } from '../../lib/leagueApi.js';
import { eventDetails } from '../../lib/eventDetails.js';
import { SIGNUP_CLOSED, signupCount, signupState } from '../../lib/signup.js';
import { shortDate } from '../../lib/display.js';

// The special messages in a club chat: a poll, a round plan, a tournament
// or league to sign up for. onChanged reloads the chat after a vote.

export function PollCard({ m, meId, nameOf, onChanged }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const tally = pollTally(m.data, m.votes, meId);
  async function pick(i) {
    setBusy(true);
    setError('');
    try {
      await voteMessage(m.id, pollChoose(m.data, tally, i));
      await onChanged();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="crew-card crew-poll">
      <p className="crew-card-kind">{m.data.multi ? 'Poll · pick any' : 'Poll'}</p>
      <h3>{m.data.question}</h3>
      <ul>
        {tally.options.map((o, i) => (
          <li key={i}>
            <button className={o.mine ? 'mine' : ''} onClick={() => pick(i)} disabled={busy} aria-pressed={o.mine}>
              <span className="crew-bar" style={{ width: `${o.pct}%` }} aria-hidden="true" />
              <span className="crew-opt">
                <i className={`crew-check ${o.mine ? 'on' : ''}`} aria-hidden="true" />
                {o.text}
              </span>
              <strong>{o.count}</strong>
            </button>
            {o.voters.length > 0 && <em className="crew-who">{namesText(o.voters, nameOf, meId)}</em>}
          </li>
        ))}
      </ul>
      <p className="crew-card-foot">
        {tally.voted === 0 ? 'No votes yet. Tap to vote.' : `${tally.voted} voted${tally.mine ? ' · tap again to change' : ''}`}
      </p>
      {error && <p className="crew-err">{error}</p>}
    </div>
  );
}

// A round plan, on a pine panel like a tournament's: the course (tap it for
// its page when it came from course search), day and tee time, spots, who's
// in, then I'm in (citron) / Can't make it.
export function PlanCard({ m, meId, nameOf, onChanged, onOpenCourse }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const d = m.data;
  const t = planTally(d, m.votes, meId);
  const today = new Date().toLocaleDateString('en-CA');
  const past = d.date < today;
  async function answer(choice) {
    setBusy(true);
    setError('');
    try {
      const mineNow = t.mine === 'wait' ? 'in' : t.mine;
      await voteMessage(m.id, mineNow === choice ? [] : [choice]);
      await onChanged();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return <PlanPanel d={d} t={t} meId={meId} nameOf={nameOf} past={past} busy={busy} error={error} onAnswer={answer} onOpenCourse={onOpenCourse} />;
}

// The panel itself; also the preview while writing a plan (no onAnswer).
export function PlanPanel({ d, t, meId, nameOf, past = false, busy = false, error = '', onAnswer, onOpenCourse }) {
  const yes = t.mine === 'in' || t.mine === 'wait';
  const course = d.courseKey && onOpenCourse ? (
    <button className="crew-plan-link" onClick={() => onOpenCourse({ key: d.courseKey, name: d.course, place: d.place })}>
      {d.course || 'Course'}
    </button>
  ) : (
    d.course || 'Pick a course'
  );
  return (
    <div className="crew-card crew-event crew-plan">
      <p className="crew-card-kind">Round</p>
      <h3>{course}</h3>
      <p className="crew-event-when">{planWhen(d) || 'Pick a day'}</p>
      {d.place && <p className="crew-plan-place">{d.place}</p>}
      {d.note && <p className="crew-plan-note">{d.note}</p>}
      <p className="crew-event-count">
        <strong>{t.in.length} in</strong>
        {d.spots ? ` · ${t.spotsLeft === 0 ? 'full' : `${t.spotsLeft} of ${d.spots} spots left`}` : ''}
      </p>
      {t.in.length > 0 && <p className="crew-who">{namesText(t.in, nameOf, meId)}</p>}
      {t.waitlist.length > 0 && <p className="crew-who">Wait list: {namesText(t.waitlist, nameOf, meId)}</p>}
      {t.out.length > 0 && <p className="crew-who">Can’t make it: {namesText(t.out, nameOf, meId)}</p>}
      {past ? (
        <p className="crew-card-foot">This day has passed.</p>
      ) : (
        <div className="crew-event-answer">
          <button className={`crew-event-in ${yes ? 'on' : ''}`} onClick={() => onAnswer?.('in')} disabled={busy || !onAnswer} aria-pressed={yes}>
            {t.mine === 'in' ? '✓ I’m in' : t.mine === 'wait' ? '✓ Wait list' : t.spotsLeft === 0 ? 'Join wait list' : 'I’m in'}
          </button>
          <button className={`crew-event-out ${t.mine === 'out' ? 'on' : ''}`} onClick={() => onAnswer?.('out')} disabled={busy || !onAnswer} aria-pressed={t.mine === 'out'}>
            {t.mine === 'out' ? '✓ Can’t make it' : 'Can’t make it'}
          </button>
        </div>
      )}
      {error && <p className="crew-err">{error}</p>}
    </div>
  );
}

// A tournament or league sent to the club, on a pine panel like Home's:
// Details (format, rounds, courses, tee times, entry fee, payouts), then
// I'm in (takes a spot: online sign-up) or I'm out. Answers are saved on the
// message like a round plan's, so everyone sees who's in and out.
// initial: info to show before the first load (tests).
export function EventCard({ m, meId, nameOf, onChanged, profile, onOpenLeague, fetchInfo = eventInfo, initial }) {
  const d = m.data;
  const [info, setInfo] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [details, setDetails] = useState(false);
  const [loads, setLoads] = useState(0);
  useEffect(() => {
    fetchInfo(d.code).then(setInfo, () => setInfo(null));
  }, [d.code, fetchInfo, loads]);

  const state = info ? signupState(info.settings?.signup, info.players) : null;
  const playing = info?.me === 'player';
  const organizer = info?.me === 'organizer';
  const t = planTally({}, m.votes ?? [], meId);
  const answer = playing ? 'in' : t.mine === 'out' ? 'out' : null;
  const first = info?.rounds?.[0] ? { date: info.rounds[0].date, course: info.rounds[0].course?.name } : info?.firstRound;

  // Saving the answer on the message is only for showing who's in; the spot
  // itself is what counts, so a failed vote doesn't undo it.
  const vote = (choice) => voteMessage(m.id, choice ? [choice] : []).catch(() => {});

  async function run(job) {
    setBusy(true);
    setError('');
    try {
      await job();
      setLoads((n) => n + 1);
      await onChanged?.();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  // Team events sign up the whole team: open the sign-up screen to pick teammates.
  const teamEvent = info?.settings?.unit === 'teams';
  const sayIn = () =>
    !playing && teamEvent
      ? window.dispatchEvent(new CustomEvent('scribble:open-signup', { detail: d.code }))
      : run(async () => {
      if (!playing) await signUp(d.code, profile);
      await vote('in');
    });
  const sayOut = () =>
    run(async () => {
      if (playing) {
        if (!confirm(`Give your spot in ${info.name} back?`)) return;
        await withdrawSignup(info.leagueId);
      }
      await vote(t.mine === 'out' ? null : 'out');
    });

  return (
    <div className="crew-card crew-event">
      <p className="crew-card-kind">{d.kind === 'tournament' ? 'Tournament' : 'League'}</p>
      <h3>{info?.name ?? d.name}</h3>
      {(first?.date || d.date) && (
        <p className="crew-event-when">
          {shortDate(first?.date ?? d.date)}
          {(first?.course ?? d.course) ? ` · ${first?.course ?? d.course}` : ''}
        </p>
      )}
      {info && <p className="crew-event-count">{signupCount(info.players, state.spotsLeft)}</p>}
      {t.in.length > 0 && <p className="crew-who">In: {namesText(t.in, nameOf, meId)}</p>}
      {t.out.length > 0 && <p className="crew-who">Out: {namesText(t.out, nameOf, meId)}</p>}
      {info === null && <p className="crew-card-foot">This one has been deleted.</p>}
      {info && (
        <>
          <button className="crew-event-details" onClick={() => setDetails(true)}>
            Details
          </button>
          {organizer ? (
            <button className="crew-event-in on" onClick={() => onOpenLeague(info.leagueId)}>
              Open it
            </button>
          ) : (
            <div className="crew-event-answer">
              <button
                className={`crew-event-in ${answer === 'in' ? 'on' : ''}`}
                onClick={() => (playing ? onOpenLeague(info.leagueId) : sayIn())}
                disabled={busy || (!playing && !state.open)}
                aria-pressed={answer === 'in'}
              >
                {busy && !playing ? 'Signing you up…' : playing ? '✓ I’m in · Open' : 'I’m in'}
              </button>
              <button className={`crew-event-out ${answer === 'out' ? 'on' : ''}`} onClick={sayOut} disabled={busy} aria-pressed={answer === 'out'}>
                {answer === 'out' ? '✓ I’m out' : 'I’m out'}
              </button>
            </div>
          )}
          {!playing && !organizer && !state.open && <p className="crew-card-foot">{SIGNUP_CLOSED[state.reason]}</p>}
        </>
      )}
      {error && <p className="crew-err">{error}</p>}
      {details && info && <EventDetailsSheet info={info} onClose={() => setDetails(false)} />}
    </div>
  );
}

// Everything about it, in one sheet (lib/eventDetails.js).
function EventDetailsSheet({ info, onClose }) {
  const d = eventDetails(info);
  // Drawn on the page, not inside the green card, so it keeps the sheet's own look.
  return createPortal(
    <div className="sheet-backdrop" onClick={onClose} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <div className="sheet crew-sheet event-details" role="dialog" aria-modal="true" aria-label={`${d.title} details`} onClick={(e) => e.stopPropagation()}>
        <div className="crew-sheet-head">
          <div>
            <p className="crew-card-kind">{d.kind}</p>
            <h2>{d.title}</h2>
          </div>
          <button className="btn btn-ghost" onClick={onClose}>
            Close
          </button>
        </div>
        {d.sections.map((sec) => (
          <section key={sec.title} className="ed-section">
            <h3>{sec.title}</h3>
            <dl>
              {sec.rows.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </div>,
    document.body,
  );
}
