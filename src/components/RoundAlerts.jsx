import { useCallback, useEffect, useRef, useState } from 'react';
import { ALERT_STARTS, alertGroups, alertsToShow, alertTo, MAX_ALERT, replyTarget } from '../lib/league/alerts.js';
import { dismissAlert, dismissedAlerts, listAlerts, sendAlert, takeBackAlert } from '../lib/roundAlerts.js';
import { reportChat } from '../lib/leagueChat.js';
import { timeAgo } from '../lib/socialFormat.js';
import { Icon } from './ui.jsx';

// Alerts for one league / tournament round (supabase/round_alerts.sql):
// players send a short message to some groups or everyone, and it pops up over
// whatever those players have open in the round, Enter scores included, until
// they tap Got it. Checked every 10 s while the screen is on.
export function useRoundAlerts(event, me) {
  const on = !!event && event.status !== 'final' && !!me?.userId && me.role !== 'viewer';
  const [alerts, setAlerts] = useState([]);
  const [dismissed, setDismissed] = useState(dismissedAlerts);
  const [sheet, setSheet] = useState(null); // { to } while writing one
  const eventId = event?.id;

  // Fails quietly (no signal, or round_alerts.sql not run yet).
  const load = useCallback(() => listAlerts(eventId).then(setAlerts, () => {}), [eventId]);
  useEffect(() => {
    if (!on) return undefined;
    const tick = () => document.visibilityState === 'visible' && navigator.onLine && load();
    tick();
    const t = setInterval(tick, 10000);
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('online', tick);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('online', tick);
    };
  }, [on, load]);

  return {
    on,
    alerts,
    load,
    sheet,
    write: (to = null, answering = null) => setSheet({ to, answering }),
    close: () => setSheet(null),
    dismiss: (id) => setDismissed(dismissAlert(id)),
    showing: on ? alertsToShow(alerts, me, dismissed) : [],
  };
}

// The pop-up(s), and the sheet for sending one. state: useRoundAlerts().
export default function RoundAlerts({ state, event, league, members, people, me }) {
  if (!state.on) return null;
  const groups = alertGroups(event, members, me.id);
  const nameOf = (userId) => people.find((p) => p.userId === userId)?.name ?? 'A player';
  if (state.sheet)
    return <AlertSheet state={state} event={event} me={me} groups={groups} nameOf={nameOf} />;
  const [a, ...more] = state.showing;
  if (!a) return null;
  const back = replyTarget(a, groups, people);
  const group = back && groups.includes(back) ? back.label : null;
  async function report() {
    if (!confirm('Report this alert to Scribble?')) return;
    try {
      await reportChat(league.id, { id: null, userId: a.userId, body: a.body });
      state.dismiss(a.id);
      alert('Thanks. We review reports within 24 hours.');
    } catch (e) {
      alert(e.message);
    }
  }
  return (
    <section className="ra-pop on-pine" role="alert" key={a.id}>
      <p className="ra-from">
        <strong>
          {nameOf(a.userId)}
          {group && ` · ${group}`}
        </strong>
        <span>{timeAgo(a.createdAt)}</span>
      </p>
      <p className="ra-body">{a.body}</p>
      <div className="ra-actions">
        <button className="btn citron-btn" onClick={() => state.dismiss(a.id)}>
          Got it
        </button>
        {back && (
          <button className="ra-link" onClick={() => state.write(back, a.id)}>
            Reply
          </button>
        )}
        <button className="ra-link quiet" onClick={report}>
          Report
        </button>
        {more.length > 0 && <span className="ra-more">{more.length} more</span>}
      </div>
    </section>
  );
}

function AlertSheet({ state, event, me, groups, nameOf }) {
  const { to, answering } = state.sheet;
  // Picking your own group makes no sense; a reply to one person adds them.
  const targets = [...(to && !groups.some((g) => g.key === to.key) ? [to] : []), ...groups.filter((g) => !g.mine || g.key === to?.key)];
  const [picked, setPicked] = useState(to ? [to.key] : []); // [] = everyone
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState('');
  const chosen = targets.filter((t) => picked.includes(t.key));
  const admin = me.role === 'commissioner';
  const box = useRef(null);
  // A starter like "It’s a " still needs its ending.
  const ready = !!text.trim() && !ALERT_STARTS.some(([, s]) => s.endsWith(' ') && s.trim() === text.trim());

  async function send(e) {
    e.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    setError('');
    const who = chosen.length ? alertTo(chosen) : { members: null, label: 'Everyone' };
    try {
      await sendAlert(event.id, { body: text, ...who });
      if (answering) state.dismiss(answering);
      setSent(who.label === 'Everyone' ? 'everyone' : who.label);
      setText('');
      state.load();
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  }
  async function takeBack(a) {
    if (!confirm('Take this alert back? It disappears from everyone’s screen.')) return;
    try {
      await takeBackAlert(a.id);
      state.load();
    } catch (err) {
      setError(err.message);
    }
  }
  const toggle = (key) => setPicked((p) => (p.includes(key) ? p.filter((k) => k !== key) : [...p, key]));

  return (
    <div className="sheet-backdrop" onClick={state.close} onKeyDown={(e) => e.key === 'Escape' && state.close()}>
      <div className="sheet ra-sheet" role="dialog" aria-label="Send an alert" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2>Send an alert</h2>
          <button className="icon-btn" onClick={state.close} aria-label="Close">
            <Icon name="close" />
          </button>
        </div>
        <p>It pops up on their screen while they have this round open.</p>
        <form onSubmit={send}>
          <p className="label">Who gets it?</p>
          <div className="ra-to">
            <button type="button" aria-pressed={!picked.length} className={`option ${picked.length ? '' : 'on'}`} onClick={() => setPicked([])}>
              Everyone
            </button>
            {targets.map((t) => (
              <button key={t.key} type="button" aria-pressed={picked.includes(t.key)} className={`option ${picked.includes(t.key) ? 'on' : ''}`} onClick={() => toggle(t.key)}>
                {t.label}
                {t.names && <span className="option-help">{t.names}</span>}
              </button>
            ))}
          </div>
          <p className="label">Message</p>
          <div className="chips">
            {ALERT_STARTS.map(([label, start]) => (
              <button
                key={label}
                type="button"
                className="chip"
                onClick={() => {
                  setText(start);
                  setSent('');
                  box.current?.focus();
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <textarea
            ref={box}
            rows={3}
            maxLength={MAX_ALERT}
            value={text}
            aria-label="Message"
            placeholder="e.g. Did anyone find a 7 iron on hole 4?"
            onChange={(e) => {
              setText(e.target.value);
              setSent('');
            }}
          />
          {error && <p className="search-error">{error}</p>}
          {sent && (
            <p className="ra-sent" role="status">
              Sent to {sent}.
            </p>
          )}
          <button className="btn btn-primary btn-xl" disabled={busy || !ready}>
            {busy ? 'Sending…' : chosen.length ? `Send to ${alertTo(chosen).label}` : 'Send to everyone'}
          </button>
        </form>
        {state.alerts.length > 0 && (
          <div className="ra-past">
            <p className="label">Recent alerts</p>
            <ul>
              {state.alerts.map((a) => (
                <li key={a.id}>
                  <span>
                    <em>
                      {a.userId === me.userId ? 'You' : nameOf(a.userId)} to {a.label} · {timeAgo(a.createdAt)}
                    </em>
                    {a.body}
                  </span>
                  {(admin || a.userId === me.userId) && (
                    <button type="button" className="text-btn" onClick={() => takeBack(a)}>
                      Take back
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
