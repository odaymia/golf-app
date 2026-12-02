// The lock-screen live leaderboard (iPhone Live Activity; native code in
// ios/App/App/LiveLeaderboard.swift, design in ios/App/ScribbleLive/).
// Only the iPhone app has it: on the website and Android every call does
// nothing. lockScreenBoard is pure and tested.
import { Capacitor, registerPlugin } from '@capacitor/core';
import { supabase } from './supabase.js';

const Live = registerPlugin('LiveLeaderboard');

export const liveLeaderboardSupported = () => Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios';

const toPar = (n) => (n == null ? '–' : n === 0 ? 'E' : n > 0 ? `+${n}` : String(n));

// "Mike Torres" -> "Mike T." (lock-screen rows are narrow).
export const shortName = (name = '') => {
  const parts = name.trim().split(/\s+/);
  if (parts.length < 2 || name.includes('&')) return name.trim().slice(0, 18);
  return `${parts[0]} ${parts.at(-1)[0].toUpperCase()}.`;
};

// Every started row of a round's board, formatted for the lock screen, with
// the member ids on each row (the server picks each phone's own row).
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

// A round's board (computeEvent's result.board) -> what the lock screen
// shows: the top `limit` rows, with your row swapped in last if you're
// further down. meIds: your member id(s); a team row counts if you're on it.
// Returns null when nobody has a score yet.
export function lockScreenBoard(board, meIds, { stableford = false, limit = 4 } = {}) {
  const mine = new Set(meIds ?? []);
  const rows = boardRows(board, { stableford }).map(({ ids, ...r }) => ({ ...r, me: ids.some((id) => mine.has(id)) }));
  if (!rows.length) return null;
  const meRow = rows.find((r) => r.me) ?? null;
  let top = rows.slice(0, limit);
  if (meRow && !top.includes(meRow)) top = [...rows.slice(0, limit - 1), meRow];
  return {
    rows: top,
    myPos: meRow?.pos ?? null,
    myScore: meRow?.score ?? null,
    myThru: meRow?.thru ?? null,
  };
}

// What was last sent per round, so unchanged boards aren't sent again.
const last = new Map();
const tokenListeners = new Set();

// Start or update the card for a round (key = event id). status: 'Live' or
// 'Final' (Final ends it, leaving the final board up for 30 minutes).
export async function syncLiveLeaderboard({ key, title, subtitle, board, status = 'Live' }) {
  if (!liveLeaderboardSupported() || !board) return;
  const payload = { key, title, subtitle, status, ...board };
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
// closed). fn({ key, token }); returns an unsubscribe function.
export function onLiveLeaderboardToken(fn) {
  if (!liveLeaderboardSupported()) return () => {};
  tokenListeners.add(fn);
  const handle = Live.addListener('pushToken', fn);
  return () => {
    tokenListeners.delete(fn);
    Promise.resolve(handle).then((h) => h?.remove?.());
  };
}

// Save each card's push token (once, at app start) so the server can send
// it board updates (supabase/live_activities.sql).
let tokensWatched = false;
export function watchLiveLeaderboardTokens() {
  if (tokensWatched || !liveLeaderboardSupported()) return;
  tokensWatched = true;
  onLiveLeaderboardToken(({ key, token, env }) => {
    supabase.rpc('save_live_activity_token', { p_event: key, p_token: token, p_env: env ?? 'production' }).then(() => {});
  });
}

// Tell everyone's lock screens the round's board changed (the
// push-leaderboard Edge Function). Called by any phone or browser after it
// sends scores, so cards move even while their owners' apps are closed. At
// most one call per round every 10 s; the latest board always goes out.
const PUSH_GAP_MS = 10000;
const pushes = new Map(); // eventId -> { at, timer, next }
export function pushLeaderboard({ eventId, board, stableford = false, status = 'Live' }) {
  const rows = boardRows(board, { stableford });
  if (!eventId || !rows.length) return;
  const p = pushes.get(eventId) ?? { at: 0, timer: null, next: null };
  pushes.set(eventId, p);
  p.next = { eventId, rows, status };
  const send = () => {
    p.timer = null;
    p.at = Date.now();
    const body = p.next;
    p.next = null;
    supabase.functions.invoke('push-leaderboard', { body }).catch(() => {});
  };
  if (p.timer) return;
  const wait = PUSH_GAP_MS - (Date.now() - p.at);
  if (wait <= 0) send();
  else p.timer = setTimeout(send, wait);
}
