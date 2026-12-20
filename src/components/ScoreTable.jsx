// The one scorecard look used everywhere (Golf Genius style): Hole / Par
// header, a row per player or team, Out / In / Tot, names pinned on the
// left while you swipe sideways.
//
// rows: [{ key, name, values: [n|null per hole], kind?, side?, strokes?,
//          won?(h) -> bool, cell?(h) -> node, totals? (default true) }]
//   kind: 'player' (default), 'team', 'match' (dark row), 'info' (muted)
//   side: 0 / 1 colors names and holes won in the side's color
//   strokes: handicap dots per hole; marks: circle birdies, box bogeys
// now: hole index to mark yellow; bad: hole indexes with a problem (red);
// onHole(h): makes score cells tappable. range: [from, to] hole indexes to
// show only those holes (a match over part of the round) with one total.
// Pen marks around a score, drawn by hand: a circle for a birdie, two for an
// eagle or better, a box for a bogey, two for a double or worse. Each hole
// gets one of a few strokes so a card doesn't look stamped.
const RING = [
  'M33 13C29 6 20 4 13 7C5 11 3 22 8 29C13 36 25 37 32 31C37 26 37 18 32 11',
  'M31 10C25 4 15 5 9 11C3 18 5 29 12 33C20 37 31 34 34 26C36 19 33 13 27 9',
  'M34 16C32 8 23 4 15 6C7 9 3 19 6 27C10 35 22 38 30 33C36 29 37 20 33 13',
];
const RING2 = [
  'M38 13C33 2 19 -1 9 4C0 10 -2 25 5 33C12 41 29 42 36 33C41 27 41 17 36 9',
  'M36 8C28 -1 13 0 5 8C-1 16 0 31 10 37C20 42 35 38 39 28C41 20 38 13 31 6',
];
const BOX = [
  'M7.5 8C15 7 25 7.5 32.5 7C33.5 15 32.5 25 33 32.5C25 33.5 15 32.5 7 33C7.5 25 6.5 15 7.5 6',
  'M8 7.5C16 8 24 6.5 33 7.5C32 15 33.5 24 32.5 33C24 32 16 33.5 7.5 32.5C8.5 24 7 16 8.5 5.5',
  'M7 7C15 8 25 6.5 33.5 7.5C33 16 33.5 24 32.5 33.5C24 32.5 16 34 7 32.5C8 24 6.5 15 7.5 5',
];
const BOX2 = [
  'M3 3.5C14 2.5 26 3.5 37 3C37.5 14 36.5 26 37.5 37C26 37.5 14 36.5 3 37.5C3.5 26 2.5 14 3.5 2',
  'M3.5 3C14 4 26 2.5 37.5 3.5C36.5 14 38 26 37 37.5C26 36.5 14 38 2.5 37C3.5 26 2.5 14 3 1.5',
];
export function ScoreMark({ shape, hole = 0, children }) {
  const pick = (list, k = 0) => list[(hole + k) % list.length];
  const paths =
    shape === 'birdie' ? [pick(RING)] : shape === 'eagle' ? [pick(RING), pick(RING2)] : shape === 'bogey' ? [pick(BOX)] : shape === 'double' ? [pick(BOX), pick(BOX2, 1)] : [];
  return (
    <span className={`st-s ${shape}`}>
      {children}
      {paths.length > 0 && (
        <svg viewBox="0 0 40 40" aria-hidden="true">
          {paths.map((d) => (
            <path key={d} d={d} />
          ))}
        </svg>
      )}
    </span>
  );
}

export default function ScoreTable({ holes, rows, now = null, bad = [], onHole, marks = false, info = [], range = null }) {
  const n = holes.length;
  const front = Math.min(9, n);
  const sum = (arr, a, b) => {
    let t = 0;
    let any = false;
    for (let i = a; i < b; i++) if (arr?.[i] != null) (t += arr[i]), (any = true);
    return any ? t : '';
  };
  const cols = range
    ? [...holes.slice(range[0], range[1] + 1).map((_, i) => ({ h: range[0] + i })), { seg: [range[0], range[1] + 1], label: 'Tot' }]
    : [
        ...holes.slice(0, front).map((_, h) => ({ h })),
        ...(n > 9 ? [{ seg: [0, front], label: 'Out' }] : []),
        ...holes.slice(front).map((_, i) => ({ h: front + i })),
        { seg: [n > 9 ? front : 0, n], label: n > 9 ? 'In' : 'Tot' },
        ...(n > 9 ? [{ seg: [0, n], label: 'Tot' }] : []),
      ];
  const par = holes.map((x) => x.par);
  const shape = (g, p) => (g == null ? '' : g <= p - 2 ? 'eagle' : g === p - 1 ? 'birdie' : g === p + 1 ? 'bogey' : g >= p + 2 ? 'double' : '');

  const scoreCell = (r, h) => {
    const g = r.values?.[h];
    if (r.cell) return r.cell(h);
    const player = (r.kind ?? 'player') === 'player';
    const dots = r.strokes?.[h] > 0 ? r.strokes[h] : 0;
    const shown = g ?? (onHole && player ? '–' : '');
    const body = (
      <>
        {marks && player ? <ScoreMark shape={shape(g, par[h])} hole={h}>{shown}</ScoreMark> : shown}
        {dots > 0 && <i className="st-dots">{'•'.repeat(dots)}</i>}
      </>
    );
    if (!onHole || !player) return body;
    return (
      <button className="st-tap" onClick={() => onHole(h)} aria-label={`${r.name} hole ${h + 1}`}>
        {body}
      </button>
    );
  };

  return (
    <div className="st-scroll">
      <table className="st">
        <thead>
          <tr>
            <th className="st-name">Hole</th>
            {cols.map((c, k) => (
              <th key={k} className={c.seg ? 'st-tot' : bad.includes(c.h) ? 'st-bad' : c.h === now ? 'st-now' : ''}>
                {c.seg ? c.label : c.h + 1}
              </th>
            ))}
          </tr>
          <tr className="st-info">
            <th className="st-name">Par</th>
            {cols.map((c, k) => (
              <td key={k} className={c.seg ? 'st-tot' : ''}>
                {c.seg ? sum(par, ...c.seg) : par[c.h]}
              </td>
            ))}
          </tr>
          {info.map((r) => (
            <tr key={r.key} className="st-info">
              <th className="st-name">{r.name}</th>
              {cols.map((c, k) => (
                <td key={k} className={c.seg ? 'st-tot' : ''}>
                  {c.seg ? '' : (r.values[c.h] ?? '')}
                </td>
              ))}
            </tr>
          ))}
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className={`st-${r.kind ?? 'player'} ${r.side != null ? `side-${r.side}` : ''}`}>
              <th className="st-name">{r.name}</th>
              {cols.map((c, k) =>
                c.seg ? (
                  <td key={k} className="st-tot">
                    {r.totals === false ? '' : sum(r.values, ...c.seg)}
                  </td>
                ) : (
                  <td key={k} className={`${r.won?.(c.h) ? `won side-${r.side ?? 0}` : ''} ${bad.includes(c.h) ? 'st-bad' : ''}`}>
                    {scoreCell(r, c.h)}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// A match's scorecard: each side's players, the team row (holes won filled
// in team color) and a dark Match row per side (T = tied, "2 up" while that
// side leads). Works for league/tournament matches and casual match play.
// match: { sides, names, status, results, running, sideScores, teamBall?, format?, strokes? }
export function MatchDetail({ match, holes, net, nameOf, grossOf, sideNames }) {
  const done = match.result != null || match.status.complete || match.status.closedOut;
  const teamLabel = match.teamBall ? 'Team ball' : match.format === 'shamble' ? 'Combined' : 'Best ball';
  const matchRow = (s) => ({
    key: `m${s}`,
    name: 'Match',
    kind: 'match',
    totals: false,
    cell: (h) => {
      const u = match.running?.[h];
      if (u == null) return '';
      if (u === 0) return 'T';
      if ((s === 0) !== u > 0) return '';
      return (
        <>
          {Math.abs(u)}
          <small>up</small>
        </>
      );
    },
  });
  const side = (s) => {
    const ids = match.sides[s];
    const wonHole = (h) => match.results?.[h] === (s === 0 ? 1 : -1);
    const rows = [];
    if (!match.teamBall)
      ids.forEach((id) =>
        rows.push({ key: id, name: nameOf(id), values: grossOf(id), side: s, strokes: net ? match.strokes?.[id] : null, won: ids.length === 1 ? wonHole : null }),
      );
    if (ids.length > 1 || match.teamBall)
      rows.push({ key: `t${s}`, name: teamLabel + (net ? ' (net)' : ''), kind: 'team', values: match.sideScores?.[s] ?? [], side: s, won: wonHole });
    return rows;
  };
  const names = match.names ?? match.sides.map((ids) => ids.map(nameOf).join(' & '));
  return (
    <div className="md">
      <p className="md-title">
        {sideNames ? <b className="side-0">{sideNames[0]}</b> : null}
        {sideNames ? ` (${names[0].replace(' & ', ' + ')})` : <b className="side-0">{names[0].replace(' & ', ' + ')}</b>} vs{' '}
        {sideNames ? <b className="side-1">{sideNames[1]}</b> : null}
        {sideNames ? ` (${names[1].replace(' & ', ' + ')})` : <b className="side-1">{names[1].replace(' & ', ' + ')}</b>}
      </p>
      <ScoreTable
        holes={holes}
        range={match.range ?? null}
        now={done ? null : (match.range?.[0] ?? 0) + match.status.played}
        rows={[matchRow(0), ...side(0), ...side(1), matchRow(1)]}
      />
    </div>
  );
}
