// Format settings shared by the league/tournament format page and the new
// tournament steps. s: the settings; set(patch) changes them.
import { ballsCounted, teamScoreHelp, teamScoreOptions } from '../lib/league/format.js';
import { Seg, Toggle } from './controls.jsx';
import TeamColorPicker from './TeamColorPicker.jsx';

const numberOrNull = (text) => {
  const n = Number(String(text).trim());
  return String(text).trim() === '' || !Number.isFinite(n) ? null : n;
};

// Ryder Cup: the two teams' names and colors.
export function SidesFields({ s, set }) {
  return (
    <div className="team-setup">
      {[0, 1].map((i) => (
        <div key={i}>
          <label className="field">
            <span>Team {i + 1}</span>
            <input value={s.sides[i]} onChange={(e) => set({ sides: s.sides.map((x, j) => (j === i ? e.target.value : x)) })} />
          </label>
          <TeamColorPicker
            team={s.sides[i].trim() || `Team ${i + 1}`}
            value={s.sideColors[i]}
            taken={s.sideColors[1 - i]}
            onChange={(k) => set({ sideColors: s.sideColors.map((x, j) => (j === i ? k : x)) })}
          />
        </div>
      ))}
    </div>
  );
}

export function TeamScoreField({ s, set, teamSize = s.teamSize }) {
  // "Best 3" on a team of 2 is both of them.
  const value = ballsCounted(s.teamScore, teamSize) === teamSize ? 'aggregate' : s.teamScore;
  return (
    <>
      <p className="hint">Team score on each hole</p>
      <Seg value={value} options={teamScoreOptions(teamSize)} onChange={(teamScore) => set({ teamScore })} />
      <p className="hint">{teamScoreHelp(value, teamSize)}</p>
    </>
  );
}

// Team formats: may teams name themselves when they sign up (and rename
// later), or does the organizer name them? Off = teams go by the players'
// first names until the organizer renames them.
export function TeamNamesField({ s, set }) {
  return (
    <>
      <Toggle label="Teams pick their own name" checked={s.teamNames !== false} onChange={(on) => set({ teamNames: on })} />
      <p className="hint">
        {s.teamNames !== false
          ? 'When a team signs up, they can type a team name and change it later.'
          : 'Teams go by their players’ first names (“Mike & Dave”). You can rename them under Players.'}
      </p>
    </>
  );
}

// Net scoring only.
export function HandicapFields({ s, set }) {
  const setH = (patch) => set({ handicap: { ...s.handicap, ...patch } });
  return (
    <>
      <p className="hint">Everyone plays off their own handicap index from their profile (GHIN once connected), with the allowance and cap below.</p>
      <div className="row2">
        <label className="field">
          <span>Allowance</span>
          <select value={s.handicap.allowance} onChange={(e) => setH({ allowance: Number(e.target.value) })}>
            {[100, 95, 90, 85, 80, 75].map((a) => (
              <option key={a} value={a}>
                {a}%
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Max handicap</span>
          <input inputMode="numeric" placeholder="No max" value={s.handicap.maxHandicap ?? ''} onChange={(e) => setH({ maxHandicap: numberOrNull(e.target.value) })} />
        </label>
      </div>
      {s.scoring === 'match' && <Toggle label="Strokes off the low player in each match" checked={s.handicap.offLow} onChange={(offLow) => setH({ offLow })} />}
    </>
  );
}
