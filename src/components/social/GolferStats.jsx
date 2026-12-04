import { useEffect, useState } from 'react';
import { formatMoney } from '../../lib/games/money.js';
import { signedMoney } from '../../lib/display.js';
import { lifetimeBetween } from '../../lib/lifetime.js';
import { loadPlayerStats, parItems, roundItems, toParText } from '../../lib/playerStats.js';
import { listRounds } from '../../lib/storage.js';
import { tabText } from '../../lib/tab.js';
import { useTabs } from '../RunningTabs.jsx';
import { SectionHead, StatRow } from '../ui.jsx';

// A golfer's scoring on their profile. Nothing when it isn't shared with me.
export function GolferStats({ userId, mine }) {
  const [s, setS] = useState(null);
  useEffect(() => {
    let live = true;
    setS(null);
    loadPlayerStats(userId).then((x) => live && setS(x));
    return () => {
      live = false;
    };
  }, [userId]);
  if (!s) return null;
  if (!s.holes)
    return mine ? (
      <section className="golfer-stats">
        <SectionHead sub="Finish a round and your averages show here.">Stats</SectionHead>
      </section>
    ) : null;
  return (
    <section className="golfer-stats">
      <SectionHead sub={[toParText(s), 'Gross scores'].filter(Boolean).join(' · ')}>Stats</SectionHead>
      <StatRow items={roundItems(s)} />
      <StatRow items={parItems(s)} />
      {s.rounds === 0 && <p className="hint">Average round and best need a full 18 holes.</p>}
    </section>
  );
}

// Lifetime money between me and this golfer (lib/lifetime.js). Worked out on
// my phone from rounds we were both in; nobody else can open it.
export function LifetimeMoney({ me, them, name }) {
  const { entries } = useTabs(me);
  const [rounds, setRounds] = useState(null);
  useEffect(() => {
    listRounds()
      .then(setRounds)
      .catch(() => setRounds([]));
  }, []);
  if (!entries || !rounds) return null;
  const x = lifetimeBetween(entries, rounds, me, them);
  if (!x.rounds) return null;
  const first = (name || 'Golfer').split(' ')[0];
  return (
    <section className="golfer-stats">
      <SectionHead sub="Only the two of you can see this">You and {first}</SectionHead>
      <p className="life-net">
        {x.net === 0 ? 'Dead even, lifetime' : x.net > 0 ? `You’re up ${formatMoney(x.net)} lifetime` : `${first} is up ${formatMoney(-x.net)} lifetime`}
      </p>
      <dl className="kv">
        <div>
          <dt>You’ve won from {first}</dt>
          <dd>{signedMoney(x.won)}</dd>
        </div>
        <div>
          <dt>{first} has won from you</dt>
          <dd className={x.lost ? 'minus' : undefined}>{signedMoney(-x.lost)}</dd>
        </div>
        <div>
          <dt>Rounds with money between you</dt>
          <dd>{x.rounds}</dd>
        </div>
      </dl>
      {x.tab !== 0 && <p className="hint">On the running tab now: {tabText({ name: first, cents: x.tab }, formatMoney)}.</p>}
    </section>
  );
}
