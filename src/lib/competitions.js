// Golf → My golf (Tournaments, Leagues, Casual rounds) lists what's on now or
// coming up; finished ones go on each screen's second tab (lib/myGolf.js,
// components/golf/MyGolf.jsx). Pure, tested.
import { activeCasualRounds } from './homeRound.js';

export const QUIET_DAYS = 30;

const addDays = (date, days) => {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

// A league or tournament is completed when it has rounds, every one is final,
// and nothing more is coming: a tournament has played all its planned rounds,
// or (a league, which has no planned end, or a tournament that never added
// its last round) the latest round was more than 30 days ago.
// league.rounds: [{ status, date: 'YYYY-MM-DD' }] (null when unknown: then it
// stays current). today: 'YYYY-MM-DD'.
export function isCompleted(league, today) {
  const rounds = league.rounds;
  if (!rounds?.length) return false;
  if (rounds.some((r) => r.status !== 'final')) return false;
  if (league.s?.kind === 'tournament' && rounds.length >= (league.s.rounds ?? 1)) return true;
  const last = rounds.map((r) => r.date).filter(Boolean).sort().at(-1);
  return !!last && addDays(last, QUIET_DAYS) < today;
}

// { current, completed }, each newest first as given.
export function splitLeagues(leagues, today) {
  const current = [];
  const completed = [];
  for (const l of leagues ?? []) (isCompleted(l, today) ? completed : current).push(l);
  return { current, completed };
}

// Casual rounds: current = still being played (homeRound's rule: not final
// and touched in the last day); the rest are completed, newest first.
export function splitCasual(rounds, now = Date.now()) {
  const current = activeCasualRounds(rounds, now);
  const ids = new Set(current.map((r) => r.id));
  const completed = (rounds ?? []).filter((r) => !ids.has(r.id)).sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
  return { current, completed };
}

export const todayString = (now = new Date()) =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
