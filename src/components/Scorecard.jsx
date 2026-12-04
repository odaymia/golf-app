import { teamBallAt } from '../lib/games/match.js';
import { shortNames } from './MoneyView.jsx';
import ScoreTable from './ScoreTable.jsx';

// A casual round's card in the shared scorecard look. Tap a score to go to
// that hole. With Stableford on, each player's points are under their scores.
export default function Scorecard({ round, computed, onPickHole }) {
  const { holes } = round.course;
  const played = holes.findIndex((_, i) => round.players.some((p) => round.scores[p.id][i] == null));
  const stableford = computed.games.find((g) => g.game.type === 'stableford');
  // One-ball holes (scramble, alternate shot): the team's strokes, not mine.
  const balls = (id) => holes.map((_, h) => teamBallAt(computed.games, id, h));
  const teamHoles = round.players.length && balls(round.players[0].id).some(Boolean);
  const names = shortNames(round.players);
  const teams = (stableford?.teamPoints ?? []).map((values, t) => ({
    key: `t${t}`,
    name: `${stableford.game.teams[t].map((id) => names[id]).join(' + ')} points`,
    kind: 'team',
    values,
  }));
  return (
    <section className="card sc-card">
      <ScoreTable
        holes={holes}
        marks
        now={played < 0 ? null : played}
        onHole={(h) => onPickHole(h + 1)}
        info={[{ key: 'i', name: 'Stroke index', values: holes.map((h) => h.hcp) }]}
        rows={[
          ...round.players.flatMap((p) => [
            {
              key: p.id,
              name: `${p.name} (${computed.playing[p.id]})`,
              values: round.scores[p.id],
              strokes: balls(p.id).map((b, h) => (b ? b.match.teamStrokes[b.side][h] : computed.strokes[p.id][h])),
            },
            ...(stableford ? [{ key: `${p.id}-pts`, name: 'Points', kind: 'info', values: stableford.points[p.id] }] : []),
          ]),
          ...teams,
        ]}
      />
      <p className="hint">Dots are handicap strokes; the number after a name is their strokes for the round. Tap a score to go to that hole.{teamHoles ? ' On scramble and alternate shot holes, partners share the team’s score.' : ''}{stableford ? ` Points are Stableford, from ${stableford.game.net ? 'net' : 'gross'} scores.` : ''}</p>
    </section>
  );
}
