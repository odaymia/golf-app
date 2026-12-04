import { useMemo, useState } from 'react';
import { cardTotals, pointsText, toParText } from '../lib/display.js';
import { matchSummary } from '../lib/games/match.js';
import { matchLabel } from '../lib/league/ryder.js';
import { recapFacts } from '../lib/roundRecap.js';
import MatchCard from './MatchCard.jsx';
import { RoundRecap, PlayerRecaps, RateCourse } from './RoundRecap.jsx';
import ScoreTable from './ScoreTable.jsx';
import { ActionButton, PageTitle, SectionHead } from './ui.jsx';

// Stableford points per hole (null = not played) and their total.
const pointsCard = (pointsOf, holes, card, strokes) => holes.map((h, i) => (card[i] == null ? null : pointsOf(card[i], strokes[i] ?? 0, h.par)));
const total = (points) => points.reduce((t, x) => t + (x ?? 0), 0);

// The Card view of a league / tournament round: the whole group's card to
// check before submitting. Tap a score to go back to that hole and fix it.
// pointsOf: (gross, strokes, par) => Stableford points, or null in other formats.
// problem: scores the server refused; waiting: some haven't been sent yet.
export default function RoundReview({ event, holes, rows, cardOf, strokesOf, net, pointsOf = null, badHoles, matches, submitted, problem, waiting, onHole, onResults, onSubmit }) {
  const cards = rows.map((r) => ({ r, card: cardOf(r), strokes: strokesOf(r), points: pointsOf ? pointsCard(pointsOf, holes, cardOf(r), strokesOf(r)) : null }));
  const holesDone = holes.filter((_, i) => cards.every((c) => c.card[i] != null)).length;
  const missing = holesDone < holes.length;
  const list = badHoles.map((h) => h + 1).join(', ');
  return (
    <div className="round-review">
      <PageTitle sub={`${missing ? `${holesDone} of ${holes.length} holes have every score` : 'Every score is in'} · ${event.course.name}`}>Your group’s card</PageTitle>
      <ScoreTable
        holes={holes}
        marks
        bad={badHoles}
        onHole={(h) => onHole(h + 1)}
        rows={cards.flatMap(({ r, card, strokes, points }) => [
          { key: r.key, name: r.name, values: card, strokes: net ? strokes : null },
          ...(points ? [{ key: `${r.key}-pts`, name: 'Points', kind: 'info', values: points }] : []),
        ])}
      />
      <p className="hint">Tap a score to go back to that hole and fix it.{net ? ' Dots are handicap strokes.' : ''}</p>
      <SectionHead>Totals so far</SectionHead>
      <table className="totals-table">
        <thead>
          <tr>
            <th>Player</th>
            <th>Gross</th>
            {net && <th>Net</th>}
            <th>{pointsOf ? 'Points' : 'To par'}</th>
          </tr>
        </thead>
        <tbody>
          {cards.map(({ r, card, strokes, points }) => {
            const t = cardTotals(holes, card, net ? strokes : []);
            return (
              <tr key={r.key}>
                <td>{r.name}</td>
                <td>{t.played ? t.gross : '–'}</td>
                {net && <td>{t.played ? t.net : '–'}</td>}
                <td>{points ? (t.played ? pointsText(total(points)) : '–') : toParText(net ? t.netToPar : t.grossToPar)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {net && !pointsOf && <p className="hint">To par is net, over the holes played.</p>}
      {matches.map((m, i) => (
        <MatchCard key={i} names={m.names} status={m.status} label={matchLabel(m)} compact />
      ))}
      {badHoles.length > 0 && (
        <p className="search-error" role="alert">
          Scores don’t match on hole{badHoles.length === 1 ? '' : 's'} {list}. Fix them before submitting.
        </p>
      )}
      {problem && (
        <p className="search-error" role="alert">
          Not saved: {problem}
        </p>
      )}
      {submitted ? (
        <>
          <p className="share-status" role="status">
            {waiting ? 'Submitted on this phone. Scores will send when you have signal.' : 'Scores submitted. They’re on the leaderboard.'}
          </p>
          <GroupRecap event={event} holes={holes} rows={rows} cardOf={cardOf} strokesOf={strokesOf} net={net} pointsOf={pointsOf} matches={matches} />
          <ActionButton arrow onClick={onResults}>
            Round results
          </ActionButton>
        </>
      ) : (
        <>
          {missing && <p className="hint">Some holes are still blank. You can submit now and finish them later.</p>}
          <ActionButton disabled={badHoles.length > 0} onClick={onSubmit}>
            Submit scores
          </ActionButton>
        </>
      )}
    </div>
  );
}

// After the group submits: the AI recap of their round, each player's own
// recap on request, and the course rating. Recaps are shared in Supabase
// (one per foursome, one per player, written once) and cached on the phone.
function GroupRecap({ event, holes, rows, cardOf, strokesOf, net, pointsOf, matches }) {
  const groupKey = rows
    .map((r) => r.key)
    .sort()
    .join(',');
  const store = `scribble:recap:${event.id}:${groupKey}`;
  const read = () => {
    try {
      return JSON.parse(localStorage.getItem(store) || '{}');
    } catch {
      return {};
    }
  };
  const [saved, setSaved] = useState(read);
  const keep = (patch) =>
    setSaved((cur) => {
      const next = { ...cur, ...patch, players: { ...cur.players, ...patch.players } };
      try {
        localStorage.setItem(store, JSON.stringify(next));
      } catch {
        // storage full
      }
      return next;
    });
  const facts = useMemo(
    () =>
      recapFacts({
        course: event.course.name,
        holes,
        net,
        players: rows.map((r) => ({ name: r.name, card: cardOf(r), strokes: net ? strokesOf(r) : [], points: pointsOf ? total(pointsCard(pointsOf, holes, cardOf(r), strokesOf(r))) : null })),
        matches: matches.map((m) => {
          const s = matchSummary(m.status);
          return `${m.names[0]} vs ${m.names[1]}: ${s.leader == null ? s.big : `${m.names[s.leader]} ${s.big}`} (${s.small})`;
        }),
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [event.id],
  );
  const keyOf = Object.fromEntries(rows.map((r) => [r.name, r.key]));
  const done = facts.players.some((p) => p.holesPlayed > 0);
  return (
    <div className="group-recap">
      {done && (
        <RoundRecap
          facts={facts}
          recap={saved.group}
          onRecap={(t) => keep({ group: t })}
          opts={{ eventId: event.id, groupKey }}
        />
      )}
      {done && (
        <PlayerRecaps
          facts={facts}
          saved={saved.players}
          onSaved={(name, t) => keep({ players: { [name]: t } })}
          optsFor={(name) => ({ eventId: event.id, groupKey: `player:${keyOf[name]}` })}
        />
      )}
      <RateCourse course={{ key: event.course.key, name: event.course.name }} />
    </div>
  );
}
