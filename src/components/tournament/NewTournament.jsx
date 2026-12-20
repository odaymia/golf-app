import { useEffect, useState } from 'react';
import { myFreeAccess } from '../../lib/billing.js';
import { normalizeSettings } from '../../lib/league/format.js';
import { cleanCourse, draftEvents, draftSettings, newDraft, plannedRounds, REVIEW_STEP, SETUP_STEPS, setRound, stepProblems, teamType } from '../../lib/league/tournamentSetup.js';
import { plansLive } from '../../lib/plans.js';
import { saveCourse } from '../../lib/storage.js';
import Steps from '../setup/Steps.jsx';
import { ActionButton, AppHeader } from '../ui.jsx';
import { CoursesStep, FormatsStep, PlayersStep, ReviewStep, RoundsStep, TeamsStep } from './steps.jsx';

// New tournament: Players -> Rounds -> Courses -> Formats -> Teams -> Review.
// This component holds everything entered (lib/league/tournamentSetup.js), so
// moving between steps never loses anything. Nothing is sent until the end.
// onCreate({ name, settings, rounds, playing }) may throw, and is safe to
// call again; onDiscard(setupId) removes whatever a failed try left behind.
export default function NewTournament({ club = null, onCreate, onDiscard, onCancel }) {
  const [d, setD] = useState(() => newDraft(new Date().toLocaleDateString('en-CA')));
  const [step, setStep] = useState(0);
  const [errors, setErrors] = useState([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false); // a try that didn't finish
  const [touched, setTouched] = useState(false);

  const [free, setFree] = useState(false); // the owner gave me free use for life
  useEffect(() => {
    if (plansLive()) myFreeAccess().then(setFree);
  }, []);

  const change = (fn) => {
    setTouched(true);
    setErrors([]);
    setD(fn);
  };
  const set = (patch) => change((x) => ({ ...x, settings: normalizeSettings({ ...x.settings, ...patch }) }));
  const setTop = (patch) => change((x) => ({ ...x, ...patch }));
  const setR = (i, patch) => change((x) => setRound(x, i, patch));

  // Go to a step: forward only past steps with nothing to fix, back always.
  function goTo(next) {
    for (let i = 0; i < next; i++) {
      const problems = stepProblems(d, i);
      if (problems.length) {
        setStep(i);
        setErrors(problems);
        window.scrollTo(0, 0);
        return false;
      }
    }
    setErrors([]);
    setStep(next);
    window.scrollTo(0, 0);
    return true;
  }

  async function leave() {
    if (busy) return;
    if (touched && !confirm('Leave this tournament? What you’ve set up so far won’t be saved.')) return;
    if (failed) {
      setBusy(true);
      try {
        await onDiscard(d.setupId);
      } catch {
        alert('There’s no connection to clean up what was sent. If this tournament shows up under Golf → Tournaments, open it to finish it or delete it.');
      }
    }
    onCancel();
  }

  async function create() {
    if (busy || !goTo(REVIEW_STEP)) return;
    const problems = stepProblems(d, REVIEW_STEP);
    if (problems.length) return setErrors(problems);
    setBusy(true);
    const courses = new Map(plannedRounds(d).map((r) => [r.pick.course.id, r.pick.course]));
    for (const c of courses.values()) await saveCourse(cleanCourse(c)).catch(() => {});
    try {
      await onCreate({ name: d.name.trim(), settings: draftSettings(d), rounds: draftEvents(d), playing: d.playing });
    } catch (e) {
      setErrors([e.message, 'It isn’t finished yet. Everything you entered is still here: tap Try again when you’re ready.']);
      setFailed(true);
      setBusy(false);
      window.scrollTo(0, 0);
    }
  }

  const rounds = plannedRounds(d);
  // Settings as they'd be saved, so every step reads the same rules.
  const s = { ...d.settings, ...(teamType(d) === 'ryder' ? { unit: 'ryder' } : { unit: teamType(d) === 'individual' ? 'individual' : 'teams' }) };
  const props = { free, d, s, rounds, set, setTop, setR, goTo, club };
  const Step = [PlayersStep, RoundsStep, CoursesStep, FormatsStep, TeamsStep, ReviewStep][step];

  return (
    <div className="screen setup new-tournament has-dock">
      <AppHeader
        title="New tournament"
        back={{ label: '', onClick: () => (step === 0 ? leave() : goTo(step - 1)), ariaLabel: step === 0 ? 'Back' : `Back to ${SETUP_STEPS[step - 1]}` }}
        action={
          <button className="text-btn" onClick={leave}>
            Cancel
          </button>
        }
      />
      <Steps steps={SETUP_STEPS} step={step} goTo={goTo} label="Tournament setup" />
      {errors.length > 0 && (
        <div className="card error-box" role="alert">
          {errors.map((e) => (
            <p key={e}>{e}</p>
          ))}
        </div>
      )}
      <Step {...props} />
      <div className="dock">
        {step < REVIEW_STEP ? (
          <ActionButton arrow onClick={() => goTo(step + 1)}>
            {step === REVIEW_STEP - 1 ? 'Name and review' : `Next: ${SETUP_STEPS[step + 1].toLowerCase()}`}
          </ActionButton>
        ) : (
          <ActionButton arrow onClick={create} disabled={busy}>
            {busy ? 'Creating…' : failed ? 'Try again' : 'Create tournament'}
          </ActionButton>
        )}
      </div>
    </div>
  );
}
