import PlayerSearch from '../PlayerSearch.jsx';
import { formatIndex } from '../../lib/roundSetup.js';
import { PageTitle, SectionHead, YouChip } from '../ui.jsx';
import { PickerRow } from '../controls.jsx';

// Step 2: who's playing (row 1 is you; everyone else is a Scribble member),
// and the foursomes when there are 5 or more.
export default function PlayersStep({ players, setPlayers, named, maxPlayers, setCount, addPlayer, meId, recent, groups, setGroupOf, invite }) {
  const patch = (i, change) => setPlayers((ps) => ps.map((p, j) => (j === i ? { ...p, ...change } : p)));
  const typed = players.filter((p) => !p.me && p.name.trim() && !p.userId).map((p) => p.name.trim());
  return (
    <>
      <PageTitle stop={false}>Who’s playing?</PageTitle>
      <PickerRow label="Players" value={players.length} onChange={setCount} options={Array.from({ length: maxPlayers }, (_, i) => [i + 1, String(i + 1)])} />
      <div className="players-head" aria-hidden="true">
        <span>Name</span>
        <span>Index</span>
      </div>
      {players.map((p, i) => (
        <div className="player-row" key={p.id}>
          {p.me ? (
            <div className="grow me-row" aria-label="You">
              <strong>{p.name || 'You'}</strong> <YouChip />
            </div>
          ) : (
            <PlayerSearch
              value={p.name}
              placeholder={`Player ${i + 1}`}
              ariaLabel={`Player ${i + 1} name`}
              meId={meId}
              recent={recent}
              exclude={players.flatMap((x) => [x.savedId && `saved:${x.savedId}`, x.userId && `user:${x.userId}`]).filter(Boolean)}
              onChange={(name) => patch(i, { name, savedId: null, userId: null })} // editing by hand unlinks the picked golfer
              onPick={(g) =>
                patch(i, {
                  name: g.name,
                  ...(g.index == null ? {} : { indexText: formatIndex(g.index) }),
                  savedId: g.savedId,
                  userId: g.userId,
                  username: g.username ?? '',
                  avatarUrl: g.avatarUrl ?? null,
                })
              }
            />
          )}
          <input className="index-input" inputMode="decimal" value={p.indexText} placeholder="0" onChange={(e) => patch(i, { indexText: e.target.value })} aria-label={`${named[i].name} handicap index`} />
          {players.length > 1 && !p.me ? (
            <button className="row-x" onClick={() => setPlayers((ps) => ps.filter((_, j) => j !== i))} aria-label={`Remove ${named[i].name}`}>
              ✕
            </button>
          ) : (
            <span className="row-x" />
          )}
        </div>
      ))}
      {typed.length > 0 && <p className="search-error">{typed.join(', ')}: pick from the list. Only Scribble members can play.</p>}
      {players.length < maxPlayers && (
        <button className="btn outline full" onClick={addPlayer}>
          + Add player
        </button>
      )}
      <p className="hint">Everyone needs a Scribble account; their index fills in from their profile. Plus handicap? Type +2.1.</p>
      <button className="hm-join" onClick={invite}>
        Invite someone to Scribble
      </button>

      {players.length > 4 && (
        <section className="foursomes">
          <SectionHead sub="Each group keeps its own score on its own phone. Up to 4 per group.">Foursomes</SectionHead>
          {groups.map((g, gi) => (
            <div key={gi} className="foursome">
              <h3>
                Group {gi + 1} <span className="muted">· {g.length} player{g.length === 1 ? '' : 's'}</span>
              </h3>
              {g.map((id) => {
                const p = named.find((x) => x.id === id);
                return (
                  <div key={id} className="foursome-row">
                    <span className="grow">
                      {p.name} {p.me && <YouChip />}
                    </span>
                    <select
                      value={gi}
                      aria-label={`${p.name}'s group`}
                      onChange={(e) => {
                        // Save everyone's group as shown (no gaps), with this player moved.
                        const next = {};
                        groups.forEach((x, i) => x.forEach((pid) => (next[pid] = i)));
                        next[id] = Number(e.target.value);
                        setGroupOf(next);
                      }}
                    >
                      {Array.from({ length: groups.length + 1 }, (_, n) => (
                        <option key={n} value={n}>
                          {n < groups.length ? `Group ${n + 1}` : 'New group'}
                        </option>
                      ))}
                    </select>
                  </div>
                );
              })}
            </div>
          ))}
          <p className="hint">Side games can include everyone. Want a leaderboard and payouts, or more than 8 players? Create a one-day tournament from the Golf tab.</p>
        </section>
      )}
    </>
  );
}
