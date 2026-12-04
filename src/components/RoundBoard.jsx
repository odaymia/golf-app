import { useState } from 'react';
import { pointsText, toParText } from '../lib/display.js';
import { byStretch, matchLabel } from '../lib/league/ryder.js';
import Leaderboard from './Leaderboard.jsx';
import MatchCard from './MatchCard.jsx';
import RyderLive from './RyderLive.jsx';
import { MatchDetail } from './ScoreTable.jsx';
import { StateNote } from './ui.jsx';
import { useLiveRefresh } from './useLiveRefresh.js';

// One round's board: leaderboard, matches or Ryder Cup points. On the round's
// Results and on the Leaderboard tab of Enter scores.
export default function RoundBoard({ settings, result, members, holes, live, reload, standings = [], event, meId, indexes }) {
  useLiveRefresh(live, reload);
  const [open, setOpen] = useState(null);
  if (settings.scoring === 'match') {
    if (!result.matches.length) return <StateNote title="No matches set yet">The commissioner sets them under Manage.</StateNote>;
    // Ryder Cup: points won so far, plus where the matches still out on the course stand.
    const cup = settings.unit === 'ryder' ? settings.sides.map((s) => result.cup[s] ?? 0) : null;
    const leading = settings.unit === 'ryder' ? settings.sides.map(() => 0) : null;
    if (leading) {
      for (const m of result.matches) {
        if (m.result || m.status.up === 0) continue;
        const side = settings.sides.indexOf(m.keys[m.status.up > 0 ? 0 : 1]);
        if (side >= 0) leading[side]++;
      }
    }
    if (settings.unit === 'ryder')
      return (
        <>
          <RyderLive board sides={settings.sides} standings={standings} result={result} members={members} title={event?.name} holes={holes} net={settings.net} />
          <p className="hint center">Tap a match to open its scorecard.{live ? ' Live: updates every 20 seconds as groups enter scores.' : ''}</p>
        </>
      );
    return (
      <>
        {cup && (
          <section className="card cup-board plain">
            <div>
              <span className="muted">{settings.sides[0]}</span>
              <strong className="side-a-text">{cup[0]}</strong>
            </div>
            <span className="cup-vs">Points</span>
            <div>
              <span className="muted">{settings.sides[1]}</span>
              <strong className="side-b-text">{cup[1]}</strong>
            </div>
            {(leading[0] > 0 || leading[1] > 0) && (
              <p className="cup-leading">
                Leading on the course: {settings.sides[0]} {leading[0]}, {settings.sides[1]} {leading[1]}
              </p>
            )}
          </section>
        )}
        {byStretch(result.matches).map(({ m, i }) => (
          <div key={i} className="match-open">
            <MatchCard
              names={m.names}
              status={m.status}
              results={m.results}
              range={m.range ?? null}
              label={settings.unit === 'individual' ? null : matchLabel(m, true)}
              onOpen={() => setOpen(open === i ? null : i)}
            />
            {open === i && (
              <MatchDetail
                match={m}
                holes={holes}
                grossOf={(id) => result.players[id]?.gross ?? holes.map(() => null)}
                nameOf={(id) => members.find((x) => x.id === id)?.name ?? '?'}
                net={settings.net}
              />
            )}
          </div>
        ))}
        <p className="match-legend">
          <span>
            <i className="mh a" />
            {settings.unit === 'ryder' ? settings.sides[0] : 'Left side'} won
          </span>
          <span>
            <i className="mh b" />
            {settings.unit === 'ryder' ? settings.sides[1] : 'Right side'} won
          </span>
          <span>
            <i className="mh halved" />
            Halved
          </span>
        </p>
        {live && <p className="hint center">Live: updates every 20 seconds as groups enter scores.</p>}
      </>
    );
  }
  const stableford = settings.scoring === 'stableford';
  if (!result.board.length) return <StateNote title="No scores yet">The leaderboard starts with the first score.</StateNote>;
  const posText = (e, i) => (result.board.some((o, j) => j !== i && o.position === e.position) ? `T${e.position}` : String(e.position));
  const rows = result.board.map((e, i) => ({
    key: e.key,
    pos: posText(e, i),
    name: e.name,
    ids: e.ids,
    value: stableford ? pointsText(e.value) : toParText(e.toPar),
    thru: e.complete ? 'F' : e.thru,
    detail: settings.season === 'points' && e.points != null ? `${pointsText(e.points)} season points` : null,
  }));
  const seasonPts = settings.season === 'points';
  return (
    <>
      <Leaderboard
        rows={rows}
        valueLabel={stableford ? 'Pts' : settings.net ? 'Net' : 'Gross'}
        nameLabel={settings.unit === 'individual' ? 'Player' : 'Team'}
        meId={meId}
        members={members}
        cards={{ rounds: [{ id: event.id, name: event.name, holes, course: event.course, players: result.players }], settings, indexes }}
      />
      {seasonPts && <p className="hint">Season points go to finished rounds once the commissioner marks the round final.</p>}
    </>
  );
}
