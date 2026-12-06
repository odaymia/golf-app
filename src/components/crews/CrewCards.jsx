import { useEffect, useState } from 'react';
import { voteMessage } from '../../lib/crews.js';
import { namesText, planTally, planWhen, pollChoose, pollTally } from '../../lib/crewChat.js';
import { signupInfo, signUp } from '../../lib/leagueApi.js';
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

export function PlanCard({ m, meId, nameOf, onChanged }) {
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
  return (
    <div className="crew-card crew-plan">
      <p className="crew-card-kind">Round</p>
      <h3>{planWhen(d)}</h3>
      <p className="crew-plan-course">{d.course}</p>
      {d.note && <p className="crew-plan-note">{d.note}</p>}
      <p className="crew-plan-count">
        <strong>{t.in.length} in</strong>
        {d.spots ? ` · ${t.spotsLeft === 0 ? 'full' : `${t.spotsLeft} of ${d.spots} spots left`}` : ''}
      </p>
      {t.in.length > 0 && <p className="crew-who">{namesText(t.in, nameOf, meId)}</p>}
      {t.waitlist.length > 0 && <p className="crew-who">Wait list: {namesText(t.waitlist, nameOf, meId)}</p>}
      {t.out.length > 0 && <p className="crew-who quiet">Can’t make it: {namesText(t.out, nameOf, meId)}</p>}
      {past ? (
        <p className="crew-card-foot">This day has passed.</p>
      ) : (
        <div className="crew-answer">
          <button className={`btn ${t.mine === 'in' || t.mine === 'wait' ? 'btn-primary' : 'btn-ghost outline'}`} onClick={() => answer('in')} disabled={busy} aria-pressed={t.mine === 'in' || t.mine === 'wait'}>
            {t.mine === 'in' ? '✓ I’m in' : t.mine === 'wait' ? '✓ On the wait list' : t.spotsLeft === 0 ? 'Join the wait list' : 'I’m in'}
          </button>
          <button className={`btn ${t.mine === 'out' ? 'btn-primary' : 'btn-ghost outline'}`} onClick={() => answer('out')} disabled={busy} aria-pressed={t.mine === 'out'}>
            Can’t make it
          </button>
        </div>
      )}
      {error && <p className="crew-err">{error}</p>}
    </div>
  );
}

// A tournament or league sent to the club: Play takes a spot (online sign-up).
export function EventCard({ m, profile, onOpenLeague, fetchInfo = signupInfo }) {
  const d = m.data;
  const [info, setInfo] = useState(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    fetchInfo(d.code).then(setInfo, () => setInfo(null));
  }, [d.code, fetchInfo]);

  async function play() {
    setBusy(true);
    setError('');
    try {
      onOpenLeague(await signUp(d.code, profile));
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }

  const state = info ? signupState(info.settings?.signup, info.players) : null;
  const inIt = info?.me === 'player' || info?.me === 'organizer';
  const first = info?.firstRound;
  return (
    <div className="crew-card crew-event">
      <p className="crew-card-kind">{d.kind === 'tournament' ? 'Tournament' : 'League'}</p>
      <h3>{info?.name ?? d.name}</h3>
      {(first || d.date) && (
        <p className="crew-plan-course">
          {shortDate(first?.date ?? d.date)}
          {(first?.course ?? d.course) ? ` · ${first?.course ?? d.course}` : ''}
        </p>
      )}
      {info && <p className="crew-plan-count">{signupCount(info.players, state.spotsLeft)}</p>}
      {info === null && <p className="crew-card-foot">This one has been deleted.</p>}
      {info &&
        (inIt ? (
          <button className="btn btn-ghost outline crew-play" onClick={() => onOpenLeague(info.leagueId)}>
            {info.me === 'organizer' ? 'Open it' : '✓ You’re in · Open'}
          </button>
        ) : state.open ? (
          <button className="btn btn-primary crew-play" onClick={play} disabled={busy}>
            {busy ? 'Signing you up…' : 'Play'}
          </button>
        ) : (
          <p className="crew-card-foot">{SIGNUP_CLOSED[state.reason]}</p>
        ))}
      {error && <p className="crew-err">{error}</p>}
    </div>
  );
}
