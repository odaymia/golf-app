import { useEffect, useRef, useState } from 'react';
import { requestRecap, rateCourse, myCourseRating, resolveCourseKey, courseCandidates } from '../lib/courseRatings.js';
import { RATING_CATEGORIES, rateableKey } from '../lib/roundRecap.js';
import { aiRecapAllowed, setAiRecapAllowed, AI_RECAP_DISCLOSURE } from '../lib/aiConsent.js';

// The AI round recap card. Asks once per phone before anything goes to the
// AI (lib/aiConsent.js); once allowed it writes itself when shown (if there's no saved
// recap), then keeps the text via onRecap so it isn't written twice. One
// recap per round: no rewrites (each one costs), only Try again after an error.
// opts go to requestRecap (league rounds: eventId + groupKey, shared).
export function RoundRecap({ facts, recap, onRecap, opts }) {
  return (
    <section className="card recap-card">
      <h3>🎙️ Round recap</h3>
      <RecapBody facts={facts} recap={recap} onRecap={onRecap} opts={opts} auto />
    </section>
  );
}

// Each player's own recap, only written when they tap for it.
// saved: { [name]: text }; optsFor(name) -> requestRecap opts.
export function PlayerRecaps({ facts, saved = {}, onSaved, optsFor = () => ({}) }) {
  const [open, setOpen] = useState(null);
  const players = facts.players.filter((p) => p.holesPlayed > 0);
  if (players.length < 2) return null;
  return (
    <section className="card recap-card player-recaps">
      <h3>Your own recap</h3>
      <p className="hint">Tap your name for a recap of just your round.</p>
      <ul className="player-recap-list">
        {players.map((p) => (
          <li key={p.name}>
            <button className={`player-recap-btn ${open === p.name ? 'on' : ''}`} onClick={() => setOpen(open === p.name ? null : p.name)}>
              <strong>{p.name}</strong>
              <span>{saved[p.name] ? 'Read' : 'Recap my round'} ›</span>
            </button>
            {open === p.name && (
              <RecapBody
                key={p.name}
                facts={facts}
                recap={saved[p.name]}
                onRecap={(t) => onSaved(p.name, t)}
                opts={{ focus: p.name, ...optsFor(p.name) }}
                auto
              />
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function RecapBody({ facts, recap, onRecap, opts, auto }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const asked = useRef(false);
  const [allowed, setAllowed] = useState(aiRecapAllowed);
  const [declined, setDeclined] = useState(false);

  const write = async () => {
    setBusy(true);
    setError('');
    try {
      onRecap(await requestRecap(facts, opts));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!auto || recap || !allowed || asked.current) return;
    asked.current = true;
    write();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowed]);

  const allow = () => {
    setAiRecapAllowed(true);
    setAllowed(true);
    if (!auto) write();
  };

  if (!recap && !busy && !allowed)
    return declined ? (
      <div className="recap-body">
        <div className="recap-actions">
          <button className="btn btn-ghost outline" onClick={() => setDeclined(false)}>
            Write a recap with AI
          </button>
        </div>
      </div>
    ) : (
      <div className="recap-body recap-consent">
        <p>Want a funny AI recap of this round?</p>
        <p className="hint">
          {AI_RECAP_DISCLOSURE}{' '}
          <a href="https://scribblegolfclub.com/privacy/" target="_blank" rel="noreferrer">
            Privacy policy
          </a>
        </p>
        <div className="recap-actions">
          <button className="btn btn-primary" onClick={allow}>
            Write my recap
          </button>
          <button className="btn btn-ghost" onClick={() => setDeclined(true)}>
            Not now
          </button>
        </div>
      </div>
    );

  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ text: recap });
      else {
        await navigator.clipboard.writeText(recap);
        setCopied(true);
      }
    } catch {
      // cancelled
    }
  };

  return (
    <div className="recap-body">
      {busy && <p className="recap-busy">Writing it up…</p>}
      {!busy && recap && <p className="recap-text">{recap}</p>}
      {!busy && error && <p className="search-error">{error}</p>}
      <div className="recap-actions">
        {recap && !busy && (
          <button className="btn btn-ghost outline" onClick={share}>
            {copied ? 'Copied!' : 'Share'}
          </button>
        )}
        {!busy && !recap && error && (
          <button className="btn btn-ghost" onClick={write}>
            Try again
          </button>
        )}
      </div>
    </div>
  );
}

export function Stars({ value, onChange, label, size = 'big' }) {
  return (
    <span className={`stars stars-${size}`} role={onChange ? 'radiogroup' : 'img'} aria-label={onChange ? label : `${value} out of 5`}>
      {[1, 2, 3, 4, 5].map((n) => {
        const fill = Math.max(0, Math.min(1, (value ?? 0) - (n - 1)));
        const star = (
          <span className="star" style={{ '--fill': `${Math.round(fill * 100)}%` }} aria-hidden="true">
            ★
          </span>
        );
        return onChange ? (
          <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} star${n === 1 ? '' : 's'}`} onClick={() => onChange(n)}>
            {star}
          </button>
        ) : (
          <span key={n}>{star}</span>
        );
      })}
    </span>
  );
}

// "Rate the course": 1-5 stars on conditions, layout, price, difficulty.
// course: { key, name }. Shows nothing for hand-typed courses (no shared id).
// Rounds saved without a key find it by exact name (built-in, then search).
export function RateCourse({ course, rated, onRated }) {
  // Rounds saved without a course id look it up by name.
  const [key, setKey] = useState(() => rateableKey(course?.key));
  const [stars, setStars] = useState({});
  const [status, setStatus] = useState(rated ? 'done' : 'idle'); // idle | saving | done | error
  const [error, setError] = useState('');

  const [picked, setPicked] = useState(null); // { key, name } chosen from close matches
  const [options, setOptions] = useState(null); // close matches when no exact one

  useEffect(() => {
    if (key || !course?.name) return;
    let live = true;
    resolveCourseKey(course).then(async (k) => {
      if (!live) return;
      if (k) return setKey(k);
      const list = await courseCandidates(course.name);
      if (live) setOptions(list);
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [course?.key, course?.name]);

  useEffect(() => {
    if (!key) return;
    myCourseRating(key).then((r) => r && setStars(r));
  }, [key]);

  if (!key) {
    // No course id on this round: ask which course it was.
    if (!options?.length) return null;
    return (
      <section className="card rate-card">
        <h3>Rate the course</h3>
        <p className="hint">Which course did you play?</p>
        <ul className="search-results">
          {options.map((c) => (
            <li key={c.key}>
              <button
                onClick={() => {
                  setPicked(c);
                  setKey(c.key);
                }}
              >
                <strong>{c.name}</strong>
                {c.place && <span className="muted">{c.place}</span>}
              </button>
            </li>
          ))}
        </ul>
      </section>
    );
  }
  const courseName = picked?.name ?? course.name;
  const complete = RATING_CATEGORIES.every((c) => stars[c.key]);
  const save = async () => {
    setStatus('saving');
    try {
      await rateCourse({ key, name: courseName }, Object.fromEntries(RATING_CATEGORIES.map((c) => [c.key, stars[c.key]])));
      setStatus('done');
      onRated?.();
    } catch (e) {
      setError(e.message);
      setStatus('error');
    }
  };

  if (status === 'done') {
    return (
      <section className="card rate-card">
        <p className="share-status">Thanks for rating {courseName} ✓</p>
        <button className="btn btn-ghost full" onClick={() => setStatus('idle')}>
          Change my rating
        </button>
      </section>
    );
  }
  return (
    <section className="card rate-card">
      <h3>Rate {courseName}</h3>
      <p className="hint">Helps other golfers pick where to play. Shows on the course’s page.</p>
      <ul className="rate-rows">
        {RATING_CATEGORIES.map((c) => (
          <li key={c.key}>
            <span className="rate-label">
              <strong>{c.label}</strong>
              <em>{c.hint}</em>
            </span>
            <Stars value={stars[c.key]} label={c.label} onChange={(n) => setStars((s) => ({ ...s, [c.key]: n }))} />
          </li>
        ))}
      </ul>
      {status === 'error' && <p className="search-error">{error}</p>}
      <button className="btn btn-primary btn-xl" disabled={!complete || status === 'saving'} onClick={save}>
        {status === 'saving' ? 'Saving…' : complete ? 'Submit rating' : `Tap stars for all ${RATING_CATEGORIES.length}`}
      </button>
    </section>
  );
}
