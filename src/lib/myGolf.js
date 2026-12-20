// The Golf tab's home and its My golf screens (Tournaments, Leagues, Casual
// rounds): which competitions are active, in what order, what's up next and
// whether today is a game day. Pure, tested in myGolf.test.js.
// Leagues/tournaments come from listMyLeagues() with `s` = leagueSettings:
// { id, name, s, myRole, rounds: [{ id, name, status, date, course }], seasons }.
import { splitLeagues } from './competitions.js';
import { SCORING, SEASONS } from './league/format.js';

export const greeting = (hour = new Date().getHours()) => (hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening');

export const firstName = (name) => (name ?? '').trim().split(/\s+/)[0] || 'golfer';

const isT = (l) => l.s?.kind === 'tournament';

// The next round still to play, on or after today: { date, course, name, id } or null.
export function nextRound(league, today) {
  const open = (league.rounds ?? []).filter((r) => r.status !== 'final' && r.date && r.date >= today);
  return open.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))[0] ?? null;
}

// The latest day it was played (completed lists), or null.
export const lastDate = (league) =>
  (league.rounds ?? [])
    .map((r) => r.date)
    .filter(Boolean)
    .sort()
    .at(-1) ?? null;

// Active ones in date order: today's first, then the next round soonest,
// then any with nothing dated ahead (rounds under way, nothing scheduled)
// in the order given (newest first).
export function sortActive(list, today) {
  const keyed = list.map((l, i) => ({ l, i, next: nextRound(l, today)?.date ?? null }));
  const rank = (x) => (x.next === today ? 0 : x.next ? 1 : 2);
  return keyed
    .sort((a, b) => rank(a) - rank(b) || (a.next && b.next && a.next !== b.next ? (a.next < b.next ? -1 : 1) : 0) || a.i - b.i)
    .map((x) => x.l);
}

// { tournaments: { active, completed }, leagues: { active, completed } }
// (null while loading). Completed: latest played first.
export function competitionLists(leagues, today) {
  if (!leagues) return null;
  const { current, completed } = splitLeagues(leagues, today);
  const byLast = (a, b) => (lastDate(b) ?? '').localeCompare(lastDate(a) ?? '');
  const part = (pick) => ({
    active: sortActive(current.filter(pick), today),
    completed: completed.filter(pick).sort(byLast),
  });
  return { tournaments: part(isT), leagues: part((l) => !isT(l)) };
}

// "2-player scramble", "Individual", "Ryder Cup".
function who(s) {
  if (s.unit === 'ryder') return 'Ryder Cup';
  if (s.unit === 'teams') return `${s.teamSize}-player ${s.scoring !== 'match' && s.teamScore === 'scramble' ? 'scramble' : 'teams'}`;
  return 'Individual';
}
// "Net stroke play", "Gross Stableford".
function how(s) {
  const label = SCORING[s.scoring]?.label ?? '';
  return `${s.net ? 'Net' : 'Gross'} ${label === 'Stableford' ? label : label.toLowerCase()}`;
}

// A tournament's line: "2-player scramble · Net stroke play".
export const tournamentLine = (s) => `${who(s)} · ${how(s)}`;

// A league card's two lines: "Individual net Stableford", "Season points".
export function leagueLines(s) {
  const h = how(s);
  return [`${who(s)} ${h.charAt(0).toLowerCase()}${h.slice(1)}`, SEASONS[s.season]?.label ?? null];
}

const asDate = (date) => new Date(`${date}T12:00:00`);

// The date tile: { month: 'DEC', day: '26' }.
export function dateParts(date) {
  const d = asDate(date);
  return { month: d.toLocaleDateString('en-US', { month: 'short' }).toUpperCase(), day: String(d.getDate()) };
}

// A row's date line: "Today", "Tomorrow", "Sat, Dec 26" (a year only when not this one).
export function dayLabel(date, today) {
  if (!date) return null;
  if (date === today) return 'Today';
  const t = asDate(today);
  t.setDate(t.getDate() + 1);
  if (date === t.toLocaleDateString('en-CA')) return 'Tomorrow';
  const d = asDate(date);
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', ...(date.slice(0, 4) !== today.slice(0, 4) ? { year: 'numeric' } : {}) });
}

// Home's "Up next": the nearest round after today I'm in. upcoming =
// homeLeagueStatus().upcoming (next 7 days, my group, sorted by day); past
// that week, the next dated round of a league I play in (not just watch).
// { date, title, sub, leagueId, eventId } or null.
export function upNext({ upcoming = [], leagues = [], today }) {
  const soon = upcoming.find((u) => u.event.date > today);
  if (soon)
    return {
      date: soon.event.date,
      title: soon.leagueName,
      sub: [soon.event.course?.name, soon.event.name].filter(Boolean).join(' · '),
      leagueId: soon.leagueId,
      eventId: soon.event.id,
    };
  const later = (leagues ?? [])
    .filter((l) => l.myRole !== 'watching')
    .map((l) => {
      const r = (l.rounds ?? []).filter((x) => x.status !== 'final' && x.date > today).sort((a, b) => (a.date < b.date ? -1 : 1))[0];
      return r && { date: r.date, title: l.name, sub: [r.course, r.name].filter(Boolean).join(' · '), leagueId: l.id, eventId: r.id ?? null };
    })
    .filter(Boolean)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return later[0] ?? null;
}

// Game day: Home's cards (lib/homeRound.js, already in order) split into the
// big card (a round to tee off or resume), the other playable ones, and
// finished ones still waiting (settle up / view the board). No playable
// card means the everyday home.
export function gameDay(cards) {
  const playing = cards.filter((c) => !c.finished);
  return { top: playing[0] ?? null, others: playing.slice(1), done: cards.filter((c) => c.finished) };
}

// Today's Tee off / Resume shortcut for one league or tournament
// (homeLeagueStatus().today), or null.
export const todayFor = (today, leagueId) => today.find((t) => t.leagueId === leagueId) ?? null;
