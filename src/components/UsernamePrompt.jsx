// Members from before usernames were part of signing up: asked once, on the
// Golf home screen. Later is remembered (Feed and Clubs still ask when
// they're opened); tapping outside only closes it until the next open.
import { useEffect, useState } from 'react';
import { getPublicProfile, savePublicProfile } from '../lib/social.js';
import { setUsernameLater, usernameLater } from '../lib/onboarding.js';
import UsernameField, { useUsername } from './UsernameField.jsx';

export default function UsernamePrompt({ userId, name }) {
  const [mine, setMine] = useState(null); // my public profile, when it has no username
  useEffect(() => {
    if (usernameLater(userId)) return undefined;
    let here = true;
    getPublicProfile(userId).then(
      (p) => here && p && !p.username && setMine(p),
      () => {}, // no signal: next time
    );
    return () => {
      here = false;
    };
  }, [userId]);
  if (!mine) return null;
  return <Sheet mine={mine} name={mine.displayName || name} onClose={() => setMine(null)} />;
}

function Sheet({ mine, name, onClose }) {
  const username = useUsername({ meId: mine.id, name });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function save(e) {
    e.preventDefault();
    const wrong = username.problem();
    if (wrong) return setError(wrong);
    setBusy(true);
    setError('');
    try {
      await savePublicProfile(mine.id, { ...mine, displayName: name, username: username.value });
      onClose();
    } catch (err) {
      if (/is taken/.test(err.message)) username.markTaken();
      setError(err.message);
      setBusy(false);
    }
  }
  return (
    <div className="sheet-backdrop" onClick={() => !busy && onClose()} onKeyDown={(e) => e.key === 'Escape' && !busy && onClose()}>
      <div className="sheet" role="dialog" aria-label="Pick your username" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2>Pick your username</h2>
        </div>
        <p>Friends can find you, tag you and follow you with it.</p>
        <form onSubmit={save} noValidate>
          <UsernameField username={username} disabled={busy} />
          {error && <p className="search-error">{error}</p>}
          <button className="btn btn-primary btn-xl" disabled={busy || username.status === 'checking'}>
            {busy ? 'Saving…' : 'Save username'}
          </button>
          <button
            type="button"
            className="btn btn-ghost full"
            disabled={busy}
            onClick={() => {
              setUsernameLater(mine.id);
              onClose();
            }}
          >
            Later
          </button>
        </form>
      </div>
    </div>
  );
}
