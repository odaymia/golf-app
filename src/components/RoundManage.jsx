import { useEffect, useRef, useState } from 'react';
import { deleteEvent, updateEvent } from '../lib/leagueApi.js';
import { roundRobinWeek } from '../lib/league/season.js';
import { entityKey, MATCH_FORMATS, matchFormat } from '../lib/league/event.js';
import { defaultSplit, isSplit, parseSplit, resplitMatchups, splitMatchups, splitProblem, splitText } from '../lib/league/ryder.js';
import { cleanCourse, courseChange, eventFormat, formatChange, pickProblem, scoredPlayers } from '../lib/league/tournamentSetup.js';
import { formatIndex } from '../lib/roundSetup.js';
import { saveCourse } from '../lib/storage.js';
import { Seg } from './controls.jsx';
import CoursePicker from './CoursePicker.jsx';
import PairingsEditor from './PairingsEditor.jsx';
import { SideGamesEditor } from './SideGames.jsx';
import SplitEditor from './SplitEditor.jsx';
import RoundFormatFields, { MATCH_HELP } from './tournament/RoundFormatFields.jsx';
import RyderMatches from './tournament/RyderMatches.jsx';

// Commissioner: everything about one round: matches or pairings, tee times,
// details, side games, handicaps, marking it final. Shown on the round's own
// Manage tab and in the Set up tab of a tournament or Ryder Cup.
export default function RoundManage({ data, event, computed, reload, onDeleted }) {
  const { settings } = computed;
  const ryder = settings.unit === 'ryder';
  const tournament = settings.kind === 'tournament';
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sideA, setSideA] = useState([]);
  const [sideB, setSideB] = useState([]);
  // This page is long: bring what went wrong into view.
  const errorBox = useRef(null);
  useEffect(() => {
    if (error) errorBox.current?.scrollIntoView({ block: 'center' });
  }, [error]);
  const members = data.members;
  // Only players with a Scribble account can be paired, grouped or scored.
  const playable = members.filter((m) => m.active);
  const waiting = members.length - playable.length;
  // Team formats: the commissioner picks one format for the round.
  const usesFormats = settings.unit !== 'individual';
  const [roundFormat, setRoundFormat] = useState(() =>
    isSplit(event.matchFormat) ? 'split' : event.matchups[0] ? matchFormat(event.matchups[0]) : usesFormats ? 'fourball' : 'singles',
  );
  // Split round: stretches of holes, each its own match (team formats only).
  const nHoles = event.course.holes.length;
  const [segs, setSegs] = useState(() => parseSplit(event.matchFormat, nHoles) ?? defaultSplit(nHoles));
  const split = roundFormat === 'split';
  const size = split ? 2 : MATCH_FORMATS[roundFormat].size;
  const nextSet = () => Math.max(0, ...event.matchups.map((mu) => mu.set ?? 0)) + 1;

  function changeFormat(f) {
    if (f === 'split' || split) {
      if (f === roundFormat) return;
      if (event.matchups.length) return setError('Remove this round’s matches first to change to or from a split round.');
      setError('');
      setRoundFormat(f);
      setSideA([]);
      setSideB([]);
      act(() => updateEvent(event.id, { matchFormat: f === 'split' ? splitText(segs) : null }));
      return;
    }
    const need = MATCH_FORMATS[f].size;
    if (event.matchups.some((mu) => mu.sides[0].length !== need)) {
      return setError(
        need === 1
          ? 'These matches have two players a side. Remove them to switch this round to singles.'
          : 'These are singles matches. Remove them to switch this round to a team format.',
      );
    }
    setError('');
    setRoundFormat(f);
    setSideA([]);
    setSideB([]);
    if (event.matchups.length) setMatchups(event.matchups.map((mu) => ({ ...mu, format: f })));
  }
  const name = (id) => members.find((m) => m.id === id)?.name ?? '?';

  async function act(fn) {
    setBusy(true);
    setError('');
    try {
      await fn();
      await reload();
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  const setMatchups = (matchups) => act(() => updateEvent(event.id, { matchups }));

  function autoPair() {
    const week = data.events.filter((e) => (e.date ?? '') < (event.date ?? '') || (e.date === event.date && e.id < event.id)).length;
    let matchups;
    if (settings.unit === 'individual') {
      matchups = roundRobinWeek(playable.map((m) => m.id), week).map(([a, b]) => ({ sides: [[a], [b]] }));
    } else {
      const teams = [...new Set(playable.map((m) => m.team).filter(Boolean))];
      const playersOf = (t) => playable.filter((m) => m.team === t).slice(0, size).map((m) => m.id);
      const pairs = roundRobinWeek(teams, week);
      matchups = split
        ? pairs.flatMap(([a, b], k) => splitMatchups(playersOf(a), playersOf(b), segs, k + 1))
        : pairs.map(([a, b]) => ({ sides: [playersOf(a), playersOf(b)], format: roundFormat }));
    }
    setMatchups(matchups);
  }

  function addMatch() {
    if (sideA.length !== size || sideB.length !== size)
      return setError(size === 1 ? 'Pick one player for each side.' : 'Pick two players for each side.');
    if (settings.unit !== 'individual') {
      const noTeam = [...sideA, ...sideB].map((id) => members.find((m) => m.id === id)).filter((m) => !m?.team);
      if (noTeam.length) return setError(`Give ${noTeam.map((m) => m.name).join(' and ')} a team under Players first.`);
      const ka = entityKey(settings, members, sideA);
      const kb = entityKey(settings, members, sideB);
      if (ka === kb) return setError(`Both sides are on ${ka}. Pick players from different teams.`);
    }
    setMatchups(split ? [...event.matchups, ...splitMatchups(sideA, sideB, segs, nextSet())] : [...event.matchups, { sides: [sideA, sideB], format: roundFormat }]);
    setSideA([]);
    setSideB([]);
  }

  const used = new Set(event.matchups.flatMap((m) => m.sides.flat()));
  const pick = (side, setSide, other) => (
    <div className="chips">
      {playable
        .filter((m) => !used.has(m.id) && !other.includes(m.id))
        .map((m) => (
          <button
            key={m.id}
            className={`chip ${side.includes(m.id) ? 'on' : ''}`}
            onClick={() => setSide(side.includes(m.id) ? side.filter((x) => x !== m.id) : side.length < size ? [...side, m.id] : side)}
          >
            {m.name}
            {m.team ? ` (${m.team})` : ''}
          </button>
        ))}
    </div>
  );

  const save = (patch) => act(() => updateEvent(event.id, patch));
  const details = (
    <RoundDetails
      key={`${event.id}:${event.course.key}:${event.course.tee?.name}`}
      event={event}
      busy={busy}
      // Scores are saved hole by hole for this course, so it's fixed once any are in.
      scoredNames={scoredPlayers(data.scores, event.id).map((id) => data.people?.find((m) => m.id === id)?.name ?? data.members.find((m) => m.id === id)?.name ?? 'Someone')}
      canMove={tournament || ryder}
      showCourse={tournament || ryder}
      onSave={save}
    />
  );

  return (
    <>
      {(tournament || ryder) && details}
      {ryder && (
        <>
          <RyderRoundFormat key={`${event.id}:${event.matchFormat}:${event.matchPoints}`} event={event} busy={busy} save={save} />
          <RyderMatches key={`m:${event.id}:${event.matchFormat}`} data={data} sides={settings.sides} event={event} reload={reload} />
        </>
      )}
      {settings.scoring === 'match' && !ryder && (
        <section className="card">
          {usesFormats && (
            <>
              <h3>Format for this round</h3>
              <div className="stack format-pick">
                {Object.entries(MATCH_FORMATS).map(([k, f]) => (
                  <button key={k} className={`option ${roundFormat === k ? 'on' : ''}`} onClick={() => changeFormat(k)} disabled={busy}>
                    {f.label}
                    <span className="option-help">{MATCH_HELP[k]}</span>
                  </button>
                ))}
                <button className={`option ${split ? 'on' : ''}`} onClick={() => changeFormat('split')} disabled={busy}>
                  Split round
                  <span className="option-help">Three 6-hole matches, six 3-hole matches, or your own stretches of holes. Each one is its own match with its own format.</span>
                </button>
              </div>
              {split && (
                <SplitEditor
                  segs={segs}
                  n={nHoles}
                  hint={event.matchups.length ? 'Change any stretch: the matches are rebuilt with the same pairs, and scores already in stay.' : undefined}
                  onChange={(next) => {
                    setSegs(next);
                    if (splitProblem(next, nHoles)) return;
                    // Matches already set: rebuild them with the same pairs.
                    const patch = { matchFormat: splitText(next) };
                    if (event.matchups.length) patch.matchups = resplitMatchups(event.matchups, next);
                    act(() => updateEvent(event.id, patch));
                  }}
                />
              )}
            </>
          )}
          <h3>Matches</h3>
          {event.matchups.length === 0 && <p className="muted">No matches yet.</p>}
          <ul className="lines">
            {event.matchups.map((mu, i) => (
              <li key={i} className="match-line">
                <span>
                  {mu.sides[0].map(name).join(' & ')} <em className="muted">vs</em> {mu.sides[1].map(name).join(' & ')}
                  {usesFormats && (
                    <span className="muted small">
                      {' '}
                      · {mu.holes ? `Holes ${mu.holes[0]}–${mu.holes[1]} ` : ''}
                      {MATCH_FORMATS[matchFormat(mu)].short}
                    </span>
                  )}
                </span>
                <button
                  className="btn btn-ghost btn-small"
                  disabled={busy}
                  onClick={() => setMatchups(event.matchups.filter((x, j) => (mu.set != null ? x.set !== mu.set : j !== i)))}
                  aria-label={mu.set != null ? 'Remove this foursome’s matches' : 'Remove match'}
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
          <button className="btn btn-ghost full" disabled={busy} onClick={autoPair}>
            Auto-pair (everyone plays everyone over the season)
          </button>
          <p className="hint">Side 1 ({size === 1 ? 'one player' : 'two players'})</p>
          {pick(sideA, setSideA, sideB)}
          <p className="hint">Side 2</p>
          {pick(sideB, setSideB, sideA)}
          <button className="btn btn-primary full" disabled={busy} onClick={addMatch}>
            Add match
          </button>
        </section>
      )}

      {!tournament && !ryder && details}

      {settings.season === 'points' && (
        <section className="card">
          <h3>Round type</h3>
          <Seg
            value={event.tier}
            options={[
              ['regular', 'Regular round'],
              ['major', `Major (${settings.majorMultiplier}× points)`],
            ]}
            onChange={(tier) => act(() => updateEvent(event.id, { tier }))}
          />
        </section>
      )}

      {waiting > 0 && (
        <p className="hint center">
          {waiting} invited player{waiting === 1 ? ' hasn’t' : 's haven’t'} joined yet, so they can&apos;t be paired or scored.
        </p>
      )}
      <RsvpList event={event} members={members} />
      <PairingsEditor
        data={data}
        event={event}
        computed={computed}
        playable={playable}
        roundFormat={roundFormat}
        busy={busy}
        setError={setError}
        teeTimesOnly={ryder}
        onSave={save}
      />

      <SideGamesEditor
        key={event.id}
        event={event}
        members={members}
        payouts={settings.scoring !== 'match'}
        busy={busy}
        onSave={(sideGames) => act(() => updateEvent(event.id, { sideGames }))}
      />

      <section className="card">
        <h3>Handicaps this round</h3>
        <ul className="lines">
          {members.map((m) => (
            <li key={m.id}>
              {m.name}: index {formatIndex(computed.indexes[event.id]?.[m.id] ?? m.index ?? 0)}, plays off{' '}
              {computed.results[event.id].players[m.id].playing}
            </li>
          ))}
        </ul>
      </section>

      {error && (
        <div className="card error-box" role="alert" ref={errorBox}>
          {error}
        </div>
      )}
      <section className="card stack">
        {event.status === 'final' ? (
          <button className="btn btn-ghost btn-xl" disabled={busy} onClick={() => act(() => updateEvent(event.id, { status: 'scheduled' }))}>
            Reopen round
          </button>
        ) : (
          <button
            className={`btn ${Object.keys(data.scores[event.id] ?? {}).length ? 'btn-primary' : 'btn-ghost outline'} btn-xl`}
            disabled={busy}
            onClick={() =>
              confirm('Mark this round final? It will count in the standings and members can no longer change scores.') &&
              act(() => updateEvent(event.id, { status: 'final' }))
            }
          >
            Mark round final
          </button>
        )}
        <button
          className="btn btn-ghost full danger"
          disabled={busy}
          onClick={async () => {
            if (!confirm(`Delete ${event.name} and all its scores? This cannot be undone.`)) return;
            setBusy(true);
            try {
              await deleteEvent(event.id);
              await reload();
              onDeleted();
            } catch (e) {
              setError(e.message);
              setBusy(false);
            }
          }}
        >
          Delete round
        </button>
      </section>
    </>
  );
}

// The round's name and day, and (tournaments and Ryder Cups) its course,
// which can change until scores are in.
function RoundDetails({ event, busy, onSave, showCourse = false, canMove = false, scoredNames = [] }) {
  const [name, setName] = useState(event.name);
  const [date, setDate] = useState(event.date ?? '');
  const [pick, setPick] = useState(null); // a new course: { course, teeIdx, notes }
  const [moving, setMoving] = useState(false);
  const [error, setError] = useState('');
  const changed = name.trim() !== event.name || (date || null) !== (event.date || null) || !!pick?.course;
  async function save() {
    const problem = pick?.course ? pickProblem(pick) : null;
    if (problem) return setError(problem);
    if (pick?.course) await saveCourse(cleanCourse(pick.course)).catch(() => {});
    await onSave({ name: name.trim(), date, ...(pick?.course ? courseChange(event, pick) : {}) });
  }
  return (
    <section className="card">
      <h3>Round details</h3>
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
      {showCourse && !moving && (
        <p className="course-picked">
          <span>
            <strong>{event.course.name}</strong>
            <span className="muted"> · {event.course.tee?.name} tees</span>
          </span>
          {canMove && !scoredNames.length && (
            <button className="link small-link" onClick={() => setMoving(true)}>
              Change
            </button>
          )}
        </p>
      )}
      {showCourse && canMove && scoredNames.length > 0 && (
        <p className="hint">
          The course can't change once scores are in. Scores so far: {scoredNames.slice(0, 4).join(', ')}
          {scoredNames.length > 4 ? ` and ${scoredNames.length - 4} more` : ''}. Clear them first (Enter scores → ⋯ → Clear hole), then Change shows here.
        </p>
      )}
      {moving && (
        <>
          <p className="field-h">New course and tees</p>
          <CoursePicker
            compact
            course={pick?.course ?? null}
            teeIdx={pick?.teeIdx ?? 0}
            notes={pick?.notes ?? []}
            onChange={(p) => {
              setPick(p);
              setError('');
            }}
          />
          <button
            className="text-btn"
            onClick={() => {
              setMoving(false);
              setPick(null);
              setError('');
            }}
          >
            Keep {event.course.name}
          </button>
        </>
      )}
      {error && <p className="search-error">{error}</p>}
      {changed && (
        <button className="btn btn-primary full" disabled={busy || !name.trim()} onClick={save}>
          Save details
        </button>
      )}
    </section>
  );
}

// A Ryder Cup round's format, saved as it's changed.
function RyderRoundFormat({ event, busy, save }) {
  const [value, setValue] = useState(() => eventFormat(event));
  const [error, setError] = useState('');
  return (
    <section className="card">
      <h3>Format</h3>
      <RoundFormatFields
        value={value}
        n={event.course.holes.length}
        disabled={busy}
        onChange={(next) => {
          const { patch, problem } = formatChange(event, next);
          setError(problem ?? '');
          if (problem) return;
          setValue(next);
          save(patch).then((ok) => !ok && setValue(value));
        }}
      />
      {error && <p className="search-error">{error}</p>}
    </section>
  );
}

// Commissioner: who answered "I'm in" / "Can't make it" for this round
// (from the home-screen prompt; supabase/invites.sql).
function RsvpList({ event, members }) {
  const rsvp = event.rsvp ?? {};
  const grouped = new Set((event.groups ?? []).flat());
  if (!Object.keys(rsvp).length && !grouped.size) return null;
  const nameOf = (id) => members.find((m) => m.id === id)?.name ?? '?';
  const yes = Object.keys(rsvp).filter((id) => rsvp[id] === true);
  const no = Object.keys(rsvp).filter((id) => rsvp[id] === false);
  const waiting = [...grouped].filter((id) => rsvp[id] === undefined && members.find((m) => m.id === id)?.userId);
  return (
    <section className="card rsvp">
      <h3>Who’s playing</h3>
      <p>
        <strong>In:</strong> {yes.length ? yes.map(nameOf).join(', ') : '–'}
      </p>
      <p>
        <strong>Can’t make it:</strong> {no.length ? no.map(nameOf).join(', ') : '–'}
      </p>
      {waiting.length > 0 && (
        <p className="muted">
          <strong>No answer yet:</strong> {waiting.map(nameOf).join(', ')}
        </p>
      )}
      <p className="hint">Players answer from the home screen once they’re in a group for this round.</p>
    </section>
  );
}
