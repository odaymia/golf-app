import { useEffect, useState } from 'react';
import {
  blankCourse,
  courseProblems,
  defaultSettings,
  formatIndex,
  gameAvailable,
  gameProblems,
  GAME_INFO,
  makeId,
  newRound,
  parseIndex,
  MAX_PLAYERS,
} from '../lib/roundSetup.js';
import { buildContext } from '../lib/games/round.js';
import { appInviteText } from '../lib/appLinks.js';
import { listCourses, saveCourse } from '../lib/storage.js';
import { casualMaxPlayers } from '../lib/plans.js';
import { defaultGroups, groupProblems } from '../lib/casualSync.js';
import { listRecentGolfers, rememberGolfers } from '../lib/recentGolfers.js';
import CourseStep from './setup/CourseStep.jsx';
import PlayersStep from './setup/PlayersStep.jsx';
import ReviewStep from './setup/ReviewStep.jsx';
import GamePicker from './GamePicker.jsx';
import { PickerRow, SwitchRow } from './controls.jsx';
import { ActionButton, AppHeader, Icon, PageTitle, PenLine } from './ui.jsx';

const newPlayer = (from) => ({
  id: makeId(),
  name: from?.name ?? '',
  indexText: from?.index == null ? '' : formatIndex(from.index),
  savedId: from?.savedId ?? null,
  userId: from?.userId ?? null,
});

// New casual round: Course -> Players -> Games -> Review. This component
// holds everything entered, so moving between steps never loses anything.
export default function Setup({ profile, meId, onStart, onCancel }) {
  // Free casual rounds: two foursomes once plans are live (lib/plans.js).
  const maxPlayers = casualMaxPlayers(MAX_PLAYERS);
  const [courses, setCourses] = useState([]);
  const [course, setCourse] = useState(blankCourse);
  const [teeIdx, setTeeIdx] = useState(0);
  const [showHoles, setShowHoles] = useState(false);
  const [editTee, setEditTee] = useState(false);
  // Row 1 is you. Everyone else must be a Scribble member picked from the list.
  const [players, setPlayers] = useState(() => [{ ...newPlayer(profile), userId: meId, me: true }, newPlayer()]);
  const [recentGolfers] = useState(() => (meId ? listRecentGolfers(meId) : []));
  const [settings, setSettings] = useState(defaultSettings);
  const [step, setStep] = useState(0); // Course, Players, Games, Review
  const [starting, setStarting] = useState(false);
  const [errors, setErrors] = useState([]);
  const [courseNotes, setCourseNotes] = useState([]);
  // Foursomes (5+ players): player id -> group number picked by hand;
  // everyone else follows the even split in player order.
  const [groupOf, setGroupOf] = useState({});


  useEffect(() => {
    listCourses()
      .then((list) => {
        setCourses(list);
      })
      .catch(() => {});
  }, []);

  const tee = course.tees[teeIdx] ?? course.tees[0];
  const named = players.map((p, i) => ({ ...p, name: p.name.trim() || `Player ${i + 1}` }));
  const evenSplit = defaultGroups(players.map((p) => p.id));
  const groupCount = Math.max(evenSplit.length, ...players.map((p) => (groupOf[p.id] ?? 0) + 1));
  const groupIndex = (id) => groupOf[id] ?? evenSplit.findIndex((g) => g.includes(id));
  const groups = Array.from({ length: groupCount }, (_, g) => players.filter((p) => groupIndex(p.id) === g).map((p) => p.id)).filter(
    (g) => g.length,
  );

  const setTee = (field, value) =>
    setCourse((c) => ({ ...c, tees: c.tees.map((t, i) => (i === teeIdx ? { ...t, [field]: value } : t)) }));
  const setHole = (i, field, value) =>
    setCourse((c) => ({ ...c, holes: c.holes.map((h, j) => (j === i ? { ...h, [field]: value } : h)) }));
  // Share the app so friends can make an account and join the round.
  async function inviteToScribble() {
    const text = appInviteText();
    try {
      if (navigator.share) await navigator.share({ title: 'Scribble Golf Club', text });
      else {
        await navigator.clipboard.writeText(text);
        alert('Invite link copied. Paste it in a text to your friend.');
      }
    } catch {
      // closed the share sheet
    }
  }

  // Grow or shrink the player list (new rows are blank; extra rows come off the bottom).
  function setCount(n) {
    setPlayers((ps) => {
      if (n > ps.length) return [...ps, ...Array.from({ length: n - ps.length }, () => newPlayer())];
      const cut = ps.slice(n).filter((p) => p.name.trim());
      if (cut.length && !confirm(`Remove ${cut.map((p) => p.name).join(', ')}?`)) return ps;
      return ps.slice(0, n);
    });
  }


  function pickImported({ course: imported, warnings }) {
    // A course already saved on this phone keeps any fixes made to it.
    const saved = courses.find((c) => c.id === imported.id);
    setCourse(saved ?? imported);
    setTeeIdx(0);
    setEditTee(false);
    setErrors([]);
    setCourseNotes(saved ? [] : warnings);
    setShowHoles(!saved && warnings.some((w) => /hole handicaps|pars/.test(w)));
  }

  function chooseCourse(c) {
    setCourse(c);
    setTeeIdx(0);
    setEditTee(false);
    setCourseNotes([]);
    setErrors([]);
  }

  function addTee() {
    setCourse((c) => ({ ...c, tees: [...c.tees, { name: `Tee ${c.tees.length + 1}`, rating: 72, slope: 113 }] }));
    setTeeIdx(course.tees.length);
  }

  const numericTee = { ...tee, rating: Number(tee.rating), slope: Number(tee.slope) };
  const parsed = named.map((p) => ({ ...p, index: parseIndex(p.indexText) }));

  // What still needs fixing on each step, in plain English.
  function problemsIn(i) {
    if (i === 0) return courseProblems(course, numericTee);
    if (i === 1) {
      const problems = [];
      // Everyone plays with a Scribble account.
      const outsiders = players.filter((p) => !p.me && !p.userId);
      if (outsiders.length) {
        const typed = outsiders.filter((p) => p.name.trim()).map((p) => p.name.trim());
        problems.push(
          typed.length
            ? `${typed.join(', ')}: pick ${typed.length === 1 ? 'them' : 'each player'} from the list. Everyone in a round needs a Scribble account; not on Scribble yet? Send them an invite.`
            : `Pick a Scribble member for every player spot (or lower the number of players).`,
        );
      }
      problems.push(...groupProblems(groups, Object.fromEntries(named.map((p) => [p.id, p.name]))));
      parsed.forEach((p) => {
        if (p.index === null) problems.push(`${p.name}: handicap index should be a number like 12.4 or +2.1.`);
      });
      return problems;
    }
    return gameProblems(settings, players.length);
  }

  // Go to a step. Forward only past steps with nothing to fix; back is always
  // fine. Everything entered stays (it all lives here, not in the steps).
  function goTo(next) {
    for (let i = 0; i < next; i++) {
      const problems = problemsIn(i);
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

  function leave() {
    const entered = course.name.trim() || players.some((p) => !p.me && p.name.trim());
    if (!entered || confirm('Leave this round? What you’ve set up so far won’t be saved.')) onCancel();
  }

  async function start() {
    if (starting || !goTo(REVIEW)) return;
    setStarting(true);
    const cleanCourse = {
      ...course,
      name: course.name.trim(),
      tees: course.tees.map((t) => ({ ...t, rating: Number(t.rating), slope: Number(t.slope) })),
    };
    await saveCourse(cleanCourse).catch(() => {});
    if (meId) rememberGolfers(meId, players.filter((p) => p.userId && !p.me).map((p) => ({ id: p.userId, name: p.name, username: p.username, avatarUrl: p.avatarUrl, index: parseIndex(p.indexText) })));
    onStart(newRound({ course: cleanCourse, tee: numericTee, players: parsed, settings, groups }));
  }

  const anyGame = Object.keys(GAME_INFO).some((t) => settings[t].on && gameAvailable(t, players.length));
  const playing = () => {
    try {
      return buildContext(newRound({ course, tee: numericTee, players: parsed, settings: { ...settings, ...off(settings) }, groups })).playing;
    } catch {
      return null; // unfinished numbers: the review just shows dashes
    }
  };

  return (
    <div className="screen setup has-dock">
      <AppHeader
        title="New round"
        back={{ label: '', onClick: () => (step === 0 ? leave() : goTo(step - 1)), ariaLabel: step === 0 ? 'Back to Golf' : `Back to ${STEPS[step - 1]}` }}
        action={
          <button className="text-btn" onClick={leave}>
            Cancel
          </button>
        }
      />
      <Steps step={step} goTo={goTo} />

      {errors.length > 0 && (
        <div className="card error-box" role="alert">
          {errors.map((e) => (
            <p key={e}>{e}</p>
          ))}
        </div>
      )}

      {step === 0 && (
        <CourseStep
          {...{ course, tee, teeIdx, setTeeIdx, courses, editTee, setEditTee, showHoles, setShowHoles, setTee, setHole, addTee, pickImported, chooseCourse }}
          notes={courseNotes}
        />
      )}
      {step === 1 && (
        <PlayersStep
          {...{ players, setPlayers, named, maxPlayers, setCount, meId, groups, setGroupOf }}
          addPlayer={() => setPlayers((ps) => [...ps, newPlayer()])}
          recent={recentGolfers}
          invite={inviteToScribble}
        />
      )}
      {step === 2 && (
        <>
          <PageTitle
            sub={
              <>
                {course.name} · {tee.name} tees · {players.length} player{players.length === 1 ? '' : 's'}{' '}
                <button className="text-btn inline" onClick={() => goTo(0)} aria-label="Edit course and players">
                  Edit
                </button>
              </>
            }
          >
            Make it a game
          </PageTitle>
          <div className="gm-hcp">
            <PickerRow
              label="Handicap allowance"
              value={settings.handicap.allowance}
              onChange={(allowance) => setSettings((s) => ({ ...s, handicap: { ...s.handicap, allowance } }))}
              options={[100, 95, 90, 85, 80, 75].map((a) => [a, `${a}%`])}
            />
            <SwitchRow label="Strokes off the low man" checked={settings.handicap.offLow} onChange={(offLow) => setSettings((s) => ({ ...s, handicap: { ...s.handicap, offLow } }))} />
          </div>
          <GamePicker settings={settings} setSettings={setSettings} players={named} holeCount={course.holes.length} />
          {anyGame && (
            <button className="hm-join" onClick={() => setSettings((s) => ({ ...s, ...off(s) }))}>
              Just keeping score? Turn games off
            </button>
          )}
        </>
      )}
      {step === REVIEW && <ReviewStep {...{ course, settings, groups, goTo }} tee={numericTee} players={parsed} playing={playing()} />}

      <div className="dock">
        {step < REVIEW ? (
          <ActionButton arrow onClick={() => goTo(step + 1)}>
            {step === 2 ? 'Review round' : `Next: ${STEPS[step + 1].toLowerCase()}`}
          </ActionButton>
        ) : (
          <ActionButton arrow onClick={start} disabled={starting}>
            Tee off
          </ActionButton>
        )}
      </div>
    </div>
  );
}

const STEPS = ['Course', 'Players', 'Games'];
const REVIEW = 3;

// Every game switched off, keeping what each is set to.
const off = (settings) => Object.fromEntries(Object.keys(GAME_INFO).map((t) => [t, { ...settings[t], on: false }]));

function Steps({ step, goTo }) {
  return (
    <ol className="steps" aria-label="Round setup">
      {STEPS.map((label, i) => (
        <li key={label} className={i < step ? 'done' : i === step ? 'now' : ''}>
          <button onClick={() => goTo(i)} aria-current={i === step ? 'step' : undefined} aria-label={`${label}${i < step ? ', done' : ''}`}>
            <b>{i + 1}</b>
            <span>
              {label}
              {i === step && <PenLine />}
            </span>
            {i < step && <Icon name="check" size={18} />}
          </button>
        </li>
      ))}
    </ol>
  );
}
