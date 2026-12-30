// Pieces shared by the Golf home, the My golf screens and the Clubs tab:
// the top bar (logo or Back, plus Join with code), the join sheet, the big
// title with its drawing, list rows and the fixed button above the menu.
import { useState } from 'react';
import { joinLeague } from '../../lib/leagueApi.js';
import { Icon, Logo } from '../ui.jsx';
import { LineIcon, Pic } from './art.jsx';

// Join a league or tournament with its code: your reserved spot if you're
// playing, otherwise you follow along (supabase/join_code.sql).
export function JoinSheet({ profile, onJoined, onClose }) {
  const [code, setCode] = useState('');
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState('');
  async function join(e) {
    e.preventDefault();
    if (code.trim().length < 6) return setError('Codes are 6 letters and numbers.');
    setJoining(true);
    setError('');
    try {
      const id = await joinLeague(code.trim(), profile);
      onClose();
      onJoined(id);
    } catch (err) {
      setError(err.message);
      setJoining(false);
    }
  }
  return (
    <div className="sheet-backdrop" onClick={onClose} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <div className="sheet join-sheet" role="dialog" aria-label="Join with code" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2>Join with code</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <Icon name="close" />
          </button>
        </div>
        <p>Type the 6-character code for the league or tournament. The organizer can find it on its Players tab.</p>
        <form className="join-row" onSubmit={join}>
          <input
            autoFocus
            value={code}
            placeholder="ABC123"
            autoCapitalize="characters"
            autoComplete="off"
            aria-label="Invite code"
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
          />
          <button className="btn btn-primary" disabled={joining}>
            {joining ? 'Joining…' : 'Join'}
          </button>
        </form>
        {error && <p className="search-error">{error}</p>}
      </div>
    </div>
  );
}

// The row at the top: the logo (Golf home, Clubs) or Back to Golf, and Join with code.
export function GolfTop({ back = null, profile, onJoined }) {
  const [joining, setJoining] = useState(false);
  return (
    <header className="g-top">
      {back ? (
        <button className="hd-back" onClick={back.onClick} aria-label={`Back to ${back.label}`}>
          <Pic name="Back" size={22} />
          <span>{back.label}</span>
        </button>
      ) : (
        <Logo />
      )}
      <button className="g-join" onClick={() => setJoining(true)}>
        <LineIcon name="ticket" size={23} />
        <span>Join with code</span>
      </button>
      {joining && <JoinSheet profile={profile} onJoined={onJoined} onClose={() => setJoining(false)} />}
    </header>
  );
}

// "Tournaments" with its drawing on the right.
export function GolfTitle({ children, art }) {
  return (
    <div className="g-title">
      <h1>{children}</h1>
      {art}
    </div>
  );
}

// The main action of a list screen, fixed just above the bottom menu.
export function FixedAction({ children, onClick }) {
  return (
    <div className="g-fixed">
      <button className="g-fixed-btn" onClick={onClick}>
        <span>{children}</span>
        <Pic name="Plus-Lime" size={24} />
      </button>
    </div>
  );
}

// A small quiet line under the tabs when a list is empty or loading.
export const Empty = ({ children, art }) => (
  <>
    {art && <img className="g-empty-art" src={art} alt="" />}
    <p className="g-empty">{children}</p>
  </>
);
