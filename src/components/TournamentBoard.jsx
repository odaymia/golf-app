import { orderEvents } from '../lib/league/season.js';
import { MATCH_FORMATS } from '../lib/league/event.js';
import { useEffect, useRef, useState } from 'react';
import MatchCard from './MatchCard.jsx';
import Leaderboard from './Leaderboard.jsx';
import { MatchDetail } from './ScoreTable.jsx';
import { byStretch, matchLabel } from '../lib/league/ryder.js';
import { useLiveRefresh } from './useLiveRefresh.js';
import { PayoutsRow } from './Payouts.jsx';
import { myStanding } from '../lib/homeRound.js';
import { placeText, pointsText, toParText } from '../lib/display.js';
import { StateNote } from './ui.jsx';

const pts = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, '').replace('.5', '½'));

// "Updated just now", from when the data on screen last changed.
function Updated({ data }) {
  const at = useRef(Date.now());
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    at.current = Date.now();
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 20000);
    return () => clearInterval(t);
  }, [data]);
  const min = Math.floor((now - at.current) / 60000);
  return <p className="hint updated">{data.offline ? 'No connection: last copy on this phone' : min < 1 ? 'Updated just now' : `Updated ${min} min ago`}</p>;
}

// Live tournament leaderboard (stroke play / Stableford) or Ryder Cup board.
export default function TournamentBoard({ computed, data, reload, onOpenEvent, isAdmin = false, meId = null }) {
  const { settings, standings, results } = computed;
  const events = orderEvents(data.events);
  const open = events.some((e) => e.status !== 'final');
  useLiveRefresh(open, reload);

  if (!events.length) return <StateNote title="No rounds yet">Add the first round under Rounds, and the leaderboard starts here.</StateNote>;

  const stableford = settings.scoring === 'stableford';
  const multi = events.length > 1;
  // The round being played (or the last one with scores).
  const latest = [...events].reverse().find((e) => Object.values(results[e.id]?.players ?? {}).some((p) => p.thru > 0)) ?? events[0];
  const me = meId ? myStanding(computed, latest, meId) : null;
  const mine = me?.started && (me.position != null || me.match) && (
    <section className="panel on-pine mine-panel" aria-label="Your position">
      {me.match ? (
        <div className="mine-pos">
          <p className="eyebrow">Your match</p>
          <strong>{me.match.text}</strong>
          <span>
            {me.match.final ? 'Final' : me.thru ? `Thru ${me.thru}` : latest.name} · vs {me.match.opponent}
          </span>
        </div>
      ) : (
        <>
          <div className="mine-pos">
            <p className="eyebrow">{me.team ? 'Your team' : 'Your position'}</p>
            <strong>{me.positionBig}</strong>
          </div>
          <div>
            <strong className="citron">{me.score}</strong>
            <span>{me.scoreLong}</span>
          </div>
          <div>
            <strong>{me.thru}</strong>
            <span>{multi ? 'Holes this round' : 'Holes played'}</span>
          </div>
        </>
      )}
    </section>
  );
  if (settings.unit === 'ryder')
    return (
      <>
        {mine}
        <RyderBoard settings={settings} standings={standings} events={events} results={results} members={data.members} open={open} onOpenEvent={onOpenEvent} />
      </>
    );

  const places = standings.map((r) => r.position);
  const roundText = (round, i) =>
    !round ? `R${i + 1} –` : round.complete ? `R${i + 1} ${stableford ? pointsText(round.value) : toParText(round.toPar)}` : `R${i + 1} ${stableford ? pointsText(round.value) : toParText(round.toPar)} thru ${round.thru}`;
  const rows = standings.map((r) => ({
    key: r.key,
    pos: r.position == null ? '' : placeText(r.position, places),
    name: r.name,
    ids: settings.unit === 'individual' ? [r.key] : data.members.filter((m) => m.team === r.key).map((m) => m.id),
    value: !r.started ? '–' : stableford ? pointsText(r.total) : toParText(r.toPar),
    thru: r.thru ?? '–',
    detail: multi && r.started ? r.rounds.map(roundText).join(', ') : null,
  }));
  const allFinal = events.length >= (settings.rounds ?? 1) && events.every((e) => e.status === 'final');
  return (
    <>
      {mine}
      <Leaderboard
        rows={rows}
        valueLabel={stableford ? 'Pts' : settings.net ? 'Net' : 'Gross'}
        nameLabel={settings.unit === 'individual' ? 'Player' : 'Team'}
        meId={meId}
        members={data.members}
        cards={{ rounds: events.map((e) => ({ id: e.id, name: e.name, holes: e.course.holes, course: e.course, players: results[e.id]?.players ?? {} })), settings, indexes: computed.indexes }}
      />
      <PayoutsRow
        title="Tournament payouts"
        data={data}
        settings={settings}
        entrants={standings.length}
        rows={standings.map((r) => ({ key: r.key, name: r.name, position: r.started ? r.position : null }))}
        final={allFinal}
        meKey={meId}
        isAdmin={isAdmin}
        reload={reload}
      />
      {open ? <Updated data={data} /> : <p className="hint updated">Final</p>}
    </>
  );
}

const roundFormats = (matches) => [...new Set(matches.map((m) => MATCH_FORMATS[m.format].short))].join(' + ');

function RyderBoard({ settings, standings, events, results, members, open, onOpenEvent }) {
  const [card, setCard] = useState(null); // open match (index in the live round)
  const bySide = Object.fromEntries(standings.map((r) => [r.key, r]));
  const [a, b] = settings.sides.map((s) => bySide[s]);
  const live = [...events].reverse().find((e) => results[e.id]?.matches.some((m) => !m.result && m.status.played > 0));
  return (
    <>
      <section className="card cup-board">
        <div>
          <span className="muted">{settings.sides[0]}</span>
          <strong className="side-a-text">{pts(a.total)}</strong>
        </div>
        <span className="cup-vs">Total points</span>
        <div>
          <span className="muted">{settings.sides[1]}</span>
          <strong className="side-b-text">{pts(b.total)}</strong>
        </div>
        {open && (a.projected !== a.total || b.projected !== b.total) && (
          <p className="cup-leading">
            Projected with matches on the course: {settings.sides[0]} {pts(a.projected)}, {settings.sides[1]}{' '}
            {pts(b.projected)}
          </p>
        )}
      </section>

      <section className="card">
        <h3>By round</h3>
        <table className="standings">
          <thead>
            <tr>
              <th className="left">Round</th>
              <th>{settings.sides[0]}</th>
              <th>{settings.sides[1]}</th>
              <th>Matches</th>
            </tr>
          </thead>
          <tbody>
            {events.map((e, i) => {
              const ms = results[e.id]?.matches ?? [];
              return (
                <tr key={e.id} className="clickable" onClick={() => onOpenEvent(e.id)}>
                  <td className="left">
                    {e.name || `Round ${i + 1}`}
                    {e.status === 'final' ? '' : <span className="badge"> · live</span>}
                    {ms[0] && <span className="round-format">{roundFormats(ms)}</span>}
                  </td>
                  <td className="side-a-text">{pts(a.rounds[i])}</td>
                  <td className="side-b-text">{pts(b.rounds[i])}</td>
                  <td className="muted">
                    {ms.filter((m) => m.result).length}/{ms.length}
                  </td>
                </tr>
              );
            })}
            <tr className="total-row">
              <td className="left">Total</td>
              <td className="side-a-text">{pts(a.total)}</td>
              <td className="side-b-text">{pts(b.total)}</td>
              <td />
            </tr>
          </tbody>
        </table>
      </section>

      {live && (
        <section>
          <p className="section-title">On the course · {live.name}</p>
          {byStretch(results[live.id].matches).map(({ m, i }) => (
            <div key={i} className="match-open">
              <MatchCard
                names={m.names}
                status={m.status}
                results={m.results}
                range={m.range ?? null}
                label={matchLabel(m, true)}
                onOpen={() => setCard(card === i ? null : i)}
              />
              {card === i && (
                <MatchDetail
                  match={m}
                  sideNames={settings.sides}
                  holes={live.course.holes}
                  grossOf={(id) => results[live.id].players[id]?.gross ?? []}
                  nameOf={(id) => members.find((x) => x.id === id)?.name ?? '?'}
                  net={settings.net}
                />
              )}
            </div>
          ))}
        </section>
      )}
      {open && <p className="hint center">Live: updates every 20 seconds as groups enter scores.</p>}
    </>
  );
}
