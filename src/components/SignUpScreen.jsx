import { useEffect, useState } from 'react';
import { renameMyTeam, signupInfo, signUp, signUpTeam } from '../lib/leagueApi.js';
import { describeLeague, leagueSettings } from '../lib/league/format.js';
import { SIGNUP_CLOSED, signupCount, signupState } from '../lib/signup.js';
import { shortDate } from '../lib/display.js';
import { ActionButton, AppHeader, PageTitle, StateNote } from './ui.jsx';
import PeoplePicker from './crews/PeoplePicker.jsx';

// Opened from a sign-up link (/app/?signup=CODE): what it is, how many
// spots are left, and Sign me up. Team formats sign up the whole team: pick
// your teammates (and the team name, if the organizer lets teams name
// themselves). onOpen(leagueId) opens it; onClose goes home.
export default function SignUpScreen({ code, profile, meId, onOpen, onClose }) {
  const [info, setInfo] = useState(undefined); // undefined = loading, null = no such code
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [mates, setMates] = useState([]);
  const [teamName, setTeamName] = useState('');
  const [renaming, setRenaming] = useState(null); // text while renaming my team
  const teams = info?.settings?.unit === 'teams';
  const teamSize = Math.max(2, Number(info?.settings?.teamSize) || 2);
  const namesOwn = info?.settings?.teamNames !== false; // the organizer's switch

  useEffect(() => {
    signupInfo(code)
      .then(setInfo)
      .catch((e) => setError(e.message));
  }, [code]);

  async function go() {
    setBusy(true);
    setError('');
    try {
      onOpen(teams ? await signUpTeam(code, profile, mates.map((p) => p.id), namesOwn ? teamName : null) : await signUp(code, profile));
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }

  async function rename() {
    setBusy(true);
    setError('');
    try {
      const name = await renameMyTeam(info.leagueId, renaming);
      setInfo({ ...info, myTeam: { ...info.myTeam, name } });
      setRenaming(null);
    } catch (e) {
      setError(e.message);
    } finally {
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
          <StateNote title="You’re in">
            {info.myTeam ? `Your team: ${info.myTeam.name} (${info.myTeam.players.join(', ')}).` : 'You’re already in the field.'}
          </StateNote>
          {info.myTeam && namesOwn && (
            renaming == null ? (
              <button className="text-btn" onClick={() => setRenaming(info.myTeam.name)}>
                Change team name
              </button>
            ) : (
              <div className="signup-team-name">
                <label htmlFor="team-rename">Team name</label>
                <input id="team-rename" value={renaming} maxLength={30} onChange={(e) => setRenaming(e.target.value)} />
                <div className="btn-row">
                  <button className="text-btn" onClick={() => setRenaming(null)}>
                    Cancel
                  </button>
                  <button className="text-btn" onClick={rename} disabled={busy || !renaming.trim()}>
                    {busy ? 'Saving…' : 'Save'}
                  </button>
                </div>
              </div>
            )
          )}
          <ActionButton arrow onClick={() => onOpen(info.leagueId)}>
            Open {tournament ? 'the tournament' : 'the league'}
          </ActionButton>
        </>
      ) : state.open && teams ? (
        <>
          <h2 className="signup-h">{teamSize === 2 ? 'Your teammate' : `Your ${teamSize - 1} teammates`}</h2>
          <p className="hint">
            {teamSize === 2 ? 'Pick who you’re playing with.' : `Pick the ${teamSize - 1} golfers you’re playing with.`} They need the Scribble app, and they’ll get a note to accept.
          </p>
          <PeoplePicker meId={meId} picked={mates} onChange={setMates} max={teamSize - 1} />
          {namesOwn && (
            <div className="signup-team-name">
              <label htmlFor="team-name">Team name (optional)</label>
              <input id="team-name" value={teamName} maxLength={30} placeholder={teamPlaceholder(profile.name, mates)} onChange={(e) => setTeamName(e.target.value)} />
            </div>
          )}
          {state.spotsLeft != null && state.spotsLeft < teamSize && <p className="search-error">Only {state.spotsLeft} spot{state.spotsLeft === 1 ? '' : 's'} left, not enough for a team of {teamSize}. Ask the organizer.</p>}
          <p className="hint">Your names and handicap indexes go on the leaderboard{namesOwn ? '' : ' (the team goes by your first names)'}.</p>
          <ActionButton arrow onClick={go} disabled={busy || mates.length !== teamSize - 1 || (state.spotsLeft != null && state.spotsLeft < teamSize)}>
            {busy ? 'Signing your team up…' : mates.length === teamSize - 1 ? 'Sign up our team' : teamSize === 2 ? 'Pick your teammate' : `Pick ${teamSize - 1 - mates.length} more`}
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

// "Mike & Dave": what the team is called if no name is typed.
function teamPlaceholder(me, mates) {
  const first = (n) => (n ?? '').trim().split(/\s+/)[0] || 'Player';
  return [first(me), ...mates.map((m) => first(m.name))].join(' & ');
}
