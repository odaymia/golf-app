// New tournament, step by step, and what's left to set up in each round
// afterwards. Pure: no React, network or storage.
//
// A draft holds everything entered so far, so moving between steps (or
// changing an earlier answer) never loses anything:
//   rounds[i] = { id, name, date, pick, format, split, points }
// where null / undefined means "not chosen, follow the default": the day
// after the round before, the same course as the round before, four-ball
// (singles on the last day). Ten rounds are always kept; only the first
// `settings.rounds` count.
import { foursomesForMatches, defaultSplit, isSplit, parseSplit, resplitMatchups, roundFormatText, sideSize, splitProblem, splitText } from './ryder.js';
import { leagueSettings, scoringOptions } from './format.js';
import { matchFormat, MATCH_FORMATS } from './event.js';
import { courseProblems } from '../roundSetup.js';
import { orderEvents } from './season.js';
import { tournamentDateProblem } from '../plans.js';
import { flightsFit, normalizeFlights } from './flights.js';

export const MAX_ROUNDS = 10;
export const SETUP_STEPS = ['Players', 'Rounds', 'Courses', 'Formats', 'Teams'];
export const REVIEW_STEP = SETUP_STEPS.length;

// Real UUIDs (they become database ids).
export function uuid() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const b = globalThis.crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  return [...b].map((x, i) => ([4, 6, 8, 10].includes(i) ? '-' : '') + x.toString(16).padStart(2, '0')).join('');
}

export function addDays(iso, n) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function newDraft(today) {
  return {
    setupId: uuid(), // saved with the tournament, so sending it twice never makes two
    today,
    name: '',
    playing: true,
    team: 'individual', // TEAM_TYPES; a match play tournament is always a Ryder Cup
    settings: leagueSettings({ kind: 'tournament' }), // fieldSize, rounds, scoring, net, sides, …
    rounds: Array.from({ length: MAX_ROUNDS }, () => ({ id: uuid(), name: null, date: null, pick: undefined, format: null, split: null, points: 1 })),
  };
}

// --- Who plays -------------------------------------------------------------

export const TEAM_TYPES = {
  individual: { unit: 'individual', label: 'Singles', help: 'Everyone plays their own ball and is ranked on their own.' },
  teams2: { unit: 'teams', teamSize: 2, label: 'Teams of 2', help: 'Partners. Each pair is one line on the leaderboard.' },
  teams4: { unit: 'teams', teamSize: 4, label: 'Teams of 4', help: 'Foursomes. Each team is one line on the leaderboard.' },
  teams8: { unit: 'teams', teamSize: 8, label: 'Teams of 8', help: 'Two foursomes per team. Each team is one line on the leaderboard.' },
  ryder: { unit: 'ryder', label: 'Ryder Cup', help: 'Two big teams play matches against each other. Every match won is points for your team.' },
};

// The team types that fit how the tournament is scored.
export const teamChoices = (scoring) => Object.keys(TEAM_TYPES).filter((k) => scoringOptions(TEAM_TYPES[k].unit, 'tournament').includes(scoring));

export const teamType = (d) => {
  const fits = teamChoices(d.settings.scoring);
  return fits.includes(d.team) ? d.team : fits[0];
};

// --- Rounds ----------------------------------------------------------------

export const setRound = (d, i, patch) => ({ ...d, rounds: d.rounds.map((r, j) => (j === i ? { ...r, ...patch } : r)) });

const roundName = (d, i) => d.rounds[i].name ?? `Round ${i + 1}`;
// '' = the day was cleared (a problem until one is picked).
const roundDate = (d, i) => d.rounds[i].date ?? (i === 0 ? d.today : roundDate(d, i - 1) && addDays(roundDate(d, i - 1), 1));

// { pick, from }: from = index of the round it follows, or null when it has
// its own. pick: { course, teeIdx, notes } or null (none yet).
function roundPick(d, i) {
  const own = d.rounds[i].pick;
  if (own !== undefined) return { pick: own, from: null };
  for (let j = i - 1; j >= 0; j--) if (d.rounds[j].pick) return { pick: d.rounds[j].pick, from: j };
  return { pick: null, from: null };
}

// The first `rounds` rounds with their defaults filled in.
export function plannedRounds(d) {
  const n = d.settings.rounds;
  return d.rounds.slice(0, n).map((r, i) => {
    const { pick, from } = roundPick(d, i);
    const holes = pick?.course?.holes?.length ?? 18;
    return {
      id: r.id,
      name: roundName(d, i),
      date: roundDate(d, i),
      pick,
      sameAs: from,
      holes,
      format: r.format ?? (n > 1 && i === n - 1 ? 'singles' : 'fourball'),
      split: fitSplit(r.split, holes),
      points: r.points,
    };
  });
}

// Stretches that cover the course being played (a 9-hole course after an
// 18-hole plan starts over from the usual thirds).
const fitSplit = (split, n) => (split?.length && split.at(-1).to === n ? split : defaultSplit(n));

// A course as a round saves it: name, holes and the tee played.
export function courseSnapshot({ course, teeIdx }) {
  const raw = course.tees[teeIdx] ?? course.tees[0];
  return { key: course.id, name: course.name.trim(), holes: course.holes, tee: { name: raw.name, rating: Number(raw.rating), slope: Number(raw.slope) } };
}

// A course as it's kept on the phone (typed ratings and slopes as numbers).
export const cleanCourse = (c) => ({ ...c, name: c.name.trim(), tees: c.tees.map((t) => ({ ...t, rating: Number(t.rating), slope: Number(t.slope) })) });

export function pickProblem(pick) {
  if (!pick?.course) return 'Pick a course: search for it, or type its name and add it as a new course.';
  return courseProblems(pick.course, courseSnapshot(pick).tee)[0] ?? null;
}

const formatText = (r) => (r.format === 'split' ? splitText(r.split) : r.format);

// --- Checking and sending ----------------------------------------------------

// What needs fixing on a step, in plain English.
export function stepProblems(d, step) {
  const rounds = plannedRounds(d);
  const { sides, scoring } = d.settings;
  if (step === 2) {
    const out = [];
    rounds.forEach((r, i) => {
      const label = r.name.trim() || `Round ${i + 1}`;
      const course = pickProblem(r.pick);
      if (!r.date) out.push(`${label}: pick a day.`);
      else if (rounds[i - 1]?.date && r.date < rounds[i - 1].date) out.push(`${label} is before the round above it. Put the rounds in the order they’re played.`);
      if (course) out.push(`${label}: ${r.pick?.course ? course : 'pick a course.'}`);
      const limit = tournamentDateProblem(rounds.slice(0, i).map((x) => x.date), r.date); // only while plans are on
      if (limit) out.push(`${label}: ${limit}`);
    });
    return out;
  }
  if (step === 3 && scoring === 'match')
    return rounds.flatMap((r) => {
      const p = r.format === 'split' ? splitProblem(r.split, r.holes) : null;
      return p ? [`${r.name}: ${p}`] : [];
    });
  if (step === 4 && teamType(d) === 'ryder') {
    const [a, b] = sides.map((s) => s.trim());
    return !a || !b || a === b ? ['Give the two teams different names.'] : [];
  }
  if (step === 4) {
    const { teamSize } = TEAM_TYPES[teamType(d)];
    const { fieldSize } = d.settings;
    if (teamSize && fieldSize <= teamSize) return [`${fieldSize} players is only one team of ${teamSize}. Pick smaller teams, or go back to Players and add more.`];
  }
  if (step === REVIEW_STEP) return d.name.trim() ? [] : ['Give the tournament a name.'];
  return [];
}

// The settings saved with the tournament.
export function draftSettings(d) {
  const t = TEAM_TYPES[teamType(d)];
  const s = leagueSettings({
    ...d.settings,
    unit: t.unit,
    teamSize: t.teamSize ?? 2,
    sides: d.settings.sides.map((x) => x.trim()),
    setupId: d.setupId,
  });
  if (s.scoring === 'match') delete s.payouts; // payouts are by finishing place
  if (!flightsFit(s) || !normalizeFlights(s.flights).count) delete s.flights;
  else s.flights = normalizeFlights(s.flights);
  return s;
}

// The rounds to create, ready for createTournament (leagueApi.js).
export function draftEvents(d) {
  const match = d.settings.scoring === 'match';
  return plannedRounds(d).map((r, i) => ({
    id: r.id,
    name: r.name.trim() || `Round ${i + 1}`,
    date: r.date,
    course: courseSnapshot(r.pick),
    ...(match ? { matchFormat: formatText(r), matchPoints: r.format === 'split' ? 1 : r.points } : {}),
  }));
}

// --- After it's created --------------------------------------------------------

const hasScores = (data, eventId) => Object.keys(data.scores?.[eventId] ?? {}).length > 0;

// Players with at least one hole scored in a round. A card with every hole
// empty (opened, or cleared again) doesn't count, so it never locks the course.
export function scoredPlayers(scores, eventId) {
  return Object.entries(scores?.[eventId] ?? {})
    .filter(([, gross]) => Array.isArray(gross) && gross.some((g) => g != null && g !== ''))
    .map(([id]) => id);
}

// One tab per round, in playing order, then the planned rounds that don't
// exist yet (event: null). ready: its matches (Ryder Cup) or groups are set.
export function roundTabs(settings, events) {
  const ordered = orderEvents(events);
  const tabs = ordered.map((e) => ({
    key: e.id,
    event: e,
    name: e.name,
    ready: e.status === 'final' || e.matchups.length > 0 || (settings.unit !== 'ryder' && (e.groups ?? []).length > 0),
  }));
  for (let i = ordered.length; i < (settings.rounds ?? 1); i++) tabs.push({ key: `new-${i}`, event: null, name: `Round ${i + 1}`, ready: false });
  return tabs;
}

// Should the organizer land on Set up? A Ryder Cup until every round has its
// matches (nobody can score without them); anything else only until the
// first score is in.
export function opensOnSetup(settings, data) {
  const tabs = roundTabs(settings, data.events);
  if (settings.unit === 'ryder') return !data.events.length || data.events.some((e) => !e.matchups.length);
  return settings.kind === 'tournament' && tabs.some((t) => !t.ready) && !data.events.some((e) => e.status === 'final' || hasScores(data, e.id));
}

// A round's match format as the editor holds it.
export function eventFormat(event) {
  const n = event.course?.holes?.length ?? 18;
  return isSplit(event.matchFormat)
    ? { format: 'split', split: parseSplit(event.matchFormat, n), points: 1 }
    : { format: event.matchFormat ?? (event.matchups[0] ? matchFormat(event.matchups[0]) : 'fourball'), split: defaultSplit(n), points: event.matchPoints ?? 1 };
}

// Changing a Ryder Cup round's format: { patch } to save, or { problem }.
// Matches already set keep their players: a split round's are rebuilt with
// the same pairs, 2 vs 2 formats swap freely.
export function formatChange(event, { format, split, points }) {
  const n = event.course?.holes?.length ?? 18;
  const was = eventFormat(event);
  const set = event.matchups.length > 0;
  if (format === 'split') {
    const problem = splitProblem(split, n);
    if (problem) return { problem };
    if (set && was.format !== 'split') return { problem: 'Remove this round’s matches first to make it a split round.' };
    const patch = { matchFormat: splitText(split), matchPoints: 1 };
    if (set) {
      patch.matchups = resplitMatchups(event.matchups, split);
      patch.groups = foursomesForMatches(patch.matchups);
    }
    return { patch };
  }
  if (set && was.format === 'split') return { problem: 'Remove this round’s matches first to change it from a split round.' };
  if (set && sideSize(was.format) !== sideSize(format))
    return { problem: `This round already has ${sideSize(was.format) === 1 ? 'singles' : '2 vs 2'} matches. Remove them first to switch it.` };
  const patch = { matchFormat: format, matchPoints: points ?? 1 };
  if (set && was.format !== format) patch.matchups = event.matchups.map((mu) => ({ ...mu, format }));
  return { patch };
}

// Changing a round's course: a split plan made for a different number of
// holes starts over from the usual stretches, with the same pairs.
export function courseChange(event, pick) {
  const course = courseSnapshot(pick);
  const n = course.holes.length;
  if (!isSplit(event.matchFormat) || n === event.course.holes.length) return { course };
  const { patch } = formatChange({ ...event, course }, { format: 'split', split: defaultSplit(n) });
  return { course, ...patch };
}

// "Four-ball · 2 points a match" / "1–6 Scramble · 7–12 …"
export function roundFormatLine({ format, split, points = 1 }, n = 18) {
  if (format === 'split') return roundFormatText(splitText(split), n);
  return `${MATCH_FORMATS[format].short}${points > 1 ? ` · ${points} points a match` : ''}`;
}
