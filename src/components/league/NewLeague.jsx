import { useEffect, useRef, useState } from 'react';
import { myFreeAccess } from '../../lib/billing.js';
import { changeDraft, draftSettings, draftView, leagueSteps, newLeagueDraft, REVIEW, stepProblems } from '../../lib/league/leagueSetup.js';
import { plansLive } from '../../lib/plans.js';
import Steps from '../setup/Steps.jsx';
import { ActionButton, AppHeader } from '../ui.jsx';
import { HandicapsStep, PayoutsStep, PlayersStep, PlayoffsStep, ReviewStep, ScoringStep, SeasonStep, TeamsStep } from './steps.jsx';

const SCREENS = {
  players: PlayersStep,
  teams: TeamsStep,
  scoring: ScoringStep,
  season: SeasonStep,
  handicaps: HandicapsStep,
  payouts: PayoutsStep,
  playoffs: PlayoffsStep,
  [REVIEW]: ReviewStep,
};

// New league, one question per page: Players -> Teams -> Scoring -> Season ->
// Handicaps -> Payouts -> Playoffs -> Review, leaving out the ones that don't
// apply (lib/league/leagueSetup.js). Nothing is sent until the end.
// onCreate({ name, settings, playing }) may throw; its message is shown.
// onTournament: switch to New tournament (a one-time event).
export default function NewLeague({ club = null, onCreate, onTournament, onCancel }) {
  const [d, setD] = useState(newLeagueDraft);
  const [at, setAt] = useState('players');
  const [errors, setErrors] = useState([]);
  const [busy, setBusy] = useState(false);
  const touched = useRef(false);

  const [free, setFree] = useState(false); // the owner gave me free use for life
  useEffect(() => {
    if (plansLive()) myFreeAccess().then(setFree);
  }, []);

  const change = (fn) => {
    touched.current = true;
    setErrors([]);
    setD(fn);
  };
  const set = (patch) => change((x) => changeDraft(x, patch));
  const setTop = (patch) => change((x) => ({ ...x, ...patch }));

  const steps = leagueSteps(d);
  const keys = [...steps.map((x) => x.key), REVIEW];
  const step = Math.max(0, keys.indexOf(at));

  // Go to a step: forward only past steps with nothing to fix, back always.
  function goTo(key) {
    const blocked = keys.slice(0, keys.indexOf(key)).find((k) => stepProblems(d, k).length);
    setErrors(blocked ? stepProblems(d, blocked) : []);
    setAt(blocked ?? key);
    window.scrollTo(0, 0);
    return !blocked;
  }

  const sure = () => !touched.current || confirm('Leave this league? What you’ve set up so far won’t be saved.');
  const leave = () => !busy && sure() && onCancel();

  async function create() {
    if (busy || !goTo(REVIEW)) return;
    const problems = stepProblems(d, REVIEW);
    if (problems.length) return setErrors(problems);
    setBusy(true);
    try {
      await onCreate({ name: d.name.trim(), settings: draftSettings(d), playing: d.playing });
    } catch (e) {
      setErrors([e.message, 'Everything you entered is still here.']);
      setBusy(false);
      window.scrollTo(0, 0);
    }
  }

  const Screen = SCREENS[keys[step]];
  const next = steps[step + 1];

  return (
    <div className="screen setup new-tournament has-dock">
      <AppHeader
        title="New league"
        back={{ label: '', onClick: () => (step === 0 ? leave() : goTo(keys[step - 1])), ariaLabel: step === 0 ? 'Back' : `Back to ${steps[step - 1].label}` }}
        action={
          <button className="text-btn" onClick={leave}>
            Cancel
          </button>
        }
      />
      <Steps steps={steps.map((x) => x.label)} step={step} goTo={(i) => goTo(keys[i])} label="League setup" />
      {errors.length > 0 && (
        <div className="card error-box" role="alert">
          {errors.map((e) => (
            <p key={e}>{e}</p>
          ))}
        </div>
      )}
      <Screen d={d} s={draftView(d)} set={set} setTop={setTop} goTo={goTo} steps={steps} club={club} free={free} onTournament={() => !busy && sure() && onTournament()} />
      <div className="dock">
        {keys[step] !== REVIEW ? (
          <ActionButton arrow onClick={() => goTo(keys[step + 1])}>
            {next ? `Next: ${next.label.toLowerCase()}` : 'Name and review'}
          </ActionButton>
        ) : (
          <ActionButton arrow onClick={create} disabled={busy}>
            {busy ? 'Creating…' : 'Create league'}
          </ActionButton>
        )}
      </div>
    </div>
  );
}
