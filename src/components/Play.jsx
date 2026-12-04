import { useEffect, useMemo, useState } from 'react';
import { computeRound } from '../lib/games/round.js';
import { segmentForHole } from '../lib/games/nassau.js';
import { teamBallAt } from '../lib/games/match.js';
import { wolfForHole } from '../lib/games/wolf.js';
import { cardTotals, pointsText, toParText } from '../lib/display.js';
import Settle from './Settle.jsx';
import EndRound from './EndRound.jsx';
import Scorecard from './Scorecard.jsx';
import { SPLIT_WORDS } from '../lib/roundSetup.js';
import { gameLines, nameMap, stretchLabel } from './gameSummary.js';
import MatchCard from './MatchCard.jsx';
import { HoleHead, HoleStrip, ScoreBox, ScoreHead, ScoreLine, ScorePad } from './ScoreEntryParts.jsx';
import { useScorePad } from './useScorePad.js';
import { AppHeader, SectionHead, StatusChip, TextTabs } from './ui.jsx';
import { myGroupIds, roundGroups } from '../lib/casualSync.js';
import { pendingCount, QUEUE_EVENT, trackLocal } from '../lib/casualRounds.js';
import { saveRound } from '../lib/storage.js';

const TABS = [
  ['score', 'Scores'],
  ['money', 'Money'],
  ['card', 'Card'],
];

// A casual round: Scores, Money and Card, one round behind all three.
// saveState: 'saving' | 'saved' | 'error' (this phone's storage, from App).
export default function Play({ round, setRound, meId, start = 'score', onTab = () => {}, onHome, saveState = 'saved', onRetry }) {
  const [tab, setTabState] = useState(start);
  const setTab = (t) => {
    setTabState(t);
    onTab(t);
    window.scrollTo(0, 0);
  };
  const computed = useMemo(() => computeRound(round), [round]);
  const hole = round.currentHole ?? 1;
  const last = round.course.holes.length;
  const update = (fn) => setRound((r) => fn(structuredClone(r)));
  const goTo = (n) =>
    update((r) => {
      r.currentHole = Math.min(last, Math.max(1, n));
      return r;
    });
  const final = round.status === 'final';
  const [ending, setEnding] = useState(false);
  async function endRound() {
    // Save before leaving: going home clears the round from state.
    const ended = { ...round, status: 'final' };
    await saveRound(ended);
    trackLocal(ended); // shared round: Final goes to every player's phone
    setRound(ended);
    setEnding(false);
    // From Scores or Card, show the settle-up. Already there: nothing left
    // to see, unless it ended early and can now go on the running tab.
    if (tab !== 'money') setTab('money');
    else if (computed.finished || !round.shared || !computed.payments.length) onHome();
  }

  return (
    <div className="screen play">
      <AppHeader
        back={{ label: 'Golf', onClick: onHome }}
        title="Casual round"
        action={
          final ? (
            <StatusChip tone="quiet">Final</StatusChip>
          ) : (
            <button className="text-btn" aria-haspopup="dialog" onClick={() => setEnding(true)}>
              End round
            </button>
          )
        }
      />
      <TextTabs tabs={TABS} value={tab} onChange={setTab} label="Round" />
      {saveState === 'error' && (
        <div className="card error-box" role="alert">
          Your last change isn’t saved on this phone yet. Keep the app open and try again.
          <button className="btn btn-ghost outline" onClick={onRetry}>
            Save again
          </button>
        </div>
      )}
      {tab === 'score' && (
        <Scores round={round} computed={computed} meId={meId} hole={hole} last={last} update={update} goTo={goTo} saveState={saveState} onMoney={() => setTab('money')} onEnd={() => setEnding(true)} />
      )}
      {tab === 'money' && (
        <Settle round={round} setRound={setRound} computed={computed} meId={meId} onScores={() => setTab('score')} onCard={() => setTab('card')} onEnd={() => setEnding(true)} onHome={onHome} />
      )}
      {tab === 'card' && (
        <Scorecard
          round={round}
          computed={computed}
          onPickHole={(n) => {
            goTo(n);
            setTab('score');
          }}
        />
      )}
      {ending && (
        <EndRound
          complete={computed.holesComplete}
          holes={last}
          finished={computed.finished}
          shared={round.shared}
          onEnd={endRound}
          onClose={() => setEnding(false)}
        />
      )}
    </div>
  );
}

function Scores({ round, computed, meId, hole, last, update, goTo, saveState, onMoney, onEnd }) {
  const canEnd = computed.finished && round.status !== 'final';
  const h = hole - 1;
  const holes = round.course.holes;
  const info = holes[h];
  const names = nameMap(round.players);
  // Shared rounds: I keep score only for my own foursome; the other groups
  // score on their phones (shown read-only). Side games count everyone.
  const mine = myGroupIds(round, meId);
  const myPlayers = round.players.filter((p) => mine.includes(p.id));
  const otherGroups = round.shared
    ? roundGroups(round)
        .map((ids, i) => ({ ids, n: i + 1 }))
        .filter((g) => !g.ids.some((id) => mine.includes(id)))
    : [];
  // Re-read the queue after each send so the note clears once it's gone.
  const [, setQueueTick] = useState(0);
  useEffect(() => {
    const on = () => setQueueTick((n) => n + 1);
    window.addEventListener(QUEUE_EVENT, on);
    return () => window.removeEventListener(QUEUE_EVENT, on);
  }, []);
  const pending = round.shared ? pendingCount(round.id) : 0;

  const at = (id, i = h) => round.scores[id][i] ?? null;
  // This hole's scores as they were when it opened, for Undo.
  const [snap, setSnap] = useState({ hole: null, values: {} });
  useEffect(() => {
    setSnap({ hole, values: Object.fromEntries(myPlayers.map((p) => [p.id, at(p.id)])) });
    setNote('');
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the hole changes
  }, [hole]);
  const changed = snap.hole === hole && Object.entries(snap.values).some(([id, v]) => at(id) !== v);
  const [note, setNote] = useState('');

  // One row per player, or per team on a one-ball hole of a split match
  // (scramble, alternate shot): the team's score goes on both partners' cards.
  const rowsFor = (players) => {
    const rows = [];
    for (const p of players) {
      if (rows.some((r) => r.ids.includes(p.id))) continue;
      const ball = teamBallAt(computed.games, p.id, h);
      const ids = ball ? ball.match.sides[ball.side] : [p.id];
      rows.push({ key: ids.join('+'), ids, name: ids.map((id) => names[id]).join(' & '), ball });
    }
    return rows;
  };
  const rows = rowsFor(myPlayers);
  const teamHole = rows.some((r) => r.ball);

  const setScore = (key, value) => {
    setNote('');
    update((r) => {
      for (const id of key.split('+')) r.scores[id][h] = value == null ? null : Math.max(1, Math.min(15, value));
      return r;
    });
  };
  const updateGame = (gameId, fn) =>
    update((r) => {
      r.games = r.games.map((g) => (g.id === gameId ? fn(g) : g));
      return r;
    });

  const pad = useScorePad(hole)(
    rows.map((r) => r.key),
    setScore,
    { hasScore: (key) => at(key.split('+')[0]) != null },
  );
  const active = rows.find((r) => r.key === pad.activeKey);
  const missing = rows.filter((r) => at(r.ids[0]) == null);
  const wolf = round.games.find((g) => g.type === 'wolf');
  const nassau = round.games.find((g) => g.type === 'nassau');
  // Stableford on: the last two columns are points, like league rounds.
  const stableford = computed.games.find((g) => g.game.type === 'stableford');

  const undo = () => {
    update((r) => {
      for (const [id, v] of Object.entries(snap.values)) r.scores[id][h] = v;
      return r;
    });
    pad.reset();
    setNote('');
  };
  const save = () => {
    if (hole === last) return canEnd ? onEnd() : onMoney();
    if (missing.length) {
      pad.focus(missing[0].key);
      return setNote(`${missing.map((p) => p.name).join(', ')} still ${missing.length === 1 ? 'needs' : 'need'} a score on hole ${hole}.`);
    }
    goTo(hole + 1);
  };

  const line = (p, readOnly = false) => {
    const g = at(p.id);
    const strokes = computed.strokes[p.id][h];
    const pts = stableford?.points[p.id];
    const started = pts?.some((x) => x != null);
    return (
      <ScoreLine
        key={p.id}
        name={p.name}
        // Off the low man, this is a game handicap, not their full one.
        meta={`${round.handicap?.offLow ? 'Gets' : 'Playing'} ${computed.playing[p.id]}`}
        active={!readOnly && p.id === pad.activeKey}
        box={<ScoreBox value={g} strokes={strokes} active={!readOnly && p.id === pad.activeKey} label={p.name} readOnly={readOnly} onClick={() => pad.focus(p.id)} />}
        net={pts ? pointsText(pts[h]) : g == null ? '–' : g - strokes}
        total={pts ? (started ? pointsText(pts.reduce((t, x) => t + (x ?? 0), 0)) : '–') : toParText(cardTotals(holes, round.scores[p.id]).grossToPar)}
        totalNote={started ? 'pts' : null}
      />
    );
  };

  // A team's one ball: gross and net, with the team's strokes.
  const teamLine = (r) => {
    const g = at(r.ids[0]);
    const { match, side } = r.ball;
    const strokes = match.teamStrokes[side][h];
    const on = r.key === pad.activeKey;
    return (
      <ScoreLine
        key={r.key}
        name={r.name}
        meta={`${SPLIT_WORDS[match.format]}: one team score`}
        active={on}
        box={<ScoreBox value={g} strokes={strokes} active={on} label={r.name} onClick={() => pad.focus(r.key)} />}
        net={g == null ? '–' : g - strokes}
        total="–"
      />
    );
  };

  const status =
    saveState === 'error' ? (
      <StatusChip tone="bad">Not saved</StatusChip>
    ) : saveState === 'saving' ? (
      <StatusChip>Saving…</StatusChip>
    ) : myPlayers.some((p) => at(p.id) != null) ? (
      <StatusChip tone={pending ? 'quiet' : 'good'}>{pending ? 'On this phone' : 'Saved'}</StatusChip>
    ) : null;

  return (
    <>
      <HoleHead hole={hole} count={last} info={info} tee={round.tee?.name} course={round.course.name} onGo={goTo} />
      <HoleStrip count={last} hole={hole} done={(i) => myPlayers.every((p) => at(p.id, i) != null)} onGo={goTo} />

      {wolf && <WolfPicks wolf={wolf} hole={hole} names={names} updateGame={updateGame} />}

      <ScoreHead name={teamHole ? 'Team' : 'Player'} note={stableford ? 'Round = Stableford points so far' : teamHole ? null : 'Round = gross to par'} second={stableford ? 'Points' : 'Net'} />
      {rows.map((r) => (r.ball ? teamLine(r) : line(round.players.find((p) => p.id === r.ids[0]))))}
      {stableford?.teamTotals && (
        <p className="hint">
          Stableford teams: <strong>{gameLines(stableford, round.players)[0].text}</strong>
        </p>
      )}

      {computed.games
        .filter((g) => g.game.type === 'match')
        .flatMap((g) => g.matchups)
        // A split match shows the stretch being played on this hole.
        .filter((m) => !m.range || (h >= m.range[0] && h <= m.range[1]))
        .map((m, i) => (
          <MatchCard key={i} names={m.sides.map((side) => side.map((id) => names[id]).join(' & '))} status={m.status} label={m.range ? stretchLabel(m) : null} compact />
        ))}
      {nassau && <PressPanel nassau={nassau} hole={hole} names={names} updateGame={updateGame} computed={computed} mine={mine} />}

      {otherGroups.map((g) => (
        <section key={g.n} className="other-group">
          <ScoreHead name={`Group ${g.n}`} second={stableford ? 'Points' : 'Net'} />
          {g.ids.map((id) => line(round.players.find((x) => x.id === id), true))}
        </section>
      ))}
      {otherGroups.length > 0 && <p className="hint">Each group keeps its own score on its own phone. Their scores show up here as they go.</p>}
      {pending > 0 && (
        <p className="hint sync-pending" role="status">
          Saved on this phone. {pending === 1 ? '1 change' : `${pending} changes`} will send when there's signal.
        </p>
      )}

      <ScorePad
        pad={pad}
        name={active?.name}
        hole={hole}
        par={round.course.holes[hole - 1].par}
        value={active ? at(active.ids[0]) : null}
        status={status}
        note={
          note ? (
            <p className="pad-note" role="alert">
              {note}
            </p>
          ) : wolf && !missing.length && !wolf.decisions[hole] ? (
            <p className="pad-note">No wolf pick on this hole yet.</p>
          ) : null
        }
        canUndo={changed}
        onUndo={undo}
        saveLabel={hole === last ? (canEnd ? 'End round' : computed.finished ? 'Settle up' : 'See the money') : missing.length || changed ? 'Save hole' : 'Next hole'}
        onSave={save}
      />
    </>
  );
}

function WolfPicks({ wolf, hole, names, updateGame }) {
  const leader = wolfForHole(wolf.order, hole);
  const current = wolf.decisions[hole];
  const options = [
    ...wolf.order.filter((id) => id !== leader).map((id) => ({ choice: { partner: id }, label: `With ${names[id]}`, on: current?.partner === id })),
    { choice: { lone: true }, label: `Lone ${wolf.loneMult}×`, on: !!current?.lone },
    { choice: { blind: true }, label: `Blind ${wolf.blindMult}×`, on: !!current?.blind },
  ];
  return (
    <section className="wolf">
      <p>
        <strong>{names[leader]}</strong> is the wolf
      </p>
      <div className="chips">
        {options.map((o) => (
          <button
            key={o.label}
            className={`chip ${o.on ? 'on' : ''}`}
            aria-pressed={o.on}
            onClick={() =>
              updateGame(wolf.id, (g) => {
                const decisions = { ...g.decisions };
                if (o.on) delete decisions[hole];
                else decisions[hole] = o.choice;
                return { ...g, decisions };
              })
            }
          >
            {o.label}
          </button>
        ))}
      </div>
    </section>
  );
}

function PressPanel({ nassau, hole, names, updateGame, computed, mine }) {
  const segment = segmentForHole(hole);
  const segStart = segment === 'front' ? 1 : 10;
  if (hole === segStart) return null; // a press on the first hole of a nine is just the main bet
  const result = computed.games.find((g) => g.game.id === nassau.id);
  // Presses only for matches my foursome is in.
  const matches = nassau.matchups.map(([a, b], mi) => ({ a, b, mi })).filter(({ a, b }) => [...a, ...b].some((id) => mine.includes(id)));
  if (!matches.length) return null;
  return (
    <section className="press">
      <SectionHead sub={`A new ${segment === 'front' ? 'front 9' : 'back 9'} match starting on hole ${hole}`}>Press</SectionHead>
      <div className="stack">
        {matches.map(({ a, b, mi }) => {
          const label = `${a.map((id) => names[id]).join(' & ')} vs ${b.map((id) => names[id]).join(' & ')}`;
          const exists = (nassau.presses ?? []).some((p) => p.matchup === mi && p.segment === segment && p.hole === hole);
          const autoHere = result?.matchups[mi].segments.find((s) => s.key === segment)?.bets.some((bet) => bet.auto && bet.hole === hole);
          return (
            <button
              key={mi}
              className={`option ${exists ? 'on' : ''}`}
              aria-pressed={exists}
              onClick={() =>
                updateGame(nassau.id, (g) => {
                  const presses = (g.presses ?? []).filter((p) => !(p.matchup === mi && p.segment === segment && p.hole === hole));
                  if (!exists) presses.push({ matchup: mi, segment, hole });
                  return { ...g, presses };
                })
              }
            >
              {exists ? '✓ Pressed: ' : 'Press: '}
              {label}
              {autoHere && <span className="muted"> · auto press already on</span>}
            </button>
          );
        })}
      </div>
    </section>
  );
}
