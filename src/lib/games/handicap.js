// Handicap math (World Handicap System style).
// A plus handicap is stored as a negative index: +2.1 -> -2.1.

// Round to nearest whole number, .5 away from zero, ignoring float noise
// like 14.499999999.
export function roundHandicap(x) {
  const clean = Number(x.toFixed(6));
  return Math.sign(clean) * Math.round(Math.abs(clean)) + 0;
}

// Course Handicap = Index x (Slope / 113) + (Course Rating - Par)
export function courseHandicap(index, slope, rating, par) {
  return roundHandicap(index * (slope / 113) + (rating - par));
}

// Playing handicaps for everyone in the round.
// allowance: percent of course handicap (100 = full).
// offLow: everyone plays off the low man (low man gets 0 strokes).
export function playingHandicaps(players, tee, par, { allowance = 100, offLow = false } = {}) {
  const result = {};
  for (const p of players) {
    const ch = courseHandicap(Number(p.index) || 0, tee.slope, tee.rating, par);
    result[p.id] = roundHandicap((ch * allowance) / 100);
  }
  if (offLow && players.length > 0) {
    const low = Math.min(...Object.values(result));
    for (const id of Object.keys(result)) result[id] -= low;
  }
  return result;
}

// Strokes a player gets on one hole. holeHcp is the hole's stroke index
// (1 = hardest). Plus handicaps give strokes back on the easiest holes.
export function strokesOnHole(playingHcp, holeHcp, holeCount = 18) {
  if (playingHcp >= 0) {
    const base = Math.floor(playingHcp / holeCount);
    const extra = playingHcp % holeCount;
    return base + (holeHcp <= extra ? 1 : 0);
  }
  const plus = -playingHcp;
  const base = Math.floor(plus / holeCount);
  const extra = plus % holeCount;
  return 0 - (base + (holeHcp > holeCount - extra ? 1 : 0));
}

// { playerId: [strokes on hole 1, ..., hole N] }
export function strokeTable(playing, holes) {
  const table = {};
  for (const [id, ph] of Object.entries(playing)) {
    table[id] = holes.map((h) => strokesOnHole(ph, h.hcp, holes.length));
  }
  return table;
}

// Team handicap for one-ball formats, from the players' playing handicaps
// (USGA recommended allowances, lowest handicap first):
//   2-player scramble 35% + 15%; 3-player 30% + 20% + 10%;
//   4-player 25% + 20% + 15% + 10%; foursomes half the total.
export const SCRAMBLE_PERCENT = { 3: [30, 20, 10], 4: [25, 20, 15, 10] };

export function teamHandicap(format, handicaps) {
  const sorted = [...handicaps].sort((x, y) => x - y);
  const [lo, hi] = sorted;
  if (format === 'scramble') {
    if (sorted.length <= 2) return Math.round(0.35 * lo + 0.15 * (hi ?? lo));
    const pct = SCRAMBLE_PERCENT[Math.min(4, sorted.length)];
    return Math.round(pct.reduce((t, p, i) => t + p * sorted[i], 0) / 100);
  }
  return Math.round(((lo ?? 0) + (hi ?? 0)) / 2);
}
