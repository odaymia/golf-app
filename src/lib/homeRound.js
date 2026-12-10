// The home screen's main card: which round to continue, open or start, and
// the numbers to show for it. Pure (tested); every score, position and money
// figure comes from the engines.
import { computeRound } from './games/round.js';
import { matchSummary } from './games/match.js';
import { computeLeague } from './league/season.js';
import { leagueSettings } from './league/format.js';
import { groupOf } from './league/groups.js';
import { firstOpenHole, myGroupIds } from './casualSync.js';
import { cardTotals, placeBig, placeText, pointsText, signedMoney, toParText } from './display.js';

const DAY = 24 * 60 * 60 * 1000;

// Coming up on the home screen: after today, at most 7 days out. Dates are
// 'YYYY-MM-DD' calendar days.
export function isComingUp(date, today, days = 7) {
  if (!date || date <= today) return false;
  const last = new Date(`${today}T12:00:00Z`);
  last.setUTCDate(last.getUTCDate() + days);
  return date <= last.toISOString().slice(0, 10);
}

// Casual rounds still being played, newest first. One nobody has touched for
// a day is left in the history, not pushed as "in progress".
export const activeCasualRounds = (rounds, now = Date.now()) =>
  (rounds ?? []).filter((r) => r.status !== 'final' && now - (r.updatedAt ?? r.createdAt ?? 0) < DAY);

export function casualCard(round, userId) {
  const computed = computeRound(round);
  const me = round.players.find((p) => p.userId && p.userId === userId);
  const mine = myGroupIds(round, userId);
  const card = me ? cardTotals(round.course.holes, round.scores[me.id]) : null;
  const hole = firstOpenHole(round, mine.length ? mine : round.players.map((p) => p.id));
  return {
    key: `c:${round.id}`,
    roundId: round.id,
    started: round.players.some((p) => round.scores[p.id].some((g) => g != null)),
    finished: computed.finished,
    title: round.course.name,
    sub: `Casual round · ${round.players.length} player${round.players.length === 1 ? '' : 's'}`,
    stats: [
      computed.finished ? { label: 'Holes', value: String(computed.holesComplete) } : { label: 'Hole', value: String(hole), circled: true },
      card && { label: 'Gross', value: toParText(card.grossToPar) },
      me && round.games.length > 0 && { label: 'Money', value: signedMoney(computed.totals[me.id]) },
    ].filter(Boolean),
  };
}

// Where I stand in a league / tournament round.
// { position, positionText, score, scoreLabel, thru, hole, match } or null.
export function myStanding({ settings: leagueWide, results, standings, eventSettings }, event, memberId) {
  // Playoff rounds are scored their own way (league/playoffs.js).
  const settings = eventSettings?.[event.id] ?? leagueWide;
  const result = results[event.id];
  const me = result?.players[memberId];
  if (!me) return null;
  const holes = event.course.holes;
  const group = groupOf(event, memberId).filter((id) => result.players[id]);
  const open = holes.findIndex((_, h) => group.some((id) => result.players[id].gross[h] == null));
  const base = {
    thru: me.thru,
    complete: me.thru === holes.length,
    started: group.some((id) => result.players[id].thru > 0),
    hole: open < 0 ? holes.length : open + 1,
    groupDone: open < 0,
  };
  if (settings.scoring === 'match') {
    const at = Math.min(base.hole - 1, holes.length - 1);
    const mine = result.matches.filter((m) => m.sides.flat().includes(memberId));
    const m = mine.find((x) => at >= x.range[0] && at <= x.range[1]) ?? mine.at(-1);
    if (!m) return { ...base, match: null };
    const s = matchSummary(m.status);
    const side = m.sides[0].includes(memberId) ? 0 : 1;
    const text =
      s.leader == null ? (s.big === 'HALVED' ? 'Halved' : 'Tied') : s.leader === side ? s.big.replace('UP', 'up') : s.big.includes('UP') ? `${Math.abs(m.status.up)} down` : s.big;
    return { ...base, match: { text, won: m.status.complete ? s.leader === side : null, opponent: m.names[1 - side], final: s.small === 'final' } };
  }
  const stableford = settings.scoring === 'stableford';
  // A tournament counts every round; a league round stands on its own.
  const board = settings.kind === 'tournament' ? standings.filter((r) => r.started) : result.board;
  const key = settings.unit === 'individual' ? memberId : result.board.find((e) => e.ids.includes(memberId))?.key;
  const row = board.find((e) => e.key === key);
  const places = board.map((e) => e.position);
  return {
    ...base,
    position: row?.position ?? null,
    positionText: placeText(row?.position ?? null, places),
    positionBig: placeBig(row?.position ?? null, places),
    score: !row ? '–' : stableford ? pointsText(settings.kind === 'tournament' ? row.total : row.value) : toParText(row.toPar),
    scoreLabel: stableford ? 'Points' : settings.net ? 'Net' : 'Gross',
    scoreLong: stableford ? 'Points' : settings.net ? 'Net to par' : 'Gross to par',
    team: settings.unit === 'teams' ? row?.name ?? null : null,
  };
}

// item: one of homeLeagueStatus().today; data: loadLeague() or null while it
// loads (then just the name and course).
export function leagueCard(item, data) {
  const base = {
    key: `e:${item.event.id}`,
    leagueId: item.leagueId,
    eventId: item.event.id,
    title: item.leagueName,
    sub: [item.event.course?.name, item.event.name].filter(Boolean).join(' · '),
    started: false,
    finished: false,
    stats: [],
  };
  const event = data?.events.find((e) => e.id === item.event.id);
  if (!event) return base;
  const settings = leagueSettings(data.league.settings);
  const computed = { settings, ...computeLeague({ settings, members: data.members, events: data.events, scores: data.scores }) };
  const s = myStanding(computed, event, item.memberId);
  if (!s || !s.started) return base;
  const scoring = (computed.eventSettings?.[event.id] ?? settings).scoring;
  return {
    ...base,
    started: true,
    finished: s.groupDone,
    stats: [
      s.groupDone ? { label: 'Thru', value: 'F' } : { label: 'Hole', value: String(s.hole), circled: true },
      ...(scoring === 'match'
        ? s.match
          ? [{ label: 'Match', value: s.match.text }]
          : []
        : [
            { label: s.scoreLabel, value: s.score },
            s.position != null && { label: 'Position', value: s.positionBig },
          ]),
    ].filter(Boolean),
  };
}

// Put everything playable in order: rounds under way, then today's rounds
// not started, then a casual round waiting to be settled. First = the card.
export function orderCards(cards) {
  const weight = (c) => (c.started && !c.finished ? 0 : !c.started ? 1 : 2);
  return cards.map((c, i) => ({ c, i })).sort((a, b) => weight(a.c) - weight(b.c) || a.i - b.i).map((x) => x.c);
}
