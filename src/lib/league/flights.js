// Flights: a tournament's players split into A, B, C… by handicap index,
// each flight with its own leaderboard and its own payouts. Pure.
//
// settings.flights = { count, moved }
//   count  number of flights, 2-6 (0 = no flights)
//   moved  { memberId: flight index } players placed by the organizer
//          (Lock flights saves everyone, so later index changes move no one)
// Only for tournaments of single players scored by stroke play or
// Stableford: teams and Ryder Cups already have their own sides. No schema
// change: it lives in leagues.settings.
//
// The split: lowest index first (plus handicaps are negative, so they lead),
// players with no index last, then by name; as even as possible, with the
// extra players in the earlier flights (10 in 3 -> 4, 3, 3). A moved
// player goes to the chosen flight; nobody else shifts.

export const MAX_FLIGHTS = 6;
export const FLIGHT_COUNTS = [0, 2, 3, 4, 5, 6];

export const flightName = (i) => `Flight ${String.fromCharCode(65 + i)}`;

export function normalizeFlights(f) {
  const n = Math.round(Number(f?.count) || 0);
  const count = n >= 2 ? Math.min(MAX_FLIGHTS, n) : 0;
  const moved = {};
  for (const [id, i] of Object.entries(f?.moved ?? {})) {
    if (Number.isInteger(i) && i >= 0 && i < count) moved[id] = i;
  }
  return { count, moved };
}

// Can this tournament have flights at all?
export const flightsFit = (s) =>
  s.kind === "tournament" && s.unit === "individual" && s.scoring !== "match";

export const flightsOn = (s) =>
  flightsFit(s) && normalizeFlights(s.flights).count >= 2;

const byIndex = (a, b) => {
  const ai = a.index ?? null;
  const bi = b.index ?? null;
  if (ai == null || bi == null)
    return (
      (ai == null) - (bi == null) || (a.name ?? "").localeCompare(b.name ?? "")
    );
  return ai - bi || (a.name ?? "").localeCompare(b.name ?? "");
};

// Sizes for n players in k flights: [4, 3, 3] for 10 in 3.
export function flightSizes(n, k) {
  return Array.from(
    { length: k },
    (_, i) => Math.floor(n / k) + (i < n % k ? 1 : 0),
  );
}

// members: the players (data.members). Returns
//   [{ index, name, ids: [memberId], low, high }] (low/high: the index range,
//   null when nobody in it has one), or [] when flights are off.
export function assignFlights(settings, members) {
  if (!flightsOn(settings)) return [];
  const { count, moved } = normalizeFlights(settings.flights);
  const sorted = [...members].sort(byIndex);
  const sizes = flightSizes(sorted.length, count);
  const byId = {};
  let at = 0;
  sizes.forEach((size, i) => {
    for (const m of sorted.slice(at, at + size)) byId[m.id] = i;
    at += size;
  });
  for (const m of sorted) if (moved[m.id] != null) byId[m.id] = moved[m.id];
  return Array.from({ length: count }, (_, i) => {
    const list = sorted.filter((m) => byId[m.id] === i);
    const known = list.map((m) => m.index).filter((x) => x != null);
    return {
      index: i,
      name: flightName(i),
      ids: list.map((m) => m.id),
      low: known.length ? Math.min(...known) : null,
      high: known.length ? Math.max(...known) : null,
    };
  });
}

// Which flight a member is in (index), or null.
export const flightOf = (flights, id) =>
  flights.find((f) => f.ids.includes(id))?.index ?? null;

// Each flight's leaderboard from the tournament standings (best first, with
// positions; null = not started). Positions are counted inside the flight,
// ties kept: 1 + how many in the flight are ahead overall.
export function flightStandings(flights, standings) {
  return flights.map((f) => {
    const rows = standings.filter((r) => f.ids.includes(r.key));
    return {
      ...f,
      rows: rows.map((r) => ({
        ...r,
        overall: r.position,
        position:
          r.position == null
            ? null
            : 1 +
              rows.filter((x) => x.position != null && x.position < r.position)
                .length,
      })),
    };
  });
}

// Saving a move: every player's flight as it is now, with this one changed,
// so the flights stay put from here on (Lock flights is the same with no change).
export function lockFlights(settings, members, change = {}) {
  const flights = assignFlights(settings, members);
  const moved = {};
  for (const f of flights) for (const id of f.ids) moved[id] = f.index;
  return {
    ...normalizeFlights(settings.flights),
    moved: { ...moved, ...change },
  };
}

// Changing how many flights starts the split over (by index).
export const setFlightCount = (count) => normalizeFlights({ count, moved: {} });

// 8.4, or +1.5 for a plus handicap (stored negative).
export const indexLabel = (x) => (x < 0 ? `+${(-x).toFixed(1)}` : x.toFixed(1));

// "Index 0.0 to 8.4" for a flight's heading.
export function flightRange(f) {
  if (f.low == null) return f.ids.length ? "No index" : "Nobody yet";
  const t = indexLabel;
  return f.low === f.high
    ? `Index ${t(f.low)}`
    : `Index ${t(f.low)} to ${t(f.high)}`;
}

// Are the flights locked (everyone placed by hand)?
export const flightsLocked = (settings, members) => {
  const { moved } = normalizeFlights(settings.flights);
  return members.length > 0 && members.every((m) => moved[m.id] != null);
};
