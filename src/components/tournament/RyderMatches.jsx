import { useState } from 'react';
import { updateEvent } from '../../lib/leagueApi.js';
import { MATCH_FORMATS } from '../../lib/league/event.js';
import { foursomesForMatches, matchProblem, sideSize, singlesPartner, splitMatchups, swapSingles } from '../../lib/league/ryder.js';
import { eventFormat } from '../../lib/league/tournamentSetup.js';

// A Ryder Cup round's matches. The foursomes come from them.
export default function RyderMatches({ data, sides, event, reload }) {
  const [a, setA] = useState([]);
  const [b, setB] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const { format: kind, split: segs } = eventFormat(event);
  const split = kind === 'split' ? segs : null;
  const format = split ? event.matchFormat : kind;
  const n = split ? 2 : sideSize(format);
  const name = (id) => data.members.find((m) => m.id === id)?.name ?? '?';
  const teamOf = (id) => data.members.find((m) => m.id === id)?.team;
  const used = new Set(event.matchups.flatMap((mu) => mu.sides.flat()));
  const team = (side) => data.members.filter((m) => m.active !== false && m.team === side && !used.has(m.id));
  const groups = foursomesForMatches(event.matchups);
  const foursomeOf = (mu) => groups.findIndex((g) => mu.sides.flat().every((id) => g.includes(id))) + 1;

  async function saveMatches(matchups) {
    setBusy(true);
    setError('');
    try {
      await updateEvent(event.id, { matchups, groups: foursomesForMatches(matchups), matchFormat: format, matchPoints: event.matchPoints ?? 1 });
      await reload();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function addMatch() {
    const problem = matchProblem({ a, b, format: split ? 'fourball' : format, sides, teamOf, used });
    if (problem) return setError(problem);
    if (split) {
      const set = Math.max(0, ...event.matchups.map((mu) => mu.set ?? 0)) + 1;
      await saveMatches([...event.matchups, ...splitMatchups(a, b, split, set)]);
    } else await saveMatches([...event.matchups, { sides: [a, b], format }]);
    setA([]);
    setB([]);
  }

  const moveMatch = (i, d) => {
    const list = [...event.matchups];
    const [m] = list.splice(i, 1);
    list.splice(i + d, 0, m);
    saveMatches(list);
  };

  const pickList = (side, sel, setSel) => (
    <div className="ryder-pick">
      <p className="ps-h">{side}</p>
      <div className="chips">
        {team(side).map((m) => (
          <button
            key={m.id}
            className={`chip ${sel.includes(m.id) ? 'on' : ''}`}
            onClick={() => setSel((s) => (s.includes(m.id) ? s.filter((x) => x !== m.id) : s.length < n ? [...s, m.id] : n === 1 ? [m.id] : s))}
          >
            {m.name}
          </button>
        ))}
        {team(side).length === 0 && <span className="muted small">{data.members.some((x) => x.team === side) ? 'Everyone has a match.' : 'No players on this team yet. Add them under Teams.'}</span>}
      </div>
    </div>
  );

  return (
    <>
      <section className="card">
        <h3>Set the matches</h3>
        <p className="hint">
          {split
            ? 'Pick 2 players from each team. They play the whole round as one foursome; each stretch of holes is its own match and point (singles: first vs first, second vs second).'
            : n === 2
            ? `Pick 2 players from each team for each match. Each match plays as its own foursome.`
            : `Set the singles matches one at a time. Matches 1 and 2 play together as a foursome, then 3 and 4, and so on.`}
        </p>
        {pickList(sides[0], a, setA)}
        <p className="vs-label">vs</p>
        {pickList(sides[1], b, setB)}
        <button className="btn btn-primary full" disabled={busy || a.length !== n || b.length !== n} onClick={addMatch}>
          {split ? `Add foursome ${new Set(event.matchups.map((mu) => mu.set)).size + 1}` : `Add match ${event.matchups.length + 1}`}
        </button>
        {error && <p className="search-error">{error}</p>}
      </section>
      <section className="card">
        <h3>Matches</h3>
        {event.matchups.length === 0 && <p className="muted">No matches yet.</p>}
        {split ? (
          <SplitMatchList matchups={event.matchups} name={name} busy={busy} onSave={saveMatches} />
        ) : (
        <ol className="ryder-matches">
          {event.matchups.map((mu, i) => (
            <li key={i}>
              <span className="ryder-match-names">
                <strong>{mu.sides[0].map(name).join(' & ')}</strong> <em>vs</em> <strong>{mu.sides[1].map(name).join(' & ')}</strong>
                <span className="muted small"> · Foursome {foursomeOf(mu)}</span>
              </span>
              <span className="ryder-match-actions">
                {singlesPartner(event.matchups, i) === i + 1 && (
                  <button
                    className="btn btn-ghost btn-small"
                    disabled={busy}
                    onClick={() => {
                      const next = event.matchups[i + 1];
                      const [a1, b1, a2, b2] = [mu.sides[0][0], mu.sides[1][0], next.sides[0][0], next.sides[1][0]].map(name);
                      if (confirm(`Swap opponents?\n\n${a1} vs ${b2}\n${a2} vs ${b1}\n\nScores already entered stay; both matches are scored again from hole 1.`))
                        saveMatches(swapSingles(event.matchups, i));
                    }}
                    aria-label={`Swap opponents in foursome ${foursomeOf(mu)}`}
                    title="Swap opponents with the next match"
                  >
                    ⇄
                  </button>
                )}
                <button className="btn btn-ghost btn-small" disabled={busy || i === 0} onClick={() => moveMatch(i, -1)} aria-label="Move up">
                  ↑
                </button>
                <button className="btn btn-ghost btn-small" disabled={busy || i === event.matchups.length - 1} onClick={() => moveMatch(i, 1)} aria-label="Move down">
                  ↓
                </button>
                <button className="btn btn-ghost btn-small" disabled={busy} onClick={() => saveMatches(event.matchups.filter((_, j) => j !== i))} aria-label="Remove match">
                  ✕
                </button>
              </span>
            </li>
          ))}
        </ol>
        )}
      </section>
    </>
  );
}

// A split round's foursomes: each pair vs pair with its stretches; swap who
// plays whom in singles, or remove the foursome.
function SplitMatchList({ matchups, name, busy, onSave }) {
  const sets = [...new Set(matchups.map((mu) => mu.set))];
  const swap = (set) => {
    const singles = matchups.filter((mu) => mu.set === set && mu.format === 'singles');
    const byHoles = new Map();
    for (const mu of singles) {
      const k = mu.holes.join('-');
      if (!byHoles.has(k)) byHoles.set(k, []);
      byHoles.get(k).push(mu);
    }
    const swapped = new Map();
    for (const pair of byHoles.values()) {
      if (pair.length !== 2) continue;
      swapped.set(pair[0], { ...pair[0], sides: [pair[0].sides[0], pair[1].sides[1]] });
      swapped.set(pair[1], { ...pair[1], sides: [pair[1].sides[0], pair[0].sides[1]] });
    }
    onSave(matchups.map((mu) => swapped.get(mu) ?? mu));
  };
  return (
    <ol className="ryder-matches split-list">
      {sets.map((set, k) => {
        const mine = matchups.filter((mu) => mu.set === set);
        const team = mine.find((mu) => mu.sides[0].length === 2) ?? mine[0];
        const hasSingles = mine.some((mu) => mu.format === 'singles');
        return (
          <li key={set}>
            <span className="ryder-match-names">
              <strong>{team.sides[0].map(name).join(' & ')}</strong> <em>vs</em> <strong>{team.sides[1].map(name).join(' & ')}</strong>
              <span className="muted small"> · Foursome {k + 1}</span>
              <span className="split-sub">
                {mine.map((mu, j) => (
                  <span key={j}>
                    Holes {mu.holes[0]}–{mu.holes[1]} {MATCH_FORMATS[mu.format].short}
                    {mu.format === 'singles' ? `: ${name(mu.sides[0][0])} vs ${name(mu.sides[1][0])}` : ''}
                  </span>
                ))}
              </span>
            </span>
            <span className="ryder-match-actions">
              {hasSingles && (
                <button className="btn btn-ghost btn-small" disabled={busy} onClick={() => swap(set)} aria-label="Swap singles pairings">
                  ⇄
                </button>
              )}
              <button className="btn btn-ghost btn-small" disabled={busy} onClick={() => onSave(matchups.filter((mu) => mu.set !== set))} aria-label="Remove foursome">
                ✕
              </button>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
