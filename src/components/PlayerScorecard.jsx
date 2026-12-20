import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { holeStableford, isScramble } from '../lib/league/event.js';
import { cardTotals, pointsText, toParText } from '../lib/display.js';
import { formatIndex } from '../lib/roundSetup.js';
import { PickerRow } from './controls.jsx';
import ScoreTable from './ScoreTable.jsx';
import { ActionButton, AppHeader, Disclosure, Icon, PageTitle, PenCircle, StateNote, StatRow, TextTabs, YouChip } from './ui.jsx';

const words = (n) => (n === 0 ? 'even par' : `${toParText(n)}`);

// One player's card. inline (leaderboards): drops down under the tapped row,
// tap the row again to fold it away. Otherwise it opens over the page
// (which stays where it was underneath, so Back returns to the same spot).
// ids: the player, or a team's players; rounds: [{ id, name, course, players }]
// newest last, players = computeEvent's; indexes: { roundId: { memberId } }.
export default function PlayerScorecard({ ids, teamName, rounds, members, settings, indexes, meId, onClose, inline = false }) {
  const [id, setId] = useState(ids.includes(meId) ? meId : ids[0]);
  const played = rounds.filter((r) => ids.some((x) => r.players[x]?.thru > 0));
  const list = played.length ? played : rounds.slice(-1);
  const [roundId, setRoundId] = useState(list.at(-1)?.id);
  const [nine, setNine] = useState('front');
  const ref = useRef(null);
  const close = useRef(onClose);
  close.current = onClose;

  // The page underneath keeps its scroll; Escape closes; focus comes back.
  useEffect(() => {
    if (inline) return undefined;
    const before = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    ref.current?.focus();
    const key = (e) => e.key === 'Escape' && close.current();
    document.addEventListener('keydown', key);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener('keydown', key);
      before?.focus?.({ preventScroll: true });
    };
  }, [inline]);

  const round = list.find((r) => r.id === roundId) ?? list.at(-1);
  // A scramble team plays one ball: every partner's card holds the same team
  // score, so the team gets one card instead of one per player.
  const teamCard = ids.length > 1 && isScramble(settings);
  const cardId = teamCard ? (ids.find((x) => round?.players[x]?.thru > 0) ?? ids.find((x) => round?.players[x]) ?? id) : id;
  const p = round?.players[cardId];
  const nameOf = (x) => members.find((m) => m.id === x)?.name ?? '?';
  const name = teamCard ? teamName || ids.map(nameOf).join(' & ') : nameOf(id);
  const mineHere = teamCard ? ids.includes(meId) : id === meId;

  const picker = list.length > 1 && <PickerRow label="Round" value={round.id} options={list.map((r) => [r.id, r.name])} onChange={setRoundId} />;
  const card = p ? (
    <Card key={`${round.id}:${cardId}`} p={p} round={round} settings={settings} index={teamCard ? null : indexes?.[round.id]?.[id]} nine={nine} setNine={setNine} />
  ) : (
    <StateNote title="No card for this round" />
  );
  if (inline)
    return (
      <div className="pcard pc-inline" role="region" aria-label={`${name}, scorecard`}>
        {ids.length > 1 && !teamCard && (
          <TextTabs tabs={ids.map((x) => [x, nameOf(x).split(' ')[0]])} value={id} onChange={setId} label="Player" align="start" />
        )}
        {(teamCard || round) && (
          <p className="pc-inline-sub">
            {round && [teamCard && `Team ball · ${ids.map((x) => nameOf(x).split(' ')[0]).join(', ')}`, `${round.course.name} · ${round.name}`].filter(Boolean).join(' · ')}
          </p>
        )}
        {picker}
        {p ? <WideCard key={`${round.id}:${cardId}`} p={p} round={round} settings={settings} /> : <StateNote title="No card for this round" />}
        <button className="pc-fold" onClick={onClose}>
          Hide scorecard
        </button>
      </div>
    );

  return createPortal(
    <div className="card-over" role="dialog" aria-modal="true" aria-label={`${name}, scorecard`} tabIndex={-1} ref={ref}>
      <div className="screen pcard">
        <AppHeader back={{ label: 'Leaderboard', onClick: onClose }} title={teamCard ? 'Team scorecard' : 'Player scorecard'} />
        {ids.length > 1 && !teamCard && (
          <>
            <p className="pc-team">{teamName}</p>
            <TextTabs tabs={ids.map((x) => [x, (members.find((m) => m.id === x)?.name ?? '?').split(' ')[0]])} value={id} onChange={setId} label="Player" />
          </>
        )}
        <PageTitle
          stop={false}
          aside={mineHere ? <span className="citron-you"><YouChip /></span> : null}
          sub={round && [teamCard && `Team ball · ${ids.map((x) => nameOf(x).split(' ')[0]).join(', ')}`, `${round.course.name} · ${round.name}`].filter(Boolean).join(' · ')}
        >
          {name}
        </PageTitle>
        {picker}
        {card}
        <ActionButton onClick={onClose}>Back to leaderboard</ActionButton>
      </div>
    </div>,
    document.body,
  );
}

// The drop-down card: holes across, swipe sideways (the one scorecard look,
// ScoreTable), with the totals on top and what the dots mean underneath.
function WideCard({ p, round, settings }) {
  const { holes, course } = round;
  const n = holes.length;
  const stableford = settings.scoring === 'stableford';
  const strokes = settings.net ? p.strokes : holes.map(() => 0);
  const all = cardTotals(holes, p.gross, strokes);
  const pts = holes.map((h, i) => (p.gross[i] == null ? null : holeStableford(settings, p.gross[i], strokes[i], h.par)));
  const ptsTotal = pts.reduce((a, x) => a + (x ?? 0), 0);
  const rows = [
    { key: 'score', name: 'Score', values: p.gross, strokes: settings.net ? strokes : null },
    ...(settings.net ? [{ key: 'net', name: 'Net', kind: 'info', values: p.gross.map((g, i) => (g == null ? null : g - strokes[i])) }] : []),
    ...(stableford ? [{ key: 'pts', name: 'Points', kind: 'info', values: pts }] : []),
  ];
  const gives = settings.net && strokes.some((x) => x < 0);
  return (
    <>
      <StatRow
        labels="bottom"
        items={[
          stableford
            ? { label: 'Points', value: all.played ? pointsText(ptsTotal) : '–' }
            : { label: `${settings.net ? 'Net' : 'Gross'} to par`, value: all.played ? toParText(settings.net ? all.netToPar : all.grossToPar) : '–' },
          { label: all.complete ? 'Holes' : `Of ${n} holes`, value: String(all.played) },
          { label: 'Gross', value: all.played ? String(all.gross) : '–' },
        ]}
      />
      <ScoreTable holes={holes} rows={rows} marks />
      <p className="pc-key">
        {[course.tee?.name && `${course.tee.name} tees`, settings.net ? `plays off ${p.playing}` : 'gross scoring'].filter(Boolean).join(' · ')}
        {settings.net && strokes.some((x) => x > 0) && (
          <>
            {' · '}
            <b aria-hidden="true">•</b> a handicap stroke on that hole
          </>
        )}
        {gives && ' · gives strokes back'}
      </p>
      <p className="pc-swipe" aria-hidden="true">Swipe the card sideways for every hole</p>
    </>
  );
}

function Card({ p, round, settings, index, nine, setNine }) {
  const { holes, course } = round;
  const n = holes.length;
  const two = n > 9;
  const stableford = settings.scoring === 'stableford';
  const strokes = settings.net ? p.strokes : holes.map(() => 0);
  const [from, to] = !two ? [0, n] : nine === 'front' ? [0, 9] : [9, n];
  const all = cardTotals(holes, p.gross, strokes);
  const t = cardTotals(holes, p.gross, strokes, from, to);
  const ptsAt = (i) => (p.gross[i] == null ? null : holeStableford(settings, p.gross[i], strokes[i], holes[i].par));
  const ptsSum = (a, b) => p.gross.slice(a, b).reduce((s, g, i) => s + (g == null ? 0 : ptsAt(a + i)), 0);
  const nineName = two ? (nine === 'front' ? 'Front 9' : 'Back 9') : `${n} holes`;
  const kind = settings.net ? 'net' : 'gross';
  const toPar = settings.net ? t.netToPar : t.grossToPar;
  const strokeHoles = holes.map((h, i) => ({ i, s: strokes[i] })).filter((x) => x.s);
  const marks = { eagle: false, birdie: false };
  for (let i = from; i < to; i++) if (p.gross[i] != null && p.gross[i] < holes[i].par) marks[p.gross[i] <= holes[i].par - 2 ? 'eagle' : 'birdie'] = true;

  // Subtotals only add up holes played, par included, so the row compares.
  const totalRow = (label, x, a, b) => (
    <tr className="pc-sum">
      <th scope="row">
        {label}
        {!x.complete && <small>{x.played ? ` ${x.played} of ${b - a}${settings.net && stableford ? '' : ' played'}` : ' not started'}</small>}
      </th>
      <td className="pc-par">{x.played ? x.par : '–'}</td>
      <td>{x.played ? x.gross : '–'}</td>
      {settings.net && <td className="pc-net">{x.played ? x.net : '–'}</td>}
      {stableford && <td>{x.played ? pointsText(ptsSum(a, b)) : '–'}</td>}
    </tr>
  );

  return (
    <>
      <StatRow
        labels="bottom"
        items={[
          stableford
            ? { label: 'Points', value: all.played ? pointsText(ptsSum(0, n)) : '–' }
            : { label: `${settings.net ? 'Net' : 'Gross'} to par`, value: toParText(settings.net ? all.netToPar : all.grossToPar) },
          { label: all.complete ? 'Holes' : `Of ${n} holes`, value: String(all.played) },
          { label: 'Gross', value: all.played ? String(all.gross) : '–' },
        ]}
      />
      <Disclosure className="pc-info" title={[course.tee?.name && `${course.tee.name} tees`, `plays off ${p.playing}`].filter(Boolean).join(' · ')} value={<Icon name="info" size={24} />}>
        <dl className="kv">
          {index != null && (
            <div>
              <dt>Index</dt>
              <dd>{formatIndex(index)}</dd>
            </div>
          )}
          <div>
            <dt>Rating / slope</dt>
            <dd>
              {course.tee?.rating} / {course.tee?.slope}
            </dd>
          </div>
          <div>
            <dt>Allowance</dt>
            <dd>{settings.handicap?.allowance ?? 100}%</dd>
          </div>
          {settings.handicap?.maxHandicap != null && (
            <div>
              <dt>Most strokes allowed</dt>
              <dd>{settings.handicap.maxHandicap}</dd>
            </div>
          )}
          <div>
            <dt>Strokes this round</dt>
            <dd>{settings.net ? p.playing : 'None (gross scoring)'}</dd>
          </div>
        </dl>
        {strokeHoles.length > 0 && (
          <p className="hint">
            {strokeHoles.length === n && strokeHoles.every((x) => x.s === strokeHoles[0].s)
              ? `${strokeHoles[0].s} on every hole.`
              : `Strokes on holes ${strokeHoles.map((x) => `${x.i + 1}${Math.abs(x.s) > 1 ? ` (${x.s})` : ''}`).join(', ')}.`}
          </p>
        )}
      </Disclosure>

      {two && (
        <TextTabs
          align="start"
          label="Nine"
          tabs={[
            ['front', 'Front 9'],
            ['back', 'Back 9'],
          ]}
          value={nine}
          onChange={setNine}
        />
      )}
      <p className="pc-note">
        {nineName}
        {settings.net ? ` · ${t.strokes} handicap stroke${Math.abs(t.strokes) === 1 ? '' : 's'}` : ' · gross scoring'}
      </p>
      <table className="pc-table">
        <thead>
          <tr>
            <th scope="col">Hole</th>
            <th scope="col" className="pc-par">Par</th>
            <th scope="col">Score</th>
            {settings.net && <th scope="col" className="pc-net">Net</th>}
            {stableford && <th scope="col">Points</th>}
          </tr>
        </thead>
        <tbody>
          {holes.slice(from, to).map((h, k) => {
            const i = from + k;
            const g = p.gross[i];
            const under = g == null ? 0 : h.par - g;
            return (
              <tr key={i} className={g == null ? 'blank' : ''}>
                <th scope="row">{i + 1}</th>
                <td className="pc-par">{h.par}</td>
                <td className="pc-score" aria-label={g == null ? 'not played' : under >= 2 ? `${g}, eagle or better` : under === 1 ? `${g}, birdie` : undefined}>
                  {g == null ? '–' : under >= 2 ? <PenCircle className="twice"><PenCircle>{g}</PenCircle></PenCircle> : under === 1 ? <PenCircle>{g}</PenCircle> : g}
                  {strokes[i] !== 0 && <i className="pc-dots" aria-hidden="true">{strokes[i] > 0 ? '•'.repeat(strokes[i]) : `+${-strokes[i]}`}</i>}
                </td>
                {settings.net && <td className="pc-net">{g == null ? '–' : g - strokes[i]}</td>}
                {stableford && <td>{g == null ? '–' : pointsText(ptsAt(i))}</td>}
              </tr>
            );
          })}
          {totalRow(!two ? 'Total' : nine === 'front' ? 'Out' : 'In', t, from, to)}
          {two && nine === 'back' && totalRow('Total', all, 0, n)}
        </tbody>
      </table>
      {settings.net && strokeHoles.length > 0 && (
        <p className="pc-key">
          {strokeHoles.some((x) => x.s > 0) ? (
            <>
              <b aria-hidden="true">•</b> Gets a stroke on that hole. Net is the score minus those strokes.
            </>
          ) : (
            '+ Gives a stroke back on that hole. Net is the score plus those strokes.'
          )}
        </p>
      )}
      {(marks.birdie || marks.eagle) && (
        <p className="pc-legend">
          {marks.birdie && (
            <span>
              <i /> Birdie
            </span>
          )}
          {marks.eagle && (
            <span>
              <i className="twice" /> Eagle or better
            </span>
          )}
        </p>
      )}
      <p className="pc-says">
        {!t.played
          ? `${nineName}: not started`
          : stableford
            ? `${nineName}: ${pointsText(ptsSum(from, to))} points${t.complete ? '' : ` thru ${t.played}`}`
            : `${nineName} ${kind}: ${words(toPar)}${t.complete ? '' : ` after ${t.played}`}`}
      </p>
    </>
  );
}
