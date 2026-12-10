// League format options: what the builder offers and plain-English labels.
// Pure data + validation, no React.
import { DEFAULT_SIDE_COLORS, normalizeSideColors } from './teamColors.js';
import { defaultStablefordScoring, normalizeScoring } from '../games/stableford.js';
import { normalizePlayoffs } from './playoffs.js';
import { normalizePayouts } from './payouts.js';

export const UNITS = {
  individual: { label: 'Single players', help: 'Everyone plays their own ball and is ranked on their own.' },
  teams: { label: 'Teams', help: 'Fixed teams of 2 or 4. Teams are ranked or play matches against each other.' },
  ryder: {
    label: 'Ryder Cup',
    help: 'Two sides. Each round is a set of matches (1 vs 1 or 2 vs 2). A win is 1 point, a halve ½.',
  },
};

export const SCORING = {
  stroke: { label: 'Stroke play', help: 'Lowest total score wins.' },
  stableford: {
    label: 'Stableford',
    help: 'Points per hole: bogey 1, par 2, birdie 3, eagle 4. Most points wins. A blow-up hole only costs you that hole.',
  },
  match: { label: 'Match play', help: 'Head to head. Win more holes than your opponent to win the match.' },
};

export const SEASONS = {
  points: {
    label: 'Season points',
    help: 'Each week earns points by finish (1st, 2nd…). Most points at the end wins.',
  },
  cumulative: {
    label: 'Season total',
    help: 'Stableford: all your points added up. Stroke play: lowest average score.',
  },
  record: {
    label: 'Win / loss record',
    help: 'Every match is a win, loss or tie. Standings by points (win 2, tie 1 by default).',
  },
  ryder: { label: 'Cup points', help: 'Match points add up for each side over the season. Most points wins the Cup.' },
  total: { label: 'Tournament total', help: 'Every round adds up, live, as it is played.' },
};

// Points by finish, modeled on the FedEx Cup: the winner gets 500 at a
// regular event, the curve drops steeply through the top places, and majors
// pay more (on Tour a major pays 750 to win, i.e. 1.5x).
const FEDEX_SHAPE = [1, 0.6, 0.38, 0.27, 0.22, 0.2, 0.18, 0.17, 0.16, 0.15, 0.14, 0.13, 0.12];

export const POINT_PRESETS = {
  fedex: { label: 'FedEx Cup style', help: '500 to the winner, big drop after the top few.' },
  even: { label: 'Even steps', help: 'Every place is worth 10 more than the one behind it.' },
  custom: { label: 'Custom', help: 'Type your own points for each place.' },
};

// Stableford rules live with the game engine; re-exported for the builder.
export { BONUS_RESULTS, STABLEFORD_PRESETS, STABLEFORD_RESULTS } from '../games/stableford.js';

export const MAJOR_MULTIPLIERS = [1.25, 1.5, 2, 3];

export function presetTable(preset, places) {
  const n = Math.max(1, places);
  if (preset === 'even') return Array.from({ length: n }, (_, i) => (n - i) * 10);
  return Array.from({ length: n }, (_, i) => {
    const f = i < FEDEX_SHAPE.length ? FEDEX_SHAPE[i] : Math.max(0.02, FEDEX_SHAPE.at(-1) - (i - FEDEX_SHAPE.length + 1) * 0.01);
    return Math.round(500 * f);
  });
}

// Players per team. A team of 8 plays as two foursomes.
export const teamSizes = (kind = 'league') => (kind === 'tournament' ? [2, 4, 8] : [2, 4]);

// How many of a team's scores count on each hole (stroke play, Stableford):
// teamScore 'bestBall' = 1, 'best2' / 'best3' / 'best4' = that many added up,
// 'aggregate' = everyone's. A team with fewer players counts all of them.
export function ballsCounted(teamScore, teamSize) {
  if (teamScore === 'aggregate') return teamSize;
  const n = Number(/^best([2-9])$/.exec(teamScore)?.[1] ?? 1);
  return Math.min(n, teamSize);
}

// Scramble (one team ball) fits teams of 2 or 4.
export const scrambleSizes = [2, 4];

export const teamScoreOptions = (teamSize) => [
  ['bestBall', 'Best 1'],
  ...[2, 3, 4].filter((n) => n < teamSize).map((n) => [`best${n}`, `Best ${n}`]),
  ['aggregate', `All ${teamSize}`],
  ...(scrambleSizes.includes(teamSize) ? [['scramble', 'Scramble']] : []),
];

export function teamScoreHelp(teamScore, teamSize) {
  if (teamScore === 'scramble')
    return teamSize === 4
      ? 'One ball per team: everyone hits, the team picks the best shot. One score per hole. Team handicap 25% + 20% + 15% + 10% of the players’ handicaps, lowest first.'
      : 'One ball per team: both hit, the team picks the best shot. One score per hole. Team handicap 35% of the lower handicap + 15% of the higher.';
  const n = ballsCounted(teamScore, teamSize);
  if (n === teamSize) return 'Everyone’s score on the team is added up on each hole.';
  return n === 1 ? 'The best score on the team counts on each hole.' : `The team’s best ${n} scores on each hole are added up.`;
}

// How many finishing places get points: players, or teams in a team league.
export function placesFor(settings) {
  const field = Math.max(2, settings.fieldSize ?? 8);
  return settings.unit === 'teams' ? Math.max(2, Math.ceil(field / settings.teamSize)) : field;
}

// Points table for a round: regular, or scaled up for a major.
export function tableForTier(settings, tier) {
  const base = settings.pointsTable ?? [];
  if (tier !== 'major') return base;
  const mult = settings.majorMultiplier ?? 1.5;
  return base.map((p) => Math.round(p * mult));
}

// Which scoring and season choices fit each unit.
// Tournaments play stroke play or Stableford (or a Ryder Cup of matches),
// and their standings are the running total across rounds.
export function scoringOptions(unit, kind = 'league') {
  if (unit === 'ryder') return ['match'];
  return kind === 'tournament' ? ['stroke', 'stableford'] : ['stroke', 'stableford', 'match'];
}

export function seasonOptions(unit, scoring, kind = 'league') {
  if (unit === 'ryder') return ['ryder'];
  if (kind === 'tournament') return ['total'];
  if (scoring === 'match') return ['record'];
  return ['points', 'cumulative'];
}

export function defaultLeagueSettings() {
  return {
    kind: 'league', // league | tournament
    rounds: 1, // tournaments: how many rounds (days) are planned
    unit: 'individual',
    teamSize: 2,
    sides: ['USA', 'Europe'],
    sideColors: DEFAULT_SIDE_COLORS, // Ryder Cup: one per side (teamColors.js)
    scoring: 'stroke',
    net: true,
    teamScore: 'bestBall', // bestBall | best2 | best3 | best4 | aggregate (ballsCounted) | scramble (one team ball)
    teamNames: true, // team formats: teams pick their own name at sign-up (false = the organizer names them)
    season: 'points',
    fieldSize: 8, // players in the league; sets how many places earn points
    pointsPreset: 'fedex',
    pointsTable: presetTable('fedex', 8),
    majorMultiplier: 1.5,
    stableford: defaultStablefordScoring(),
    bestOf: null, // count only the best N weeks (points / cumulative)
    record: { win: 2, tie: 1, loss: 0 },
    handicap: {
      mode: 'index', // each player's own index (the only mode; see leagueHandicap.js)
      allowance: 100,
      maxHandicap: null,
      offLow: true, // match play: strokes off the low player in each match
    },
  };
}

// Saved settings -> complete settings. Leagues made before presets existed
// keep their own points table as a custom one.
export function leagueSettings(raw = {}) {
  const legacy = raw.pointsTable && !raw.pointsPreset ? { pointsPreset: 'custom', fieldSize: raw.pointsTable.length } : {};
  return normalizeSettings({ ...defaultLeagueSettings(), ...raw, ...legacy });
}

// Keep settings consistent after any change in the builder.
export function normalizeSettings(s) {
  const out = { ...s, handicap: { ...s.handicap }, record: { ...s.record } };
  out.stableford = normalizeScoring(s.stableford);
  out.sideColors = normalizeSideColors(s.sideColors);
  const kind = out.kind === 'tournament' ? 'tournament' : 'league';
  out.kind = kind;
  if (!scoringOptions(out.unit, kind).includes(out.scoring)) out.scoring = scoringOptions(out.unit, kind)[0];
  if (!seasonOptions(out.unit, out.scoring, kind).includes(out.season))
    out.season = seasonOptions(out.unit, out.scoring, kind)[0];
  out.rounds = Math.max(1, Math.min(10, Math.round(out.rounds ?? 1)));
  out.handicap.mode = 'index'; // old 'league' handicaps are gone (leagueHandicap.js)
  if (!/^(aggregate|best[2-4]|scramble)$/.test(out.teamScore)) out.teamScore = 'bestBall';
  if (out.unit !== 'teams') out.teamSize = 2;
  if (!teamSizes(kind).includes(out.teamSize)) out.teamSize = 2;
  if (out.teamScore === 'scramble' && !scrambleSizes.includes(out.teamSize)) out.teamScore = 'bestBall';
  out.teamNames = out.teamNames !== false;
  // Playoffs after the season (league/playoffs.js) and default payouts for
  // every round by tier (league/payouts.js roundPayouts); leagues only.
  out.playoffs = normalizePlayoffs(s.playoffs);
  if (kind === 'tournament' || out.unit === 'ryder') out.playoffs.on = false;
  out.roundPayouts = { regular: normalizePayouts(s.roundPayouts?.regular), major: normalizePayouts(s.roundPayouts?.major) };
  // Keep one points row per finishing place.
  const places = placesFor(out);
  const table = out.pointsTable ?? [];
  if (out.pointsPreset !== 'custom') out.pointsTable = presetTable(out.pointsPreset ?? 'fedex', places);
  else if (table.length !== places)
    out.pointsTable = Array.from({ length: places }, (_, i) => table[i] ?? 0);
  return out;
}

// The one line under a league's name: "Net Stableford · Season points".
export function shortFormat(s) {
  if (s.unit === 'ryder') return `${s.sides[0]} vs ${s.sides[1]} · ${s.net ? 'net' : 'gross'} match play`;
  const how = `${s.net ? 'Net' : 'Gross'} ${s.scoring === 'stableford' ? 'Stableford' : SCORING[s.scoring].label.toLowerCase()}`;
  const counted = ballsCounted(s.teamScore, s.teamSize);
  const teams =
    s.unit !== 'teams'
      ? null
      : s.scoring !== 'match' && s.teamScore === 'scramble'
        ? `${s.teamSize}-player scramble`
        : `${s.teamSize}-player teams${s.scoring !== 'match' && counted > 1 && counted < s.teamSize ? `, best ${counted} count` : ''}`;
  return [how, teams, s.kind === 'tournament' ? null : s.season === 'points' ? 'Season points' : SEASONS[s.season].label].filter(Boolean).join(' · ');
}

export function describeLeague(s) {
  const who =
    s.unit === 'ryder'
      ? `Ryder Cup: ${s.sides[0]} vs ${s.sides[1]}`
      : s.unit === 'teams'
        ? `${s.teamSize}-player ${s.scoring !== 'match' && s.teamScore === 'scramble' ? 'scramble teams' : 'teams'}`
        : 'Single players';
  const how = `${s.net ? 'Net' : 'Gross'} ${SCORING[s.scoring].label.toLowerCase()}`;
  if (s.kind === 'tournament') {
    const rounds = s.rounds > 1 ? `${s.rounds} rounds` : 'One day';
    return `${who} · ${how} · ${rounds}`;
  }
  const season = SEASONS[s.season].label;
  return `${who} · ${how} · ${season}`;
}
