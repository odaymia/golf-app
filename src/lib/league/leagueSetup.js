// New league, step by step. Pure: no React, network or storage.
//
// A draft is { name, playing, raw }. `raw` holds every answer as given, even
// one that doesn't apply right now (playoffs while it's two big teams, a
// season type while it's match play), so going back and changing an answer
// never loses another. draftSettings() is what gets saved: the same
// leagues.settings the format page (LeagueBuilder.jsx) makes.
import { defaultLeagueSettings, leagueSettings } from './format.js';
import { leagueFeeCents } from './fees.js';
import { playoffsAllowed } from './playoffs.js';

export const REVIEW = 'review';

// Every step, in order, and when it applies (s: settings as they'd be saved).
const STEPS = [
  { key: 'players', label: 'Players' },
  { key: 'teams', label: 'Teams' },
  { key: 'scoring', label: 'Scoring' },
  { key: 'season', label: 'Season', when: (s) => s.scoring !== 'match' },
  { key: 'handicaps', label: 'Handicaps', when: (s) => s.net },
  { key: 'payouts', label: 'Payouts', when: (s) => s.scoring !== 'match' },
  { key: 'playoffs', label: 'Playoffs', when: playoffsAllowed },
];

export const TEAM_TYPES = {
  individual: { patch: { unit: 'individual' }, label: 'Singles', help: 'Everyone plays their own ball and is ranked on their own.' },
  teams2: { patch: { unit: 'teams', teamSize: 2 }, label: 'Teams of 2', help: 'Partners for the season. Each pair is one line in the standings.' },
  teams4: { patch: { unit: 'teams', teamSize: 4 }, label: 'Teams of 4', help: 'Foursomes for the season. Each team is one line in the standings.' },
  ryder: { patch: { unit: 'ryder' }, label: 'Two big teams', help: 'Ryder Cup style: two sides play matches against each other all season. Every match won is points for your side.' },
};
export const teamType = (s) => (s.unit === 'teams' ? `teams${s.teamSize}` : s.unit);

export const newLeagueDraft = () => ({ name: '', playing: true, raw: defaultLeagueSettings() });

// The settings every step shows: complete, with only combinations that fit.
export const draftView = (d) => leagueSettings(d.raw);

// Change some answers.
export function changeDraft(d, patch) {
  const raw = { ...d.raw, ...patch };
  // Custom points start from the table on screen, not an earlier one.
  if (patch.pointsPreset === 'custom' && !patch.pointsTable) raw.pointsTable = draftView(d).pointsTable;
  return { ...d, raw };
}

export const leagueSteps = (d) => {
  const s = draftView(d);
  return STEPS.filter((x) => !x.when || x.when(s));
};

// What needs fixing on a step, in plain English.
export function stepProblems(d, key) {
  const s = draftView(d);
  if (key === 'teams' && s.unit === 'ryder') {
    const [a, b] = s.sides.map((x) => x.trim());
    return !a || !b || a === b ? ['Give the two teams different names.'] : [];
  }
  if (key === 'season' && s.season === 'points' && !s.pointsTable.some((n) => n > 0)) return ['Give at least 1st place some points.'];
  if (key === REVIEW && !d.name.trim()) return ['Give the league a name.'];
  return [];
}

// The settings saved with the league: answers on steps that don't apply are
// left out.
export function draftSettings(d) {
  const raw = { ...d.raw };
  if (draftView(d).scoring === 'match') {
    delete raw.payouts;
    delete raw.roundPayouts;
    delete raw.fee;
  }
  if (leagueFeeCents(raw) > 0) raw.fee = String(raw.fee).trim();
  else delete raw.fee;
  const s = leagueSettings(raw);
  return { ...s, sides: s.sides.map((x) => x.trim()) };
}
