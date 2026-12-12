// League playoffs after the regular season. Pure: no React, network or storage.
//
// The plan lives in leagues.settings.playoffs (no schema change):
//   { on, format: 'bracket' | 'elimination', qualifiers, tiebreak, scoring,
//     fields, byes, payouts,
//     seeds: [key] | null   frozen from the season standings at "Start playoffs"
//     rounds: [eventId]     the league_events that are playoff rounds, in order
//     decisions: { key: [winnerKey...] }  extra-hole winners the organizer tapped }
// Keys are member ids (single players) or team names (team leagues), the
// same keys as the standings. Ryder Cups and tournaments have no playoffs.
//
// Match play bracket: seeds from the standings; the bracket is the next size
// up of 2, 4, 8, 16... and the top seeds get the byes (12 players: seeds 1-4
// skip the first round). Standard seeding (1 v 16, 8 v 9, ...), so 1 and 2
// can only meet in the final. Normal match play (closeouts like "4 & 3"),
// with the league's net/gross and handicap rules.
//
// Cut after each round (elimination): `fields` is how many are still in at
// the start of each round, e.g. [12, 8, 4] = 12 qualify, 8 play round 2, 4
// play the finals. `byes` top seeds skip round 1 and join in round 2 (so with
// 12/8/4 and 4 byes, seeds 5-12 play round 1 for 4 spots). Each round is
// stroke play or Stableford (`scoring`), scores start fresh every round, and
// the best finish in the finals is the champion.
//
// Ties (tiebreak): 'seed' = a halved bracket match, a tie for the last spot
// or a tie for the title goes to the better season finish; 'extra' = they
// play extra holes and the organizer taps who won (`decisions`).
//
// Finishing places for payouts: champion 1st, runner-up 2nd; a bracket's
// semifinal losers tie for 3rd, quarterfinal losers for 5th, and so on;
// elimination: the finals' order, then those cut in each earlier round, by
// their score in the round they went out (ties share).
import { entityName, rank } from './event.js';
import { normalizePayouts } from './payouts.js';

export const PLAYOFF_FORMATS = {
  bracket: {
    label: 'Match play bracket',
    help: 'Seeded from the standings. Win your match and move on. Top seeds get byes when the field isn’t 4, 8 or 16.',
  },
  elimination: {
    label: 'Cut after each round',
    help: 'Stroke play or Stableford. Only the top finishers move on each round (e.g. 12, then 8, then the final 4).',
  },
};

export const TIEBREAKS = {
  seed: { label: 'Higher seed moves on', help: 'A halved match or a tie for the last spot goes to the better season finish.' },
  extra: { label: 'Extra holes', help: 'Tied players play extra holes; you tap who won.' },
};

export function defaultPlayoffs() {
  return {
    on: false,
    format: 'bracket',
    qualifiers: 8,
    tiebreak: 'seed',
    scoring: 'stroke',
    fields: [8, 4],
    byes: 0,
    payouts: { ...normalizePayouts(), entry: 0, purse: '', places: [50, 30, 10, 10] },
    seeds: null,
    rounds: [],
    decisions: {},
  };
}

export const playoffsAllowed = (settings) => settings.kind !== 'tournament' && settings.unit !== 'ryder';

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

export function normalizePlayoffs(raw) {
  const d = defaultPlayoffs();
  const p = { ...d, ...(raw && typeof raw === 'object' ? raw : {}) };
  p.on = !!p.on;
  p.format = PLAYOFF_FORMATS[p.format] ? p.format : 'bracket';
  p.tiebreak = TIEBREAKS[p.tiebreak] ? p.tiebreak : 'seed';
  p.scoring = p.scoring === 'stableford' ? 'stableford' : 'stroke';
  p.seeds = Array.isArray(p.seeds) && p.seeds.length >= 2 ? p.seeds.map(String) : null;
  p.qualifiers = p.seeds ? p.seeds.length : clamp(Math.round(Number(p.qualifiers) || d.qualifiers), 2, 64);
  // Fields: start with everyone who qualified, each round smaller.
  const fields = [p.qualifiers];
  for (const x of Array.isArray(p.fields) ? p.fields.slice(1) : []) {
    const n = Math.round(Number(x) || 0);
    if (n >= 2 && n < fields.at(-1)) fields.push(n);
  }
  p.fields = fields.slice(0, 6);
  // At least one spot in round 2 is won in round 1.
  p.byes = p.fields.length > 1 ? clamp(Math.round(Number(p.byes) || 0), 0, p.fields[1] - 1) : 0;
  p.payouts = normalizePayouts(p.payouts);
  p.rounds = Array.isArray(p.rounds) ? p.rounds.map((x) => (x == null ? null : String(x))) : [];
  p.decisions = p.decisions && typeof p.decisions === 'object' ? { ...p.decisions } : {};
  return p;
}

// --- Bracket shape -------------------------------------------------------

export function bracketSize(n) {
  let b = 2;
  while (b < n) b *= 2;
  return b;
}

// Seeds in bracket order: 1 v 8, 4 v 5, 2 v 7, 3 v 6 for 8.
export function seedOrder(size) {
  let order = [1, 2];
  while (order.length < size) {
    const n = order.length * 2 + 1;
    order = order.flatMap((s) => [s, n - s]);
  }
  return order;
}

export const byeCount = (n) => bracketSize(n) - n;

export function roundCount(p) {
  return p.format === 'bracket' ? Math.log2(bracketSize(p.qualifiers)) : p.fields.length;
}

export function roundName(p, i) {
  const total = roundCount(p);
  if (i === total - 1) return p.format === 'bracket' ? 'Final' : 'Finals';
  if (p.format === 'bracket' && i === total - 2) return 'Semifinals';
  if (p.format === 'bracket' && i === total - 3) return 'Quarterfinals';
  return `Round ${i + 1}`;
}

// One line for the plan: "Top 12 · match play bracket · seeds 1-4 get byes".
export function describePlayoffs(p) {
  if (!p.on) return 'No playoffs';
  if (p.format === 'bracket') {
    const b = byeCount(p.qualifiers);
    return [`Top ${p.qualifiers}`, 'match play bracket', b ? `seed${b > 1 ? `s 1–${b} get byes` : ' 1 gets a bye'}` : null].filter(Boolean).join(' · ');
  }
  const how = p.scoring === 'stableford' ? 'Stableford' : 'stroke play';
  return [`${p.fields.join(' → ')}`, how, p.byes ? `seed${p.byes > 1 ? `s 1–${p.byes} skip` : ' 1 skips'} round 1` : null].filter(Boolean).join(' · ');
}

// What each elimination round looks like before anyone plays it:
// [{ plays, byes, advance }] (advance 1 = the finals, one champion).
export function eliminationPlan(p) {
  return p.fields.map((n, i) => ({
    plays: i === 0 ? n - p.byes : n,
    byes: i === 0 ? p.byes : 0,
    advance: i + 1 < p.fields.length ? p.fields[i + 1] - (i === 0 ? p.byes : 0) : 1,
  }));
}

// --- Seeds and rounds ----------------------------------------------------

// The top so many in the season standings (ties at the line go by the
// standings order: points, then rounds played).
export function seedsFrom(standings, qualifiers) {
  return standings.slice(0, qualifiers).map((r) => r.key);
}

export const isPlayoffEvent = (settings, eventId) => !!settings.playoffs?.rounds?.includes(eventId);

export function playoffRoundOf(settings, eventId) {
  const i = settings.playoffs?.rounds?.indexOf(eventId) ?? -1;
  return i < 0 ? null : i;
}

// How a round is scored: playoff rounds use the playoff format.
export function eventSettings(settings, event) {
  // A round with its own Stableford points (an imported season that changed
  // its points partway through): settings.stablefordByEvent[eventId].
  const own = event && settings.stablefordByEvent?.[event.id];
  if (own) settings = { ...settings, stableford: own };
  if (!event || !isPlayoffEvent(settings, event.id)) return settings;
  const p = settings.playoffs;
  return { ...settings, scoring: p.format === 'bracket' ? 'match' : p.scoring };
}

// Member ids for a key: the player, or everyone on the team.
export function idsOf(settings, members, key) {
  return settings.unit === 'individual' ? [key] : members.filter((m) => m.team === key).map((m) => m.id);
}

// --- Ties ----------------------------------------------------------------

// Who gets `spots` places among tied keys: by seed, or by the organizer's
// extra-hole picks. { order: keys best first | null, picked } (null = waiting
// for the organizer).
export function breakTie(tied, spots, p, decisionKey, seedOf) {
  const bySeed = [...tied].sort((a, b) => seedOf(a) - seedOf(b));
  if (spots >= tied.length || spots <= 0) return { order: bySeed, picked: [] };
  if (p.tiebreak === 'seed') return { order: bySeed, picked: [] };
  const picked = (p.decisions[decisionKey] ?? []).filter((k) => tied.includes(k)).slice(0, spots);
  if (picked.length < spots) return { order: null, picked };
  return { order: [...picked, ...bySeed.filter((k) => !picked.includes(k))], picked };
}

// --- Where the playoffs stand -------------------------------------------

// settings: league settings (playoffs normalized); results: computeEvent
// output per event id; events: the league's rounds (for final status).
// null until the playoffs are on and started (seeds frozen).
export function computePlayoffs(settings, members, events, results) {
  let p = settings.playoffs;
  if (!p?.on || !p.seeds) return null;
  const seedOf = (k) => {
    const i = p.seeds.indexOf(k);
    return i < 0 ? 999 : i + 1;
  };
  const name = (k) => entityName(settings, members, k);
  const finalIds = new Set(events.filter((e) => e.status === 'final').map((e) => e.id));
  // A deleted playoff round frees its spot (it can be set up again).
  const known = new Set(events.map((e) => e.id));
  p = { ...p, rounds: p.rounds.map((id) => (id && known.has(id) ? id : null)) };
  const out =
    p.format === 'bracket'
      ? bracketState(p, results, seedOf, finalIds)
      : eliminationState(p, results, seedOf, finalIds);
  // Best first (PayoutsBoard and computePayouts expect that order).
  const positions = out.places
    ? p.seeds
        .map((key) => ({ key, name: name(key), seed: seedOf(key), position: out.places[key] ?? null }))
        .sort((a, b) => (a.position ?? 999) - (b.position ?? 999) || a.seed - b.seed)
    : null;
  return { ...out, format: p.format, seeds: p.seeds.map((key) => ({ key, name: name(key), seed: seedOf(key) })), name, seedOf, positions };
}

function bracketState(p, results, seedOf, finalIds) {
  const n = p.seeds.length;
  const size = bracketSize(n);
  const total = Math.log2(size);
  // undefined = not known yet, null = a bye.
  let entrants = seedOrder(size).map((s) => (s <= n ? p.seeds[s - 1] : null));
  const rounds = [];
  const lostIn = {};
  for (let r = 0; r < total; r++) {
    const eventId = p.rounds[r] ?? null;
    const res = eventId ? results[eventId] : null;
    const matches = [];
    const next = [];
    for (let i = 0; i < entrants.length; i += 2) {
      const slot = i / 2;
      const keys = [entrants[i], entrants[i + 1]];
      const m = { slot, keys: keys.map((k) => k ?? null), seeds: keys.map((k) => (k ? seedOf(k) : null)), winner: undefined, status: 'waiting', match: null, halved: false };
      if (keys.some((k) => k === undefined)) {
        m.status = 'waiting';
      } else if (keys.some((k) => k === null)) {
        m.status = 'bye';
        m.winner = keys[0] ?? keys[1];
      } else {
        // The round's match between these two (either order: the organizer
        // may have edited the matches under Manage).
        const match = res?.matches.find((x) => x.keys.includes(keys[0]) && x.keys.includes(keys[1])) ?? null;
        m.match = match;
        if (!match || !match.result) m.status = !eventId ? 'ready' : match && match.status.played > 0 ? 'playing' : 'scheduled';
        else if (match.result !== 'halved') {
          m.status = 'done';
          m.winner = match.result === 'A' ? match.keys[0] : match.keys[1];
        } else {
          m.halved = true;
          const t = breakTie(keys, 1, p, `b${r}:${slot}`, seedOf);
          m.decisionKey = `b${r}:${slot}`;
          if (t.order) {
            m.status = 'done';
            m.winner = t.order[0];
          } else m.status = 'tied';
        }
        if (m.winner) lostIn[keys.find((k) => k !== m.winner)] = r;
      }
      next.push(m.winner);
      matches.push(m);
    }
    rounds.push({
      index: r,
      name: roundName(p, r),
      eventId,
      final: !!eventId && finalIds.has(eventId),
      matches,
      ready: matches.every((m) => m.status !== 'waiting'),
      done: matches.every((m) => m.winner !== undefined),
    });
    entrants = next;
  }
  const champion = entrants[0] ?? null;
  let places = null;
  if (champion) {
    places = { [champion]: 1 };
    for (const [k, r] of Object.entries(lostIn)) places[k] = 2 ** (total - 1 - r) + 1;
  }
  return { rounds, champion, places, final: !!champion && rounds.every((r) => !r.eventId || r.final) };
}

function eliminationState(p, results, seedOf, finalIds) {
  const plan = eliminationPlan(p);
  const stableford = p.scoring === 'stableford';
  const better = stableford ? (a, b) => b.value - a.value : (a, b) => a.toPar - b.toPar;
  const total = plan.length;
  const rounds = [];
  const exits = []; // per round: [{ key, position }] among those who went out
  let field = p.seeds.slice(p.byes);
  const waitingByes = p.seeds.slice(0, p.byes);
  let champion = null;
  let finalOrder = null; // last round: [{ key, position }]
  for (let r = 0; r < total; r++) {
    const eventId = p.rounds[r] ?? null;
    const final = !!eventId && finalIds.has(eventId);
    const base = { index: r, name: roundName(p, r), eventId, final, advance: plan[r].advance, byes: r === 0 ? waitingByes : [] };
    if (!field) {
      rounds.push({ ...base, field: null, ready: false, done: false, board: [] });
      continue;
    }
    field = [...field].sort((a, b) => seedOf(a) - seedOf(b));
    const res = eventId ? results[eventId] : null;
    const entries = (res?.board ?? []).filter((e) => field.includes(e.key));
    const complete = entries.filter((e) => e.complete);
    const board = rank(entries, better);
    const allIn = !!eventId && (complete.length === field.length || (final && complete.length > 0));
    const round = { ...base, field, ready: true, done: false, board, advancing: [], out: [], tie: null };
    if (!allIn) {
      rounds.push(round);
      field = null;
      continue;
    }
    const ranked = rank(complete, better);
    const missing = field.filter((k) => !complete.some((e) => e.key === k)).sort((a, b) => seedOf(a) - seedOf(b));
    const spots = plan[r].advance;
    const advancing = [];
    let waiting = false;
    let i = 0;
    while (i < ranked.length && advancing.length < spots) {
      let j = i;
      while (j < ranked.length && ranked[j].position === ranked[i].position) j++;
      const group = ranked.slice(i, j).map((e) => e.key);
      const room = spots - advancing.length;
      if (group.length <= room) advancing.push(...group.sort((a, b) => seedOf(a) - seedOf(b)));
      else {
        const key = r === total - 1 ? `win${r}` : `cut${r}`;
        const t = breakTie(group, room, p, key, seedOf);
        round.tie = { keys: group, spots: room, decisionKey: key, picked: t.picked };
        if (t.order) advancing.push(...t.order.slice(0, room));
        else waiting = true;
        break;
      }
      i = j;
    }
    if (waiting) {
      rounds.push(round);
      field = null;
      continue;
    }
    round.advancing = advancing;
    round.done = true;
    // Who went out, in order: by their score this round, then no card.
    const gone = ranked.filter((e) => !advancing.includes(e.key));
    const goneRanked = rank(gone, better).map((e) => ({ key: e.key, position: e.position }));
    if (missing.length) goneRanked.push(...missing.map((key) => ({ key, position: gone.length + 1 })));
    round.out = goneRanked.map((e) => e.key);
    if (r === total - 1) {
      champion = advancing[0] ?? null;
      // Champion 1st, everyone else by their finals score (behind the champion).
      finalOrder = [{ key: champion, position: 1 }, ...goneRanked.map((e) => ({ key: e.key, position: e.position + 1 }))];
    } else {
      exits[r] = goneRanked;
    }
    rounds.push(round);
    field = r === 0 ? [...advancing, ...waitingByes] : advancing;
  }
  let places = null;
  if (champion && finalOrder) {
    places = {};
    for (const e of finalOrder) places[e.key] = e.position;
    for (let r = total - 2; r >= 0; r--) {
      const ahead = p.fields[r + 1];
      for (const e of exits[r] ?? []) places[e.key] = ahead + e.position;
    }
  }
  return { rounds, champion, places, final: !!champion && rounds.every((r) => r.final) };
}

// --- Building a playoff round ---------------------------------------------

// The matches (bracket) or groups for playoff round `index`, once its field
// is known. Returns { matchups, groups } for createEvent/updateEvent.
// Groups keep each match (or team) together, top seeds off last.
export function playoffRoundSetup(settings, members, state, index) {
  const round = state.rounds[index];
  if (!round?.ready) return null;
  const ids = (k) => idsOf(settings, members, k);
  if (state.format === 'bracket') {
    const live = round.matches.filter((m) => m.keys[0] && m.keys[1]);
    const matchups = live.map((m) => ({
      sides: [ids(m.keys[0]), ids(m.keys[1])],
      slot: m.slot,
      format: settings.unit === 'individual' ? 'singles' : 'fourball',
    }));
    const groups = [];
    for (const mu of [...matchups].reverse()) {
      const all = mu.sides.flat();
      const last = groups.at(-1);
      if (all.length <= 4 && last && last.length + all.length <= 4) last.push(...all);
      else if (all.length <= 4) groups.push(all);
      else groups.push(...mu.sides.map((s) => [...s]));
    }
    return { matchups, groups: groups.reverse() };
  }
  // Elimination: lowest seeds first, leaders in the last group.
  const order = [...round.field].sort((a, b) => state.seedOf(b) - state.seedOf(a));
  const groups = [];
  for (const k of order) {
    const block = ids(k);
    const last = groups.at(-1);
    if (last && last.length + block.length <= 4) last.push(...block);
    else groups.push([...block]);
  }
  // A lone player joins the group before when there's room.
  if (groups.length > 1 && groups.at(-1).length === 1 && groups.at(-2).length < 4) groups.at(-2).push(groups.pop()[0]);
  return { matchups: [], groups };
}

// One line under a bracket match: "Bye", "Mike 2 UP thru 7", "Dave wins 4 & 3",
// "Halved · Mike moves on (higher seed)", "Halved · extra holes".
export function bracketMatchText(m, name, tiebreak = 'seed') {
  if (m.status === 'bye') return `${name(m.winner)} has a bye`;
  if (m.status === 'waiting') return 'Waiting for the round before';
  if (m.status === 'ready') return 'Not set up yet';
  const st = m.match?.status;
  if (m.halved) {
    if (m.status === 'tied') return 'Halved · extra holes';
    return `Halved · ${name(m.winner)} moves on (${tiebreak === 'seed' ? 'higher seed' : 'extra holes'})`;
  }
  if (!st || st.played === 0) return 'Not started';
  const n = Math.abs(st.up);
  if (m.status === 'done') return `${name(m.winner)} wins ${st.closedOut && st.remaining > 0 ? `${n} & ${st.remaining}` : `${n} up`}`;
  if (st.up === 0) return `All square thru ${st.played}`;
  return `${name(m.match.keys[st.up > 0 ? 0 : 1])} ${n} UP thru ${st.played}`;
}
