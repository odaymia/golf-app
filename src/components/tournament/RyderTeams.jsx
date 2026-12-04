import { useState } from 'react';
import { setTeam, updateLeague } from '../../lib/leagueApi.js';
import { TEAM_COLORS } from '../../lib/league/teamColors.js';
import AddMembers from '../AddMembers.jsx';
import TeamColorPicker from '../TeamColorPicker.jsx';

// Ryder Cup: who's on each team, and the teams' colors. next: what comes after.
export default function RyderTeams({ data, settings, me, reload, next }) {
  const { sides, sideColors: colors } = settings;
  const players = data.members.filter((m) => m.active !== false);
  const onTeams = sides.map((s) => players.filter((m) => m.team === s));
  const [adding, setAdding] = useState(null); // side name
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [coloring, setColoring] = useState(null); // side index
  const loose = players.filter((m) => !sides.includes(m.team));

  const move = (ids, team) => act(() => setTeam(ids, team));
  const pickColor = (i, k) =>
    act(() =>
      updateLeague(data.league.id, { settings: { ...data.league.settings, sideColors: colors.map((x, j) => (j === i ? k : x)) } }),
    );
  async function act(fn) {
    setBusy(true);
    setError('');
    try {
      await fn();
      await reload();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <p className="hint">Pick who plays for each team. Only Scribble members can play.</p>
      <div className="ryder-teams">
        {sides.map((side, i) => (
          <section key={side} className={`card ryder-team side-${i}`}>
            <div className="pro-card-head">
              <h3>
                {side} <span className="muted">({onTeams[i].length})</span>
              </h3>
              <button className="team-color-btn" aria-expanded={coloring === i} aria-label={`${side} color: ${TEAM_COLORS[colors[i]].label}. Change`} onClick={() => setColoring(coloring === i ? null : i)}>
                <i style={{ background: TEAM_COLORS[colors[i]].hex }} />
                {coloring === i ? 'Done' : 'Change color'}
              </button>
            </div>
            {coloring === i && <TeamColorPicker team={side} value={colors[i]} taken={colors[1 - i]} disabled={busy} onChange={(k) => pickColor(i, k)} />}
            {onTeams[i].length === 0 && <p className="muted small">No players yet.</p>}
            <ul className="lines">
              {onTeams[i].map((m) => (
                <li key={m.id} className="match-line">
                  <span>{m.name}</span>
                  <span>
                    <button className="btn btn-ghost btn-small" disabled={busy} onClick={() => move([m.id], sides[1 - i])} aria-label={`Move ${m.name} to ${sides[1 - i]}`}>
                      ⇄
                    </button>
                    <button className="btn btn-ghost btn-small" disabled={busy} onClick={() => move([m.id], '')} aria-label={`Take ${m.name} off ${side}`}>
                      ✕
                    </button>
                  </span>
                </li>
              ))}
            </ul>
            {adding === side ? (
              <AddMembers
                league={data.league}
                members={data.members}
                meId={me?.userId}
                team={side}
                title={`Add to ${side}`}
                onClose={() => setAdding(null)}
                onAdded={() => reload()}
              />
            ) : (
              <button className="btn btn-ghost outline full" onClick={() => setAdding(side)}>
                + Add players to {side}
              </button>
            )}
          </section>
        ))}
      </div>
      {loose.length > 0 && (
        <section className="card">
          <h3>Not on a team yet</h3>
          <ul className="lines">
            {loose.map((m) => (
              <li key={m.id} className="match-line">
                <span>{m.name}</span>
                <span className="team-buttons">
                  {sides.map((s) => (
                    <button key={s} className="btn btn-ghost btn-small outline" disabled={busy} onClick={() => move([m.id], s)}>
                      {s}
                    </button>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {error && <div className="card error-box">{error}</div>}
      <button className="btn btn-primary btn-xl" disabled={!onTeams.every((t) => t.length)} onClick={next}>
        Next: the first round’s matches
      </button>
    </>
  );
}
