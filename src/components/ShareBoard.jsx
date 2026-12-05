import { useState } from 'react';
import { setPublicBoard } from '../lib/publicBoard.js';
import { publicLink } from '../lib/liveBoard.js';
import { SwitchRow } from './controls.jsx';
import { Disclosure } from './ui.jsx';

// The public leaderboard link (/live/): the organizer turns it on or off;
// once it's on, anyone in the league can copy or share it, or open the big
// screen version for the clubhouse TV.
export default function ShareBoard({ data, isAdmin, reload }) {
  const code = data.league.settings?.publicCode ?? null;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  if (!code && !isAdmin) return null;
  const link = code ? publicLink(code) : '';

  async function turn(on) {
    setBusy(true);
    setError('');
    try {
      await setPublicBoard(data.league, on);
      await reload();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Couldn’t copy. Press and hold the link to copy it.');
    }
  }
  async function share() {
    try {
      await navigator.share({ title: `${data.league.name}: live leaderboard`, url: link });
    } catch {
      // closed the share sheet
    }
  }

  return (
    <Disclosure className="share-board" title="Live leaderboard link" value={code ? 'On' : 'Off'}>
      <p className="hint">
        A web page anyone can follow without the app: friends, family, the club’s website. Add the big screen version to a TV in the clubhouse.
      </p>
      {isAdmin && (
        <SwitchRow
          label="Share the leaderboard"
          checked={!!code}
          onChange={(on) => !busy && turn(on)}
          note={code ? 'It shows players’ names, handicap indexes and scores. Turn it off and the link stops working.' : null}
        />
      )}
      {code && (
        <>
          <p className="share-link">
            <a href={link} target="_blank" rel="noreferrer">
              {link.replace('https://', '')}
            </a>
          </p>
          <div className="share-actions">
            <button className="btn btn-ghost outline" onClick={copy}>
              {copied ? 'Copied' : 'Copy link'}
            </button>
            {typeof navigator !== 'undefined' && navigator.share && (
              <button className="btn btn-ghost outline" onClick={share}>
                Share
              </button>
            )}
            <a className="text-btn" href={publicLink(code, true)} target="_blank" rel="noreferrer">
              Open the big screen
            </a>
          </div>
        </>
      )}
      {error && <p className="search-error">{error}</p>}
    </Disclosure>
  );
}
