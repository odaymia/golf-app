// Picking a username: suggested from the name until they type their own, and
// checked against the ones taken while they type. The database has the last
// word (public_profiles.username is unique), so a check that couldn't be made
// (no signal) never blocks anyone.
import { useEffect, useRef, useState } from 'react';
import { cleanUsername, usernameProblem } from '../lib/socialFormat.js';
import { firstFree, usernameIdeas } from '../lib/onboarding.js';
import { takenUsernames } from '../lib/social.js';
import { Icon } from './ui.jsx';

const CHECK_LIMIT_MS = 6000;
const inTime = (promise) =>
  Promise.race([promise, new Promise((_, no) => setTimeout(() => no(new Error('slow')), CHECK_LIMIT_MS))]);

// status: '' | 'checking' | 'free' | 'taken' | 'short' | 'unknown'
export function useUsername({ meId, name, current = '' }) {
  const [typed, setTyped] = useState(current || null); // null = following the name
  const [offer, setOffer] = useState('');
  const [status, setStatus] = useState('');
  const turn = useRef(0);

  useEffect(() => {
    const mine = ++turn.current;
    const ideas = typed == null ? usernameIdeas(name) : [typed];
    if (typed == null) setOffer(ideas[0] ?? '');
    if (!ideas[0]) return setStatus('');
    if (usernameProblem(ideas[0])) return setStatus('short');
    setStatus('checking');
    const timer = setTimeout(async () => {
      let next = 'unknown';
      let pick = null;
      try {
        pick = firstFree(ideas, await inTime(takenUsernames(ideas, meId)));
        next = pick ? 'free' : 'taken';
      } catch {
        // no signal: saving will tell
      }
      if (mine !== turn.current) return;
      if (typed == null && pick) setOffer(pick);
      setStatus(next);
    }, 350);
    return () => clearTimeout(timer);
  }, [typed, name, meId]);

  const value = typed ?? offer;
  return {
    value,
    status,
    type: (text) => setTyped(cleanUsername(text).slice(0, 24)),
    markTaken: () => setStatus('taken'),
    // What's wrong with it, or null when it can be saved.
    problem: () => usernameProblem(value) ?? (status === 'taken' ? 'That username is taken. Try another.' : null),
  };
}

export default function UsernameField({ username, disabled = false }) {
  const { value, status } = username;
  return (
    <div className="field">
      <label htmlFor="username">Username</label>
      <div className={`username-input ${status === 'taken' ? 'bad' : ''}`}>
        <span>@</span>
        <input
          id="username"
          value={value}
          autoCapitalize="none"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          disabled={disabled}
          aria-describedby="username-note"
          onChange={(e) => username.type(e.target.value)}
        />
      </div>
      <p id="username-note" className={`username-note ${status}`} role="status">
        {status === 'free' && <Icon name="check" size={16} />}
        {{
          checking: 'Checking…',
          free: `@${value} is available`,
          taken: `@${value} is taken. Try another.`,
          short: 'At least 3 letters or numbers.',
        }[status] ?? 'How friends find and tag you. You can change it later.'}
      </p>
    </div>
  );
}
