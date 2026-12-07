// Money, shown the same way everywhere: your result, everyone's net, who
// pays whom, then each game. Every number comes from the games engine.
import { useState } from 'react';
import { formatMoney } from '../lib/games/money.js';
import { signedMoney } from '../lib/display.js';
import { gameLines, gameSub, gameTitle, nameMap, stretchLabel } from './gameSummary.js';
import MatchCard from './MatchCard.jsx';
import { MatchDetail } from './ScoreTable.jsx';
import { Disclosure, PenLine, TransferRow } from './ui.jsx';

const first = (name) => name.trim().split(/\s+/)[0];
export const moneyTone = (cents) => (cents > 0 ? 'plus' : cents < 0 ? 'minus' : 'even');
// First names, or full names when two people share one.
export function shortNames(players) {
  const count = {};
  for (const p of players) count[first(p.name)] = (count[first(p.name)] ?? 0) + 1;
  return Object.fromEntries(players.map((p) => [p.id, count[first(p.name)] > 1 ? p.name : first(p.name)]));
}

// parts: [{ label, cents }] per game.
export function MyResult({ name, cents, parts = [], final }) {
  return (
    <section className="panel on-pine my-result" aria-label="Your result">
      <p className="eyebrow">
        {first(name)}, your result{final ? '' : ' so far'}
      </p>
      <p className="my-cents">
        {signedMoney(cents)}
        <PenLine />
      </p>
      {parts.length > 0 && <p className="my-parts">{parts.map((p) => `${p.label} ${signedMoney(p.cents)}`).join('  ·  ')}</p>}
    </section>
  );
}

// Up to four players side by side; more than that as a list.
export function Totals({ players, totals, meId }) {
  const names = shortNames(players);
  const wide = players.length > 4;
  return (
    <dl className={wide ? 'nets list' : 'nets'}>
      {players.map((p) => (
        <div key={p.id} className={p.id === meId ? 'mine' : undefined}>
          <dt>{wide ? p.name : names[p.id]}</dt>
          <dd className={moneyTone(totals[p.id])}>{signedMoney(totals[p.id])}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Payments({ players, payments }) {
  const names = nameMap(players);
  if (!payments.length) return <p className="pay-none">All square. Nobody owes anything.</p>;
  return (
    <ul className="transfers">
      {payments.map((p, i) => (
        <TransferRow key={i} from={names[p.from]} to={names[p.to]} amount={formatMoney(p.cents)} />
      ))}
    </ul>
  );
}

// One row per game; open it for where the game stands and everyone's share.
// meId: my player id (null when I'm not in it).
export function GameBreakdown({ round, computed, meId = null }) {
  const { players } = round;
  const me = players.find((p) => p.id === meId);
  return (
    <div className="breakdown">
      {computed.games.map((g) => (
        <Disclosure
          key={g.game.id}
          title={gameTitle(g.game)}
          sub={gameSub(g.game, players.length)}
          value={
            me && (
              <span className="bd-me">
                {first(me.name)} <b className={moneyTone(g.balances[me.id])}>{signedMoney(g.balances[me.id])}</b>
              </span>
            )
          }
        >
          <GameDetail g={g} round={round} computed={computed} />
        </Disclosure>
      ))}
    </div>
  );
}

export function GameDetail({ g, round, computed }) {
  const { players } = round;
  const names = nameMap(players);
  const [open, setOpen] = useState(null);
  const byPlace = g.game.type === 'places' || (g.game.mode === 'places' && g.purse != null);
  return (
    <>
      {g.game.type === 'match' &&
        g.matchups.map((m, i) => (
          <div key={i} className="match-open">
            <MatchCard
              names={m.sides.map((side) => side.map((id) => names[id]).join(' & '))}
              status={m.status}
              results={m.results}
              range={m.range ?? null}
              label={m.range ? stretchLabel(m) : null}
              onOpen={() => setOpen(open === i ? null : i)}
            />
            {open === i && <MatchDetail match={{ ...m, strokes: computed.strokes }} holes={round.course.holes} grossOf={(id) => round.scores[id]} nameOf={(id) => names[id]} net={g.game.net} />}
          </div>
        ))}
      {g.game.type !== 'match' && (
        <ul className="lines">
          {gameLines(g, players).map((l, i) => (
            <li key={i} className={`${l.sub ? 'sub' : ''} ${l.head ? 'head' : ''}`}>
              {l.text}
            </li>
          ))}
        </ul>
      )}
      {/* Paid by place: the pot lines already say who wins what, and a second
          list of totals (winnings minus the entry) read like different numbers. */}
      {!byPlace && (
        <dl className="bd-nets">
          {players.map((p) => (
            <div key={p.id}>
              <dt>{p.name}</dt>
              <dd className={moneyTone(g.balances[p.id])}>{signedMoney(g.balances[p.id])}</dd>
            </div>
          ))}
        </dl>
      )}
    </>
  );
}
