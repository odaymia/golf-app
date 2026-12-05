import { describe, expect, it } from "vitest";
import {
  assignFlights,
  flightRange,
  flightSizes,
  flightsLocked,
  flightsOn,
  flightStandings,
  lockFlights,
  normalizeFlights,
} from "./flights.js";

const base = { kind: "tournament", unit: "individual", scoring: "stroke" };
const m = (id, index, name = id) => ({ id, index, name });
const field = [
  m("a", 12.1),
  m("b", -1.5),
  m("c", 20),
  m("d", null),
  m("e", 4),
  m("f", 8),
  m("g", 30),
  m("h", 15),
  m("i", 2),
  m("j", 25),
];

describe("flights", () => {
  it("only for single-player stroke / Stableford tournaments with 2+ flights", () => {
    expect(flightsOn({ ...base, flights: { count: 3 } })).toBe(true);
    expect(flightsOn({ ...base, flights: { count: 1 } })).toBe(false);
    expect(flightsOn({ ...base })).toBe(false);
    expect(flightsOn({ ...base, unit: "teams", flights: { count: 2 } })).toBe(
      false,
    );
    expect(
      flightsOn({
        ...base,
        scoring: "match",
        unit: "ryder",
        flights: { count: 2 },
      }),
    ).toBe(false);
    expect(flightsOn({ ...base, kind: "league", flights: { count: 2 } })).toBe(
      false,
    );
  });

  it("cleans settings", () => {
    expect(
      normalizeFlights({ count: 9, moved: { a: 1, b: 7, c: "x" } }),
    ).toEqual({ count: 6, moved: { a: 1 } });
    expect(normalizeFlights(undefined)).toEqual({ count: 0, moved: {} });
    expect(normalizeFlights({ count: 2, moved: { a: 3 } })).toEqual({
      count: 2,
      moved: {},
    });
  });

  it("splits as evenly as possible, extras up top", () => {
    expect(flightSizes(10, 3)).toEqual([4, 3, 3]);
    expect(flightSizes(8, 2)).toEqual([4, 4]);
    expect(flightSizes(2, 3)).toEqual([1, 1, 0]);
  });

  it("lowest index in A (plus first), no index last", () => {
    const f = assignFlights({ ...base, flights: { count: 3 } }, field);
    expect(f.map((x) => x.ids)).toEqual([
      ["b", "i", "e", "f"],
      ["a", "h", "c"],
      ["j", "g", "d"],
    ]);
    expect(f[0].name).toBe("Flight A");
    expect(flightRange(f[0])).toBe("Index +1.5 to 8.0");
    expect(flightRange(f[2])).toBe("Index 25.0 to 30.0");
    expect(flightRange({ ids: [], low: null })).toBe("Nobody yet");
  });

  it("a moved player changes flight and nobody else moves", () => {
    const f = assignFlights(
      { ...base, flights: { count: 3, moved: { b: 2 } } },
      field,
    );
    expect(f.map((x) => x.ids)).toEqual([
      ["i", "e", "f"],
      ["a", "h", "c"],
      ["b", "j", "g", "d"],
    ]);
  });

  it("locking keeps everyone put when indexes change", () => {
    const s = { ...base, flights: { count: 2 } };
    const locked = { ...s, flights: lockFlights(s, field, { a: 0 }) };
    expect(flightsLocked(locked, field)).toBe(true);
    expect(flightsLocked(s, field)).toBe(false);
    const before = assignFlights(locked, field).map((x) => x.ids);
    expect(before[0]).toContain("a");
    const changed = field.map((p) => (p.id === "g" ? { ...p, index: -5 } : p));
    expect(assignFlights(locked, changed).map((x) => x.ids.sort())).toEqual(
      before.map((x) => [...x].sort()),
    );
    // someone new joins: placed by index
    const more = [...field, m("k", 0)];
    expect(assignFlights(locked, more)[0].ids).toContain("k");
  });

  it("ranks inside each flight, ties kept, unstarted last", () => {
    const flights = [
      { index: 0, name: "Flight A", ids: ["a", "b", "c"] },
      { index: 1, name: "Flight B", ids: ["d", "e"] },
    ];
    const standings = [
      { key: "d", position: 1 },
      { key: "a", position: 2 },
      { key: "b", position: 2 },
      { key: "e", position: 4 },
      { key: "c", position: null },
    ];
    const [A, B] = flightStandings(flights, standings);
    expect(A.rows.map((r) => [r.key, r.position, r.overall])).toEqual([
      ["a", 1, 2],
      ["b", 1, 2],
      ["c", null, null],
    ]);
    expect(B.rows.map((r) => [r.key, r.position])).toEqual([
      ["d", 1],
      ["e", 2],
    ]);
  });
});
