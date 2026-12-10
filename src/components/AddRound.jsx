import { useState } from 'react';
import { createEvent } from '../lib/leagueApi.js';
import { orderEvents } from '../lib/league/season.js';
import { addDays, cleanCourse, courseSnapshot, pickProblem } from '../lib/league/tournamentSetup.js';
import { defaultSplit, splitText } from '../lib/league/ryder.js';
import { addRoundProblem } from '../lib/plans.js';
import { saveCourse } from '../lib/storage.js';
import CoursePicker from './CoursePicker.jsx';
import { Seg } from './controls.jsx';
import RoundFormatFields from './tournament/RoundFormatFields.jsx';

// Commissioner: add one round to a league or tournament.
// onDone(event) once it's made; onCancel hides the form (no button without it).
// extra: more for createEvent (a playoff round's matchups and groups), which
// also hides the regular/major choice; title: the card's heading.
export default function AddRound({ data, settings, name: firstName, onDone, onCancel = null, extra = null, title = 'Add a round' }) {
  const tournament = settings.kind === 'tournament';
  const ryder = settings.unit === 'ryder';
  const usesTiers = settings.season === 'points' && !extra;
  const [name, setName] = useState(firstName);
  const [date, setDate] = useState(() => {
    const last = orderEvents(data.events).at(-1)?.date;
    return tournament && last ? addDays(last, 1) : new Date().toLocaleDateString('en-CA'); // local YYYY-MM-DD
  });
  const [pick, setPick] = useState({ course: null, teeIdx: 0, notes: [] });
  const [tier, setTier] = useState('regular');
  const [play, setPlay] = useState({ format: 'fourball', split: null, points: 1 }); // Ryder Cup
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const n = pick.course?.holes.length ?? 18;
  const split = play.split?.at(-1).to === n ? play.split : defaultSplit(n);

  async function save() {
    const problem = pickProblem(pick) ?? addRoundProblem(data, date); // plan limits (off until payments go live)
    if (problem) return setError(problem);
    setBusy(true);
    setError('');
    try {
      await saveCourse(cleanCourse(pick.course)).catch(() => {});
      const ev = await createEvent(data.league.id, {
        name: name.trim() || firstName,
        date,
        tier: usesTiers ? tier : 'regular',
        course: courseSnapshot(pick),
        ...(extra ?? {}),
        ...(ryder ? { matchFormat: play.format === 'split' ? splitText(split) : play.format, matchPoints: play.points } : {}),
      });
      await onDone(ev);
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }

  return (
    <section className="card">
      <h2>{title}</h2>
      <div className="row2">
        <label className="field">
          <span>Name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="field">
          <span>Date</span>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
      </div>
      {usesTiers && (
        <Seg
          value={tier}
          options={[
            ['regular', 'Regular round'],
            ['major', 'Major'],
          ]}
          onChange={setTier}
        />
      )}
      <CoursePicker
        course={pick.course}
        teeIdx={pick.teeIdx}
        notes={pick.notes}
        onChange={(next) => {
          setPick(next);
          setError('');
        }}
      />
      {ryder && <RoundFormatFields value={{ ...play, split }} n={n} onChange={setPlay} />}
      {error && <p className="search-error">{error}</p>}
      <div className={onCancel ? 'row2' : ''}>
        {onCancel && (
          <button className="btn btn-ghost" onClick={onCancel}>
            Cancel
          </button>
        )}
        <button className={`btn btn-primary ${onCancel ? '' : 'full'}`} onClick={save} disabled={busy}>
          {busy ? 'Saving…' : 'Add round'}
        </button>
      </div>
    </section>
  );
}
