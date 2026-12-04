import { useEffect, useState } from 'react';
import { formatMoney } from '../../lib/games/money.js';
import { signedMoney } from '../../lib/display.js';
import { lifetimeBetween } from '../../lib/lifetime.js';
import { averageText, brokeItems, careerCounts, parItems, recentItems, recordItems, roundItems, specialItems } from '../../lib/playerStats.js';
import { getPrivacy, savePrivacy } from '../../lib/social.js';
import { listRounds } from '../../lib/storage.js';
import { tabText } from '../../lib/tab.js';
import { useTabs } from '../RunningTabs.jsx';
import { Toggle } from '../controls.jsx';
import { PenCircle, SectionHead, StateNote, StatRow } from '../ui.jsx';

// Own profile: whether other golfers see the Stats and Accolades tabs
// (the same switch as Settings -> Stats).
function ShareSwitch({ meId }) {
  const [on, setOn] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    getPrivacy(meId)
      .then((p) => setOn(p.shareStats))
      .catch(() => {});
  }, [meId]);
  if (on === null) return null;
  async function change(v) {
    setOn(v);
    setError('');
    try {
      await savePrivacy(meId, { shareStats: v });
    } catch (e) {
      setOn(!v);
      setError(e.message);
    }
  }
  return (
    <div className="share-stats">
      <Toggle label="Show on my profile" checked={on} onChange={change} />
      <p className="hint">{on ? 'Golfers who can see your profile see your stats, latest rounds and accolades.' : 'Only you can see your stats, latest rounds and accolades.'}</p>
      {error && <p className="search-error">{error}</p>}
    </div>
  );
}

const Records = ({ items }) => (
  <ul className="records">
    {items.map((x, i) => (
      <li key={i}>
        <span>
          <strong>{x.label}</strong>
          <em>{x.sub}</em>
        </span>
        <b>{x.value}</b>
      </li>
    ))}
  </ul>
);

// s: loadPlayerStats' answer (undefined while loading, null when it didn't load).
function NotYet({ s, what }) {
  if (s === undefined) return <StateNote kind="loading" title="Loading…" />;
  if (s === null) return <StateNote title="Couldn’t load your stats">Check your signal and open your profile again.</StateNote>;
  return <StateNote title={`No ${what} yet`}>Finish a round in Scribble and it counts here: casual, league or tournament.</StateNote>;
}

// Stats tab: averages, then the latest rounds.
export function StatsTab({ s, mine, meId }) {
  return (
    <div className="golfer-stats" role="tabpanel" aria-label="Stats">
      {mine && <ShareSwitch meId={meId} />}
      {!s?.holes ? (
        <NotYet s={s} what="stats" />
      ) : (
        <>
          <SectionHead sub={[averageText(s), 'Gross scores'].filter(Boolean).join(' · ')}>Averages</SectionHead>
          <StatRow items={roundItems(s)} />
          <StatRow items={parItems(s)} />
          {s.rounds === 0 && <p className="hint">Average round and best need a full 18 holes.</p>}
          {s.recent.length > 0 && (
            <>
              <SectionHead>Latest rounds</SectionHead>
              <ul className="records">
                {recentItems(s).map((r, i) => (
                  <li key={i}>
                    <span>
                      <strong>{r.title}</strong>
                      <em>{r.sub}</em>
                    </span>
                    <b>
                      {r.score} <small>{r.toPar}</small>
                    </b>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </div>
  );
}

// Accolades tab: the rare ones, records and firsts.
export function AccoladesTab({ s }) {
  const c = s?.career;
  if (!s?.holes || !c) return <NotYet s={s && !c && s.holes ? null : s} what="accolades" />;
  const special = specialItems(c);
  const broke = brokeItems(c);
  return (
    <div className="golfer-stats" role="tabpanel" aria-label="Accolades">
      <dl className="career">
        {careerCounts(c).map((x, i) => (
          <div key={x.label}>
            <dt>{x.label}</dt>
            <dd>{i === 0 && x.value > 0 ? <PenCircle>{x.value}</PenCircle> : x.value}</dd>
          </div>
        ))}
      </dl>
      <SectionHead sub="Streaks are within one round">Career bests</SectionHead>
      <Records items={recordItems(c)} />
      {broke.length > 0 && (
        <>
          <SectionHead sub="The first time, over a full 18">Milestones</SectionHead>
          <Records items={broke} />
        </>
      )}
      {special.length > 0 && (
        <>
          <SectionHead>Aces, albatrosses and eagles</SectionHead>
          <Records items={special} />
        </>
      )}
    </div>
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
