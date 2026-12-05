import { describe, it, expect } from 'vitest';
import { PARS, HCPS } from './games/test-helpers.js';
import { computeLeague } from './league/season.js';
import { leagueSettings } from './league/format.js';
import { fromPublic, isLive, liveEvent, newPublicCode, pages, publicLink, tvScreens, tvViews } from './liveBoard.js';

const course = { holes: PARS.map((par, i) => ({ par, hcp: HCPS[i] })), tee: { rating: 72, slope: 113 } };
const card = (over = {}, played = 18) => PARS.map((par, i) => (i >= played ? null : over[i + 1] ?? par));

// What public_board() sends back.
const raw = (settings, { events, scores, members }) => ({
  league: { id: 'L', name: 'Club Champs', settings },
  members: members.map((m) => ({ role: 'member', plays: true, active: true, team: '', ...m })),
  events: events.map((e) => ({ matchups: [], groups: [], match_format: null, tier: 'regular', ...e })),
  scores: Object.entries(scores).flatMap(([ev, byMember]) => Object.entries(byMember).map(([id, gross]) => ({ event_id: ev, member_id: id, gross }))),
});
const compute = (data) => {
  const settings = leagueSettings(data.league.settings);
  return { settings, ...computeLeague({ settings, members: data.members, events: data.events, scores: data.scores }) };
};

const people = [
  { id: 'a', name: 'Alex', index: 2 },
  { id: 'b', name: 'Mike', index: 5 },
  { id: 'c', name: 'Dave', index: 20 },
  { id: 'd', name: 'Sam', index: 25 },
];

describe('public link', () => {
  it('long random codes and the two links', () => {
    const code = newPublicCode();
    expect(code).toMatch(/^[A-Za-z2-9]{20}$/);
    expect(newPublicCode()).not.toBe(code);
    expect(publicLink('abc')).toBe('https://scribblegolfclub.com/live/?c=abc');
    expect(publicLink('abc', true)).toBe('https://scribblegolfclub.com/live/?c=abc&tv=1');
  });

  it('turns the database answer into the app’s league data', () => {
    const data = fromPublic(
      raw({ kind: 'tournament' }, {
        members: [...people, { id: 'v', name: 'Viewer', role: 'viewer', plays: false }, { id: 'o', name: 'Org', role: 'commissioner', plays: false }],
        events: [{ id: 'r1', name: 'Round 1', event_date: '2026-06-01', status: 'scheduled', course, match_format: 'fourball@2' }],
        scores: { r1: { a: card({}, 3), o: card({}, 2) } },
      }),
    );
    expect(data.members.map((m) => m.id)).toEqual(['a', 'b', 'c', 'd', 'o']); // the organizer has a card, so plays
    expect(data.people).toHaveLength(6);
    expect(data.events[0]).toMatchObject({ date: '2026-06-01', matchFormat: 'fourball', matchPoints: 2 });
    expect(data.scores.r1.a.slice(0, 4)).toEqual([4, 4, 3, null]);
    expect(isLive(data.events)).toBe(true);
    expect(fromPublic(null)).toBeNull();
  });
});

describe('which round to show', () => {
  const events = [
    { id: 'r1', date: '2026-06-01' },
    { id: 'r2', date: '2026-06-08' },
    { id: 'r3', date: '2026-06-15' },
  ];
  const results = (started) => Object.fromEntries(events.map((e) => [e.id, { players: { a: { thru: started.includes(e.id) ? 4 : 0 } } }]));
  it('latest with scores, else the next one, else the last', () => {
    expect(liveEvent(events, results(['r1', 'r2']), '2026-06-20').id).toBe('r2');
    expect(liveEvent(events, results([]), '2026-06-05').id).toBe('r2');
    expect(liveEvent(events, results([]), '2026-07-01').id).toBe('r3');
    expect(liveEvent([], {}, '2026-07-01')).toBeNull();
  });
});

describe('big screen', () => {
  it('a screen per flight, ranked inside it', () => {
    const data = fromPublic(
      raw({ kind: 'tournament', net: false, flights: { count: 2 } }, {
        members: people,
        events: [{ id: 'r1', name: 'Round 1', event_date: '2026-06-01', status: 'scheduled', course }],
        scores: { r1: { a: card({ 1: 5 }), b: card(), c: card({ 1: 3 }), d: card({}, 9) } },
      }),
    );
    const views = tvViews(compute(data), data);
    expect(views.map((v) => [v.title, v.rows.map((r) => [r.pos, r.name, r.value, r.thru])])).toEqual([
      ['Flight A', [['1', 'Mike', 'E', 'F'], ['2', 'Alex', '+1', 'F']]],
      ['Flight B', [['1', 'Dave', '−1', 'F'], ['2', 'Sam', 'E', 9]]],
    ]);
  });

  it('a league shows this round’s board', () => {
    const data = fromPublic(
      raw({ kind: 'league', net: false }, {
        members: people.slice(0, 2),
        events: [
          { id: 'r1', name: 'Week 1', event_date: '2026-06-01', status: 'final', course },
          { id: 'r2', name: 'Week 2', event_date: '2026-06-08', status: 'scheduled', course },
        ],
        scores: { r1: { a: card(), b: card() }, r2: { a: card({ 1: 3 }, 5), b: card({}, 5) } },
      }),
    );
    const [v] = tvViews(compute(data), data);
    expect(v.title).toBe('Week 2');
    expect(v.rows.map((r) => [r.pos, r.name, r.value, r.thru])).toEqual([
      ['1', 'Alex', '−1', 5],
      ['2', 'Mike', 'E', 5],
    ]);
  });

  it('a Ryder Cup shows the cup and the matches', () => {
    const members = people.map((m, i) => ({ ...m, team: i < 2 ? 'USA' : 'Europe' }));
    const data = fromPublic(
      raw({ kind: 'tournament', unit: 'ryder', scoring: 'match', net: false, sides: ['USA', 'Europe'] }, {
        members,
        events: [
          {
            id: 'r1',
            name: 'Day 1',
            event_date: '2026-06-01',
            status: 'scheduled',
            course,
            match_format: 'singles',
            matchups: [
              { sides: [['a'], ['c']], format: 'singles' },
              { sides: [['b'], ['d']], format: 'singles' },
            ],
          },
        ],
        scores: { r1: { a: card({ 1: 3 }, 3), c: card({}, 3), b: card({}, 2), d: card({}, 2) } },
      }),
    );
    const [v] = tvViews(compute(data), data);
    expect(v.kind).toBe('matches');
    expect(v.cup.map((c) => [c.name, c.points])).toEqual([
      ['USA', '0'],
      ['Europe', '0'],
    ]);
    expect(v.matches.map((m) => [m.names.join(' v '), m.text, m.leader])).toEqual([
      ['Alex v Dave', '1 UP', 0],
      ['Mike v Sam', 'ALL SQUARE', null],
    ]);
  });

  it('pages through long lists', () => {
    expect(pages([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(pages([], 10)).toEqual([[]]);
    const screens = tvScreens(
      [
        { kind: 'rows', title: 'A', rows: [1, 2, 3] },
        { kind: 'rows', title: 'B', rows: [4] },
      ],
      2,
    );
    expect(screens.map((s) => [s.title, s.rows, s.page, s.pagesOf])).toEqual([
      ['A', [1, 2], 1, 2],
      ['A', [3], 2, 2],
      ['B', [4], 1, 1],
    ]);
  });
});
