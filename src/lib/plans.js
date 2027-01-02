// Plan limits (docs/pricing.md). Pure, tested. Off until payments go live:
// with PLANS_LIVE false every check passes, so nobody is blocked with no
// way to pay. Flip it (and add the server-side checks in the doc) together
// with Stripe checkout.

export const PLANS_LIVE = false;

// Billing test mode (this phone only): open the app once with
// /app/?billing=test to see limits and buy with Stripe's test card while
// PLANS_LIVE is still false for everyone else; /app/?billing=off ends it.
// The server enforces nothing until app_config 'plans' is turned on.
const TEST_KEY = 'scribble:billing-test';
export function billingTestMode() {
  try {
    return localStorage.getItem(TEST_KEY) === '1';
  } catch {
    return false;
  }
}
export function readBillingTestParam(search = typeof location === 'undefined' ? '' : location.search) {
  const v = new URLSearchParams(search).get('billing');
  try {
    if (v === 'test') localStorage.setItem(TEST_KEY, '1');
    if (v === 'off') localStorage.removeItem(TEST_KEY);
  } catch {
    // storage blocked: test mode just stays off
  }
  return v;
}
// The database's switch (app_config 'plans' .on), saved on this phone at
// every start (syncPlansSwitch in billing.js). Turning it on in the SQL
// Editor turns plans on for the website and for app versions already in the
// App Store at once, together with the server's limits.
const ON_KEY = 'scribble:plans-on';
export function serverPlansOn() {
  try {
    return localStorage.getItem(ON_KEY) === '1';
  } catch {
    return false;
  }
}
export function rememberServerPlans(on) {
  try {
    if (on) localStorage.setItem(ON_KEY, '1');
    else localStorage.removeItem(ON_KEY);
  } catch {
    // storage blocked: follows PLANS_LIVE only
  }
}
export const plansLive = () => PLANS_LIVE || billingTestMode() || serverPlansOn();

export const LIMITS = {
  casualPlayers: 8, // free casual rounds: two foursomes
  tournamentDays: 7, // every round within 7 days of the first
  leagueRounds: 15, // played rounds per league season (+ add-ons)
  leagueMonths: 12, // season length from creation
  leagueTrialRounds: 3, // a league over the free size: first rounds free (first season)
};

// Prices in integer cents. Field-size tiers: the cheapest tier whose
// maxPlayers covers the field (null = no cap). Free up to 16 players.
// League keys are from the first prices ('up60' is now up to 30): app versions
// already on phones and plan_tiers (billing.sql) use them, so don't rename.
export const TOURNAMENT_TIERS = [
  { key: 'free', maxPlayers: 16, cents: 0 },
  { key: 'up40', maxPlayers: 40, cents: 1999 },
  { key: 'up144', maxPlayers: 144, cents: 4900 },
];
export const LEAGUE_TIERS = [
  { key: 'up16', maxPlayers: 16, cents: 0 },
  { key: 'up60', maxPlayers: 30, cents: 4900 },
  { key: 'unlimited', maxPlayers: null, cents: 9900 },
];
export const PRICES = {
  crewYear: 4900, // a regular group's recurring game (Crew features not built yet)
  clubYear: 99900, // every league + tournament at a venue
  clubFoundingYear: 49900, // first 50 clubs
  leagueAddOnRound: 1000,
  leagueAddOnTen: 4900,
};

const tiersFor = (kind) => (kind === 'tournament' ? TOURNAMENT_TIERS : LEAGUE_TIERS);

// The tier a field of `players` needs, or null when it's bigger than any
// tier (a tournament over 144: club plan).
export function tierFor(kind, players) {
  return tiersFor(kind).find((t) => t.maxPlayers == null || players <= t.maxPlayers) ?? null;
}

// New tournament, step 1: what a field this size needs. null while plans are
// off, so nobody sees a price they can't pay. { free, maxPlayers, cents };
// cents is null past the biggest tier (club plan).
export function tournamentPlan(players, live = plansLive()) {
  if (!live) return null;
  const tier = tierFor('tournament', players);
  return { free: tier?.cents === 0, maxPlayers: tier?.maxPlayers ?? null, cents: tier?.cents ?? null };
}

// The same for New league, step 1: { free, maxPlayers, cents, trialRounds }.
// maxPlayers null = any size.
export function leaguePlan(players, live = plansLive()) {
  if (!live) return null;
  const tier = tierFor('league', players);
  return { free: tier.cents === 0, maxPlayers: tier.maxPlayers, cents: tier.cents, trialRounds: LIMITS.leagueTrialRounds };
}

// A message when `players` won't fit the tier paid for, else null.
// paidTier: the tier key bought (none = free, up to 16 players).
// trial: a league with free rounds left (any size).
// firstFree: the organizer's first tournament, free at any size up to 144.
// club: the venue's club plan covers every size.
export function fieldSizeProblem({ kind = 'league', players, paidTier = null, firstFree = false, club = false, trial = false }, live = plansLive()) {
  if (!live || club || (kind === 'league' && trial)) return null;
  const need = tierFor(kind, players);
  if (!need) return `${players} players is more than any ${kind} plan covers. A club plan covers any size.`;
  if (kind === 'tournament' && firstFree) return null;
  const tiers = tiersFor(kind);
  const paid = tiers.find((t) => t.key === paidTier) ?? tiers[0];
  if (paid.maxPlayers == null || players <= paid.maxPlayers) return null;
  const price = `$${(need.cents / 100).toFixed(2)}`;
  if (paid.cents === 0) return `Free ${kind}s are up to ${paid.maxPlayers} players. A ${kind} of ${players} players is ${price}.`;
  return `This ${kind} is paid for up to ${paid.maxPlayers} players. Upgrade to fit ${players} (${price}).`;
}

// What was really paid for. league_plan() reports it as `bought`; its
// `paidTier` also covers free leagues, for app versions up to 1.1.3.
export const boughtTier = (plan) => (plan && 'bought' in plan ? plan.bought : plan?.paidTier) ?? null;

// Adding a round to a league over the free size with no plan: the first 3
// rounds of its first season are free. rounds = this season's so far.
export function leagueTrialProblem({ players, rounds, plan }, live = plansLive()) {
  if (!live || !plan || plan.club || boughtTier(plan)) return null;
  const free = LEAGUE_TIERS[0].maxPlayers;
  if (players <= free) return null;
  if ((plan.edition ?? 1) > 1) return `Leagues over ${free} players need a plan each season. Pick one on the league page to add rounds.`;
  if (rounds < LIMITS.leagueTrialRounds) return null;
  return `Leagues over ${free} players get ${LIMITS.leagueTrialRounds} free rounds. Pick a plan on the league page to add more.`;
}

const DAY = 86400000;
const dayNum = (iso) => Math.round(Date.parse(`${iso}T12:00:00Z`) / DAY);

// Most players a casual round allows (24 while plans are off).
export const casualMaxPlayers = (fallback, live = plansLive()) => (live ? LIMITS.casualPlayers : fallback);

// Adding a round on `date` to a tournament whose rounds are on `dates`:
// a message if it breaks the 7-day window, else null.
export function tournamentDateProblem(dates, date, live = plansLive()) {
  if (!live || !date) return null;
  const all = [...dates.filter(Boolean), date].map(dayNum);
  const span = Math.max(...all) - Math.min(...all);
  return span > LIMITS.tournamentDays - 1
    ? `A tournament’s rounds must all be within ${LIMITS.tournamentDays} days of the first round. For a longer season, create a league.`
    : null;
}

// League rounds that count: ones with a score or marked final.
export function playedRounds(events, scores = {}) {
  return events.filter(
    (e) => e.status === 'final' || Object.values(scores[e.id] ?? {}).some((card) => (card ?? []).some((g) => g != null)),
  ).length;
}

// Adding a league round: a message if the season is used up, else null.
// extraRounds: add-on rounds bought; createdAt: the league's ISO timestamp.
export function leagueRoundProblem({ events, scores, createdAt, extraRounds = 0, now = Date.now() }, live = plansLive()) {
  if (!live) return null;
  if (createdAt) {
    const end = new Date(createdAt);
    end.setMonth(end.getMonth() + LIMITS.leagueMonths);
    if (now > end.getTime()) return `This league’s ${LIMITS.leagueMonths}-month season is over. Start a new season to keep playing.`;
  }
  const cap = LIMITS.leagueRounds + extraRounds;
  if (playedRounds(events, scores) >= cap) return `This season’s ${cap} rounds are used. Add more rounds to keep going.`;
  return null;
}

// The day a league season's 12 months run out ("2027-12-22"), or null.
export function seasonEnds(start) {
  if (!start) return null;
  const end = new Date(start);
  if (Number.isNaN(end.getTime())) return null;
  end.setMonth(end.getMonth() + LIMITS.leagueMonths);
  return end;
}

// What an organizer gets for the money, shown on the Plan card before they
// pay. Must say exactly what the checks here and in billing.sql enforce.
export function planTerms(kind, { start = null } = {}) {
  if (kind === 'tournament') {
    return [
      ['Rounds', `As many as you like, all within ${LIMITS.tournamentDays} days of the first one`],
      ['Players', `Free up to ${TOURNAMENT_TIERS[0].maxPlayers}; a plan covers more. People watching don’t count`],
      ['Payment', 'One time, for this tournament. It never renews by itself. An annual tournament is paid each year'],
      ['Bigger field later', 'Upgrade any time and pay only the difference'],
    ];
  }
  const end = seasonEnds(start);
  const day = end?.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  return [
    ['Free', `Up to ${LEAGUE_TIERS[0].maxPlayers} players. Bigger leagues get their first ${LIMITS.leagueTrialRounds} rounds free`],
    ['Rounds', `${LIMITS.leagueRounds} rounds a season. A round counts once it has a score, so rainouts don’t`],
    ['Time', `${LIMITS.leagueMonths} months from the start of the season${day ? ` (until ${day})` : ''}, or when the rounds are used, whichever is first`],
    ['Players', 'Up to the size you pick. People watching don’t count'],
    ['More rounds', `$${PRICES.leagueAddOnRound / 100} each, or $${PRICES.leagueAddOnTen / 100} for 10, for the same season`],
    ['Bigger field later', 'Upgrade any time and pay only the difference'],
    ['Payment', 'One time per season. It never renews by itself; a new season needs a new plan'],
    ['After it ends', 'Scores, standings and records stay. You just can’t add rounds until a new season'],
  ];
}

// One check for any "add a round" screen.
// data.plan: what the league has paid for (league_plan(); see billing.js).
export function addRoundProblem(data, date, live = plansLive()) {
  if (data.plan?.club) return null;
  const kind = data.league.settings?.kind ?? 'league';
  if (kind === 'tournament') {
    // The field must fit what's paid for (an annual tournament run again
    // keeps last year's players: this year's plan comes first).
    const field = data.plan
      ? fieldSizeProblem(
          { kind, players: data.plan.players ?? data.members.length, paidTier: boughtTier(data.plan), firstFree: !!data.plan.firstFree, club: !!data.plan.club },
          live,
        )
      : null;
    return field ?? tournamentDateProblem(data.events.map((e) => e.date), date, live);
  }
  // A league plan is per season (league_seasons.sql): 12 months from the season's start.
  const start = data.plan?.seasonStart ?? data.season?.startedAt ?? data.league.createdAt;
  const players = data.plan?.players ?? data.members?.length ?? 0;
  const bought = boughtTier(data.plan);
  const size = bought ? fieldSizeProblem({ kind, players, paidTier: bought }, live) : null;
  return size ?? leagueTrialProblem({ players, rounds: data.events.length, plan: data.plan }, live) ?? leagueRoundProblem({ events: data.events, scores: data.scores, createdAt: start, extraRounds: data.plan?.extraRounds ?? 0 }, live);
}

// The next tier to offer when a field of `players` doesn't fit what's paid
// (null = nothing to buy). Same rules as fieldSizeProblem.
export function tierToBuy({ kind = 'league', players, paidTier = null, firstFree = false, club = false }) {
  if (club) return null;
  if (kind === 'tournament' && firstFree && players <= 144) return null;
  const need = tierFor(kind, Math.max(players, 1));
  if (!need || need.cents === 0) return null;
  const tiers = tiersFor(kind);
  const paid = tiers.find((t) => t.key === paidTier);
  if (paid && (paid.maxPlayers == null || players <= paid.maxPlayers)) return null;
  return need;
}

// Cost of a tier after what's already been paid toward a smaller one
// (an upgrade pays the difference; same rule as create-checkout).
export const upgradeCents = (tierCents, spentCents = 0) => Math.max(0, tierCents - Math.max(0, spentCents));
