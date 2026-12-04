import { useEffect, useMemo, useState } from 'react';
import { computeFoursomeGames, groupKey, holeChoices, newSet, normalizeSet, setsForGroup, teamBallHoles } from '../lib/league/foursomeGames.js';
import { loadEventGames, saveGroupGames } from '../lib/leagueApi.js';
import { GAME_INFO } from '../lib/roundSetup.js';
import GamePicker from './GamePicker.jsx';
import { GameBreakdown, MyResult, Payments, Totals } from './MoneyView.jsx';
import { gameTitle } from './gameSummary.js';
import { ActionButton, PageTitle, SectionHead, StateNote } from './ui.jsx';
import { AddToTab } from './RunningTabs.jsx';
import { tabLabel, tabRows } from '../lib/tab.js';

const holesText = (s, n) => (s.from === 1 && s.to === n ? `All ${n} holes` : `Holes ${s.from}–${s.to}`);

// Side games in a league/tournament round, played off everyone's scores
// (lib/league/foursomeGames.js). A foursome sets them up and can include any
// player in the round; anyone in that foursome can change them. Other
// groups' games that include one of us show here too (theirs to change).
// The leaderboard isn't affected.
// players: my foursome [{ id, name, index }] in score-entry order; field:
// everyone in the round (incl. my foursome); scores: { id: gross[] } for the
// field; indexes / handicap: this round's. readOnly: a final round's Results
// (the money and the running tab, nothing to edit; nothing if no games).
export default function FoursomeGames({ event, players, field = players, scores, indexes, handicap, stableford = null, meId, readOnly = false }) {
  const n = event.course.holes.length;
  const myIds = useMemo(() => players.map((p) => p.id), [players]);
  const key = groupKey(myIds);
  const [rows, setRows] = useState(null); // every group's saved sets
  const sets = rows === null ? null : (rows.find((r) => r.group_key === key)?.sets ?? []);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null); // a set being added or changed
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    loadEventGames(event.id)
      .then((r) => live && setRows(r))
      .catch((e) => {
        if (!live) return;
        setError(e.message);
        setRows([]);
      });
    return () => {
      live = false;
    };
  }, [event.id, key]);

  // My foursome first, then everyone else in the round.
  const everyone = useMemo(() => [...players, ...field.filter((p) => !myIds.includes(p.id))], [players, field, myIds]);
  const visible = useMemo(() => setsForGroup(rows ?? [], myIds), [rows, myIds]);
  const result = useMemo(
    () => computeFoursomeGames({ event, members: everyone, scores, indexes, handicap, sets: visible.map((x) => x.set) }),
    [event, everyone, scores, indexes, handicap, visible],
  );
  const inMoney = everyone.filter((p) => result.involved.includes(p.id));
  const nameOf = (id) => everyone.find((p) => p.id === id)?.name ?? '?';
  const allDone = result.sets.length > 0 && result.sets.every((x) => x.computed.finished);
  const settled = allDone || event.status === 'final'; // final: whatever was scored counts

  const persist = async (next) => {
    setBusy(true);
    setError('');
    try {
      await saveGroupGames(event.id, key, next);
      setRows((rs) => [...(rs ?? []).filter((r) => r.group_key !== key), { group_key: key, sets: next }]);
      setEditing(null);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  if (editing) {
    return (
      <SetEditor
        event={event}
        players={players}
        others={everyone.filter((p) => !myIds.includes(p.id))}
        set={editing}
        busy={busy}
        error={error}
        onCancel={() => setEditing(null)}
        onSave={(set) => persist([...(sets ?? []).filter((x) => x.id !== set.id), set])}
        onDelete={(sets ?? []).some((x) => x.id === editing.id) ? () => persist(sets.filter((x) => x.id !== editing.id)) : null}
      />
    );
  }

  const me = inMoney.find((p) => p.userId && p.userId === meId);
  const several = result.sets.length > 1;
  const left = result.sets.filter((x) => !x.computed.finished).length;
  if (readOnly && !visible.length) return null;

  return (
    <section className="money">
      {error && (
        <div className="card warn-box" role="alert">
          {error}
        </div>
      )}
      {sets === null && <StateNote kind="loading" title="Loading side games…" />}
      {result.sets.length > 0 && (
        <>
          {readOnly ? (
            <SectionHead sub={allDone ? null : 'Not every hole was scored'}>Your side games</SectionHead>
          ) : (
            <PageTitle
              sub={
                <>
                  {allDone ? 'Side games complete' : settled ? 'Round final · not every hole was scored' : `In progress · ${left} of ${result.sets.length} set${result.sets.length === 1 ? '' : 's'} still being played`}
                  <br />
                  {event.course.name}
                </>
              }
            >
              {settled ? 'Settle up' : 'Money so far'}
            </PageTitle>
          )}
          {me && (
            <MyResult
              name={me.name}
              cents={result.totals[me.id]}
              final={settled}
              parts={result.sets.flatMap((x) =>
                x.set.players.includes(me.id)
                  ? x.computed.games.map((g) => ({ label: `${gameTitle(g.game)}${several ? ` (${x.set.from}–${x.set.to})` : ''}`, cents: g.balances[me.id] }))
                  : [],
              )}
            />
          )}
          <Totals players={inMoney} totals={result.totals} />
          <SectionHead sub={allDone ? 'Final settlement' : settled ? 'From the holes that were scored' : 'If the round stopped now'}>Who pays whom</SectionHead>
          <Payments players={inMoney} payments={result.payments} />
          <p className="hint">Fewest payments to square everyone up. Scribble never holds or moves money.</p>
        </>
      )}
      {/* Running tab: each set goes on once (sets can be shared by two foursomes). */}
      {settled && (
        <AddToTab
          early={!allDone}
          me={meId}
          items={result.sets.map((x) => ({
            source: `set:${event.id}:${x.set.id}`,
            label: tabLabel([event.name || 'Round', event.course.name], x.computed.holesComplete, x.set.to - x.set.from + 1),
            rows: tabRows(x.computed.payments, everyone),
          }))}
        />
      )}

      {visible.map(({ set: raw, own, owner }) => {
        const set = normalizeSet(raw, n, everyone.map((p) => p.id));
        const ran = result.sets.find((x) => x.set.id === set.id);
        const names = everyone.filter((p) => set.players.includes(p.id)).map((p) => p.name);
        const sameAsUs = names.length === players.length && players.every((p) => set.players.includes(p.id));
        const games = Object.keys(GAME_INFO).filter((t) => set.settings[t]?.on);
        return (
          <section key={set.id}>
            <SectionHead
              sub={[
                ran && `${ran.computed.holesComplete} of ${set.to - set.from + 1} holes scored`,
                !sameAsUs && names.join(', '),
                !own && `set up by ${owner.split(',').map(nameOf).map((x) => x.split(' ')[0]).join(', ')}`,
              ]
                .filter(Boolean)
                .join(' · ')}
              action={
                own &&
                !readOnly && (
                  <button className="text-btn" onClick={() => setEditing(structuredClone(set))} aria-label={`Edit side games on ${holesText(set, n).toLowerCase()}`}>
                    Edit
                  </button>
                )
              }
            >
              {visible.length > 1 || set.from !== 1 || set.to !== n ? holesText(set, n) : 'Game breakdown'}
            </SectionHead>
            {ran ? (
              <GameBreakdown round={ran.round} computed={ran.computed} meId={me && set.players.includes(me.id) ? me.id : null} />
            ) : (
              <p className="hint">{games.map((t) => GAME_INFO[t].name).join(', ') || 'No games on'}</p>
            )}
          </section>
        );
      })}

      {visible.length === 0 && sets !== null && (
        <PageTitle sub="Skins on the back nine, a Nassau on all 18, Wolf after the scramble: each set of games can cover different holes and players. They’re played off everyone’s scores and don’t change the leaderboard.">
          Side games
        </PageTitle>
      )}
      {sets !== null && !readOnly && (
        <ActionButton tone={visible.length ? 'outline' : 'pine'} onClick={() => setEditing(newSet(players, n, null, stableford))}>
          {visible.length ? 'Add more side games' : 'Add side games'}
        </ActionButton>
      )}
    </section>
  );
}

// Add or change one set of games: which holes, who's in, which games.
function SetEditor({ event, players, others = [], set: initial, busy, error, onCancel, onSave, onDelete }) {
  const n = event.course.holes.length;
  const [set, setSet] = useState(() => normalizeSet(initial, n));
  const choices = holeChoices(event);
  const all = [...players, ...others];
  const inPlayers = all.filter((p) => set.players.includes(p.id));
  const count = set.to - set.from + 1;
  const shared = teamBallHoles(event, set.from, set.to);
  const setSettings = (fn) => setSet((s) => ({ ...s, settings: typeof fn === 'function' ? fn(s.settings) : fn }));
  const toggle = (id) =>
    setSet((s) => ({ ...s, players: s.players.includes(id) ? s.players.filter((x) => x !== id) : all.map((p) => p.id).filter((x) => x === id || s.players.includes(x)) }));
  const anyOn = Object.keys(GAME_INFO).some((t) => set.settings[t]?.on);
  return (
    <section className="foursome-games">
      <SectionHead
        action={
          <button className="text-btn" onClick={onCancel}>
            Cancel
          </button>
        }
      >
        {onDelete ? 'Edit side games' : 'New side games'}
      </SectionHead>

      <section className="card">
        <h3>Which holes?</h3>
        <div className="chips">
          {choices.map((c) => (
            <button
              key={`${c.from}-${c.to}`}
              className={`chip ${set.from === c.from && set.to === c.to ? 'on' : ''}`}
              onClick={() => setSet((s) => ({ ...s, from: c.from, to: c.to }))}
            >
              {c.label}
            </button>
          ))}
        </div>
        <div className="row2">
          <label className="field">
            <span>From hole</span>
            <select value={set.from} onChange={(e) => setSet((s) => ({ ...s, from: Number(e.target.value), to: Math.max(s.to, Number(e.target.value)) }))}>
              {Array.from({ length: n }, (_, i) => i + 1).map((h) => (
                <option key={h} value={h}>
                  {h}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>To hole</span>
            <select value={set.to} onChange={(e) => setSet((s) => ({ ...s, to: Number(e.target.value) }))}>
              {Array.from({ length: n - set.from + 1 }, (_, i) => set.from + i).map((h) => (
                <option key={h} value={h}>
                  {h}
                </option>
              ))}
            </select>
          </label>
        </div>
        {shared.length > 0 && (
          <p className="hint fg-warn">
            Holes {shared[0]}–{shared[shared.length - 1]} are a one-ball format (partners share a score), so games between
            teammates there are a wash. Team games (2 vs 2) still work.
          </p>
        )}
      </section>

      <section className="card">
        <h3>Who’s in?</h3>
        <div className="chips">
          {players.map((p) => (
            <button key={p.id} className={`chip ${set.players.includes(p.id) ? 'on' : ''}`} onClick={() => toggle(p.id)}>
              {p.name}
            </button>
          ))}
        </div>
        {others.length > 0 && (
          <>
            <p className="muted small fg-others">Anyone else playing this round</p>
            <div className="chips">
              {others.map((p) => (
                <button key={p.id} className={`chip ${set.players.includes(p.id) ? 'on' : ''}`} onClick={() => toggle(p.id)}>
                  {p.name}
                </button>
              ))}
            </div>
          </>
        )}
        {inPlayers.length < 2 && <p className="search-error">Pick at least 2 players.</p>}
      </section>

      <GamePicker settings={set.settings} setSettings={setSettings} players={inPlayers} holeCount={count} allowSplit={false} />

      {error && <div className="card error-box">{error}</div>}
      <ActionButton disabled={busy || inPlayers.length < 2 || !anyOn} onClick={() => onSave(set)}>
        {busy ? 'Saving…' : !anyOn ? 'Turn on a game' : 'Save side games'}
      </ActionButton>
      {onDelete && (
        <button className="btn btn-ghost full" disabled={busy} onClick={() => confirm('Remove these side games?') && onDelete()}>
          Remove these side games
        </button>
      )}
    </section>
  );
}
