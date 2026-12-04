// The lock-screen live leaderboard (iPhone Live Activity; native code in
// ios/App/App/LiveLeaderboard.swift, design in ios/App/ScribbleLive/).
// Every kind of round has one: stroke / Stableford boards, match play,
// Ryder Cup (team points + matches) and casual rounds (score + money).
// Only the iPhone app draws it: on the website and Android the sync calls
// do nothing, but any device that enters scores still pushes the board to
// everyone's phones (pushLeaderboard). The row builders are pure and tested.
import { Capacitor, registerPlugin } from '@capacitor/core';
import { supabase } from './supabase.js';
import { matchSummary } from './games/match.js';
import { formatMoney } from './games/money.js';

const Live = registerPlugin('LiveLeaderboard');
export const nativeLive = Live; // shared with pushNotifications.js (a plugin registers once)

export const liveLeaderboardSupported = () => Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios';

const toPar = (n) => (n == null ? '–' : n === 0 ? 'E' : n > 0 ? `+${n}` : String(n));

// "Mike Torres" -> "Mike T." (lock-screen rows are narrow).
export const shortName = (name = '') => {
  const parts = name.trim().split(/\s+/);
  if (parts.length < 2 || name.includes('&')) return name.trim().slice(0, 18);
  return `${parts[0]} ${parts.at(-1)[0].toUpperCase()}.`;
};
const firstNames = (name = '') =>
  name
    .split('&')
    .map((n) => n.trim().split(/\s+/)[0])
    .join('/');

// Positions with ties ("T3") from a sorted list and a "same place" test.
const withPositions = (list, same) => {
  let pos = 0;
  return list.map((x, i) => {
    if (i === 0 || !same(list[i - 1], x)) pos = i + 1;
    const tied = (i > 0 && same(list[i - 1], x)) || (i < list.length - 1 && same(list[i + 1], x));
    return { x, pos: tied ? `T${pos}` : String(pos) };
  });
};

// Rows: { pos, name, score, thru, ids, kind?, extra? }. ids are the player
// ids on the row (the server and cardFromRows find "your" row with them).

// Stroke play / Stableford: computeEvent's result.board.
export function boardRows(board, { stableford = false } = {}) {
  const started = (board ?? []).filter((e) => e.thru > 0 || e.complete);
  return started.map((e, i) => ({
    pos: started.some((o, j) => j !== i && o.position === e.position) ? `T${e.position}` : String(e.position),
    name: shortName(e.name),
    score: stableford ? `${e.value ?? 0} pts` : toPar(e.toPar),
    thru: e.complete ? 'F' : String(e.thru ?? ''),
    ids: e.ids ?? [e.key],
  }));
}

// "6.5" -> "6½"
const points = (n) => `${Math.floor(n)}${n % 1 ? '½' : ''}`.replace(/^0½$/, '½');

// Match play (and Ryder Cup): one row per match, "Mike v Dave · Mike 2UP".
// Ryder Cup adds each side's points this round on top.
export function matchRows(result, { ryder = false, sides = [], members = [] } = {}) {
  const rows = [];
  if (ryder) {
    const names = sides.length ? sides : Object.keys(result?.cup ?? {});
    for (const side of names) {
      rows.push({
        pos: '',
        name: side,
        score: points(result?.cup?.[side] ?? 0),
        thru: '',
        ids: members.filter((m) => m.team === side).map((m) => m.id),
        kind: 'team',
      });
    }
  }
  for (const m of result?.matches ?? []) {
    const s = matchSummary(m.status);
    const lead = s.leader == null ? null : firstNames(m.names[s.leader]).split('/')[0];
    const n = Math.abs(m.status.up);
    const score =
      s.leader == null
        ? m.status.complete
          ? 'Halved'
          : 'AS'
        : m.status.closedOut && m.status.remaining > 0
          ? `${lead} ${n}&${m.status.remaining}`
          : `${lead} ${n}UP`;
    rows.push({
      pos: '',
      name: `${firstNames(m.names[0])} v ${firstNames(m.names[1])}`,
      score,
      thru: m.status.played === 0 ? '' : m.status.complete || m.status.closedOut ? 'F' : String(m.status.played),
      ids: m.sides.flat(),
      kind: 'match',
    });
  }
  return rows;
}

// Any league / tournament round.
export function eventRows(result, settings, members) {
  if (!result) return [];
  if (settings.scoring === 'match') return matchRows(result, { ryder: settings.unit === 'ryder', sides: settings.sides, members });
  return boardRows(result.board, { stableford: settings.scoring === 'stableford' });
}

// Casual round: each player's score to par (gross) and money so far.
// computed: computeRound(round).
export function casualRows(round, computed) {
  const holes = round?.course?.holes ?? [];
  const money = (computed?.games?.length ?? 0) > 0;
  const players = (round?.players ?? [])
    .map((p) => {
      const card = round.scores?.[p.id] ?? [];
      let thru = 0;
      let diff = 0;
      holes.forEach((h, i) => {
        if (card[i] == null) return;
        thru++;
        diff += card[i] - h.par;
      });
      return { p, thru, diff };
    })
    .filter((x) => x.thru > 0)
    .sort((a, b) => a.diff - b.diff || b.thru - a.thru);
  return withPositions(players, (a, b) => a.diff === b.diff).map(({ x, pos }) => ({
    pos,
    name: shortName(x.p.name),
    score: toPar(x.diff),
    thru: x.thru === holes.length ? 'F' : String(x.thru),
    ids: [x.p.id],
    ...(money ? { extra: formatMoney(computed.totals?.[x.p.id] ?? 0, { signed: true }) } : {}),
  }));
}

// What one phone shows: the top `limit` rows, with your row swapped in last
// when you're further down (your match, not your team, in a Ryder Cup).
// Same rule as cardState in supabase/functions/push-leaderboard.
export function cardFromRows(rows, meIds, limit = 4) {
  if (!rows?.length) return null;
  const mine = new Set(meIds ?? []);
  const list = rows.map(({ ids, kind, ...r }) => ({ r: { ...r, me: (ids ?? []).some((id) => mine.has(id)) }, kind }));
  const meRow = list.find((x) => x.r.me && x.kind !== 'team') ?? list.find((x) => x.r.me) ?? null;
  let top = list.slice(0, limit);
  if (meRow && !top.includes(meRow)) top = [...list.slice(0, limit - 1), meRow];
  return {
    rows: top.map((x) => x.r),
    myPos: meRow ? meRow.r.pos || '⛳' : null,
    myScore: meRow?.r.score ?? null,
    myThru: meRow?.r.thru ?? null,
  };
}

// Kept for the first version's callers/tests: a stroke/Stableford board.
export const lockScreenBoard = (board, meIds, { stableford = false, limit = 4 } = {}) =>
  cardFromRows(boardRows(board, { stableford }), meIds, limit);

// The card's score column heading.
export const cardScoreLabel = (settings) =>
  settings.scoring === 'match' ? 'Match' : settings.scoring === 'stableford' ? 'Points' : settings.net ? 'Net' : 'Gross';

// What was last sent per card, so unchanged boards aren't sent again.
const last = new Map();

// Start or update a card. key: the league round's id, or "c:<roundId>" for
// a casual round. status 'Final' ends it (the final board stays 30 min).
export async function syncLiveLeaderboard({ key, title, subtitle, scoreLabel, board, status = 'Live' }) {
  if (!liveLeaderboardSupported() || !board) return;
  const payload = { key, title, subtitle, scoreLabel, status, ...board };
  const sig = JSON.stringify(payload);
  if (last.get(key) === sig) return;
  last.set(key, sig);
  try {
    if (status === 'Final') await Live.end(payload);
    else await Live.start(payload); // start updates the card if it's already up
  } catch (e) {
    last.delete(key);
    console.warn('Live leaderboard', e?.message ?? e);
  }
}

export async function endLiveLeaderboard(key) {
  if (!liveLeaderboardSupported()) return;
  last.delete(key);
  await Live.end({ key }).catch(() => {});
}

// The card's push token (so the server can move it while the app is
// closed). fn({ key, token, env }); returns an unsubscribe function.
export function onLiveLeaderboardToken(fn) {
  if (!liveLeaderboardSupported()) return () => {};
  const handle = Live.addListener('pushToken', fn);
  return () => Promise.resolve(handle).then((h) => h?.remove?.());
}

// Save each card's push token (once, at app start) so the server can send
// it board updates (supabase/live_activities.sql).
let tokensWatched = false;
export function watchLiveLeaderboardTokens() {
  if (tokensWatched || !liveLeaderboardSupported()) return;
  tokensWatched = true;
  onLiveLeaderboardToken(({ key, token, env }) => {
    const p_env = env ?? 'production';
    const call = String(key).startsWith('c:')
      ? supabase.rpc('save_casual_live_token', { p_round: key.slice(2), p_token: token, p_env })
      : supabase.rpc('save_live_activity_token', { p_event: key, p_token: token, p_env });
    call.then(() => {});
  });
}

// Tell everyone's lock screens the round changed (the push-leaderboard
// Edge Function), so cards move even while their owners' apps are closed.
// target: { eventId } or { roundId } (casual). At most one call per round
// every 10 s; the latest rows always go out, and identical rows don't.
const PUSH_GAP_MS = 10000;
const pushes = new Map(); // key -> { at, timer, next, sent }
export function pushLeaderboard({ eventId, roundId, rows, status = 'Live' }) {
  const key = eventId ? `e:${eventId}` : roundId ? `c:${roundId}` : null;
  if (!key || !rows?.length) return;
  const p = pushes.get(key) ?? { at: 0, timer: null, next: null, sent: null };
  pushes.set(key, p);
  const body = { ...(eventId ? { eventId } : { roundId }), rows: rows.slice(0, 200), status };
  const sig = JSON.stringify(body);
  if (sig === p.sent && !p.timer) return;
  p.next = { body, sig };
  const send = () => {
    p.timer = null;
    p.at = Date.now();
    const { body: b, sig: s } = p.next;
    p.next = null;
    if (s === p.sent) return;
    p.sent = s;
    supabase.functions.invoke('push-leaderboard', { body: b }).catch(() => {});
  };
  if (p.timer) return;
  const wait = PUSH_GAP_MS - (Date.now() - p.at);
  if (wait <= 0) send();
  else p.timer = setTimeout(send, wait);
}
