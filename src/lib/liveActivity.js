// The lock-screen live leaderboard (iPhone Live Activity; native code in
// ios/App/App/LiveLeaderboard.swift, design in ios/App/ScribbleLive/).
// Only the iPhone app has it: on the website and Android every call does
// nothing. lockScreenBoard is pure and tested.
import { Capacitor, registerPlugin } from '@capacitor/core';

const Live = registerPlugin('LiveLeaderboard');

export const liveLeaderboardSupported = () => Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios';

const toPar = (n) => (n == null ? '–' : n === 0 ? 'E' : n > 0 ? `+${n}` : String(n));

// "Mike Torres" -> "Mike T." (lock-screen rows are narrow).
export const shortName = (name = '') => {
  const parts = name.trim().split(/\s+/);
  if (parts.length < 2 || name.includes('&')) return name.trim().slice(0, 18);
  return `${parts[0]} ${parts.at(-1)[0].toUpperCase()}.`;
};

// A round's board (computeEvent's result.board) -> what the lock screen
// shows: the top `limit` rows, with your row swapped in last if you're
// further down. meIds: your member id(s); a team row counts if you're on it.
// Returns null when nobody has a score yet.
export function lockScreenBoard(board, meIds, { stableford = false, limit = 4 } = {}) {
  const started = (board ?? []).filter((e) => e.thru > 0 || e.complete);
  if (!started.length) return null;
  const mine = new Set(meIds ?? []);
  const rows = started.map((e, i) => ({
    pos: started.some((o, j) => j !== i && o.position === e.position) ? `T${e.position}` : String(e.position),
    name: shortName(e.name),
    score: stableford ? `${e.value ?? 0} pts` : toPar(e.toPar),
    thru: e.complete ? 'F' : String(e.thru ?? ''),
    me: (e.ids ?? [e.key]).some((id) => mine.has(id)),
  }));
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
