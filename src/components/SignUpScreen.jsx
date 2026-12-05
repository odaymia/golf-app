import { useEffect, useState } from 'react';
import { signupInfo, signUp } from '../lib/leagueApi.js';
import { describeLeague, leagueSettings } from '../lib/league/format.js';
import { SIGNUP_CLOSED, signupCount, signupState } from '../lib/signup.js';
import { shortDate } from '../lib/display.js';
import { ActionButton, AppHeader, PageTitle, StateNote } from './ui.jsx';

// Opened from a sign-up link (/app/?signup=CODE): what it is, how many
// spots are left, and Sign me up. onOpen(leagueId) opens it; onClose goes home.
export default function SignUpScreen({ code, profile, onOpen, onClose }) {
  const [info, setInfo] = useState(undefined); // undefined = loading, null = no such code
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    signupInfo(code)
      .then(setInfo)
      .catch((e) => setError(e.message));
  }, [code]);

  async function go() {
    setBusy(true);
    setError('');
    try {
      onOpen(await signUp(code, profile));
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }

  const back = { label: 'Home', onClick: onClose };
  if (info === undefined)
    return (
      <div className="screen signup-screen">
        <AppHeader back={back} />
        {error ? <StateNote kind="error" title="Couldn’t open the sign-up">{error}</StateNote> : <StateNote title="Loading…" />}
      </div>
    );
  if (!info)
    return (
      <div className="screen signup-screen">
        <AppHeader back={back} />
        <StateNote title="That sign-up link doesn’t work">Check the link with the organizer, or ask them to add you.</StateNote>
      </div>
    );

  const settings = leagueSettings(info.settings);
  const tournament = settings.kind === 'tournament';
  const state = signupState(info.settings.signup, info.players);
  const first = info.firstRound;
  const rounds = tournament ? Math.max(settings.rounds ?? 1, info.roundsAdded) : info.roundsAdded;
  return (
    <div className="screen signup-screen">
      <AppHeader back={back} />
      <p className="eyebrow">{tournament ? 'Tournament sign-up' : 'League sign-up'}</p>
      <PageTitle stop={false} sub={describeLeague(settings)}>
        {info.name}
      </PageTitle>
      <ul className="signup-facts">
        {first && (
          <li>
            <span>{rounds > 1 ? 'First round' : 'When'}</span>
            <strong>
              {shortDate(first.date)}
              {first.course ? ` · ${first.course}` : ''}
            </strong>
          </li>
        )}
        {rounds > 1 && (
          <li>
            <span>Rounds</span>
            <strong>{rounds}</strong>
          </li>
        )}
        <li>
          <span>Field</span>
          <strong>{signupCount(info.players, state.spotsLeft)}</strong>
        </li>
      </ul>

      {info.me === 'player' ? (
        <>
          <StateNote title="You’re in">You’re already in the field.</StateNote>
          <ActionButton arrow onClick={() => onOpen(info.leagueId)}>
            Open {tournament ? 'the tournament' : 'the league'}
          </ActionButton>
        </>
      ) : state.open ? (
        <>
          <p className="hint">Your name and handicap index ({profile.index == null ? 'none yet' : profile.index}) go on the leaderboard. You can give your spot back until you have scores.</p>
          <ActionButton arrow onClick={go} disabled={busy}>
            {busy ? 'Signing you up…' : 'Sign me up'}
          </ActionButton>
        </>
      ) : (
        <>
          <StateNote title={state.reason === 'full' ? 'It’s full' : 'Sign-up is closed'}>{SIGNUP_CLOSED[state.reason]}</StateNote>
          {info.me && (
            <button className="text-btn" onClick={() => onOpen(info.leagueId)}>
              Open it anyway
            </button>
          )}
        </>
      )}
      {error && <p className="search-error">{error}</p>}
    </div>
  );
}
