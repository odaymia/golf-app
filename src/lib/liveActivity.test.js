import { describe, it, expect, vi } from 'vitest';

const invoke = vi.fn(() => Promise.resolve({}));
vi.mock('./supabase.js', () => ({ supabase: { functions: { invoke: (...a) => invoke(...a) }, rpc: () => Promise.resolve({}) } }));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => false, getPlatform: () => 'web' }, registerPlugin: () => ({}) }));
const { lockScreenBoard, shortName, syncLiveLeaderboard, pushLeaderboard, boardRows, matchRows, casualRows, cardFromRows, eventRows } = await import('./liveActivity.js');

const e = (key, name, position, toPar, thru, extra = {}) => ({ key, ids: [key], name, position, toPar, value: 30 - toPar, thru, complete: thru === 18, ...extra });

describe('lock-screen leaderboard', () => {
  const board = [
    e('a', 'Mike Torres', 1, -3, 12),
    e('b', 'Dave Kim', 2, -1, 11),
    e('c', 'Sam Ortiz', 3, 0, 10),
    e('d', 'Joe Lee', 3, 0, 18),
    e('me', 'Omar Daymia', 5, 2, 12),
    e('z', 'Not Started', 6, 0, 0),
  ];
  it('shows the top 4 with ties, to par and thru', () => {
    const b = lockScreenBoard(board, ['x']);
    expect(b.rows.map((r) => [r.pos, r.name, r.score, r.thru])).toEqual([
      ['1', 'Mike T.', '-3', '12'],
      ['2', 'Dave K.', '-1', '11'],
      ['T3', 'Sam O.', 'E', '10'],
      ['T3', 'Joe L.', 'E', 'F'],
    ]);
    expect(b.myPos).toBe(null);
  });
  it('swaps you in last when you are further down', () => {
    const b = lockScreenBoard(board, ['me']);
    expect(b.rows.map((r) => r.name)).toEqual(['Mike T.', 'Dave K.', 'Sam O.', 'Omar D.']);
    expect(b.rows[3].me).toBe(true);
    expect([b.myPos, b.myScore, b.myThru]).toEqual(['5', '+2', '12']);
  });
  it('Stableford shows points; team rows count when you are on the team', () => {
    const teams = [{ key: 'Blue', ids: ['p1', 'me'], name: 'Blue', position: 1, value: 36, thru: 9, complete: false }];
    const b = lockScreenBoard(teams, ['me'], { stableford: true });
    expect(b.rows[0]).toEqual({ pos: '1', name: 'Blue', score: '36 pts', thru: '9', me: true });
  });
  it('nothing before anyone has a score', () => {
    expect(lockScreenBoard([e('z', 'Z', 1, 0, 0)], ['z'])).toBe(null);
    expect(lockScreenBoard([], ['z'])).toBe(null);
  });
  it('short names', () => {
    expect(shortName('Mike Torres')).toBe('Mike T.');
    expect(shortName('Cher')).toBe('Cher');
    expect(shortName('Mike & Dave')).toBe('Mike & Dave');
  });
  it('does nothing outside the iPhone app', async () => {
    await expect(syncLiveLeaderboard({ key: 'e1', board: { rows: [] } })).resolves.toBeUndefined();
  });
});

describe('pushing the board to other phones', () => {
  it('sends at most once per round every 10 s, always the latest rows, never the same rows twice', () => {
    vi.useFakeTimers();
    invoke.mockClear();
    const rows = (toPar) => boardRows([e('a', 'Mike Torres', 1, toPar, 5)]);
    pushLeaderboard({ eventId: 'r1', rows: rows(-1) });
    pushLeaderboard({ eventId: 'r1', rows: rows(-2) });
    pushLeaderboard({ eventId: 'r1', rows: rows(-3) });
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(invoke.mock.calls[0][1].body).toMatchObject({ eventId: 'r1', status: 'Live' });
    vi.advanceTimersByTime(10000);
    expect(invoke).toHaveBeenCalledTimes(2);
    expect(invoke.mock.calls[1][1].body.rows[0]).toMatchObject({ score: '-3', ids: ['a'] });
    vi.advanceTimersByTime(20000);
    pushLeaderboard({ eventId: 'r1', rows: rows(-3) }); // unchanged: not sent again
    expect(invoke).toHaveBeenCalledTimes(2);
    pushLeaderboard({ roundId: 'casual1', rows: rows(0) }); // a casual round isn't held up
    expect(invoke.mock.calls[2][1].body).toMatchObject({ roundId: 'casual1' });
    pushLeaderboard({ eventId: 'r3', rows: [] }); // nothing to show: nothing sent
    expect(invoke).toHaveBeenCalledTimes(3);
    vi.useRealTimers();
  });
});

describe('match play and Ryder Cup cards', () => {
  const status = (up, played, extra = {}) => ({ up, played, remaining: 18 - played, closedOut: false, complete: false, ...extra });
  const result = {
    cup: { USA: 2.5, Europe: 1.5 },
    matches: [
      { names: ['Mike Torres & Joe Lee', 'Dave Kim & Sam Ortiz'], sides: [['m', 'j'], ['d', 's']], status: status(2, 12) },
      { names: ['Al Bo', 'Ed Fu'], sides: [['a'], ['e']], status: status(0, 9) },
      { names: ['Gus Ho', 'Ian Ko'], sides: [['g'], ['i']], status: status(-4, 15, { closedOut: true, remaining: 3 }) },
      { names: ['Omar Daymia', 'Pat Qu'], sides: [['me'], ['p']], status: status(0, 0) },
    ],
  };
  const members = [{ id: 'm', team: 'USA' }, { id: 'me', team: 'USA' }, { id: 'd', team: 'Europe' }];
  it('one row per match: who leads, by how much, thru', () => {
    const rows = matchRows(result);
    expect(rows.map((r) => [r.name, r.score, r.thru])).toEqual([
      ['Mike/Joe v Dave/Sam', 'Mike 2UP', '12'],
      ['Al v Ed', 'AS', '9'],
      ['Gus v Ian', 'Ian 4&3', 'F'],
      ['Omar v Pat', 'AS', ''],
    ]);
  });
  it('Ryder Cup: team points on top, and your match (not just your team) on your card', () => {
    const rows = matchRows(result, { ryder: true, sides: ['USA', 'Europe'], members });
    expect(rows.slice(0, 2).map((r) => [r.name, r.score])).toEqual([
      ['USA', '2½'],
      ['Europe', '1½'],
    ]);
    const card = cardFromRows(rows, ['me']);
    expect(card.rows.map((r) => r.name)).toEqual(['USA', 'Europe', 'Mike/Joe v Dave/Sam', 'Omar v Pat']);
    expect(card.rows.map((r) => r.me)).toEqual([true, false, false, true]);
    expect([card.myPos, card.myScore]).toEqual(['⛳', 'AS']);
    expect(eventRows(result, { scoring: 'match', unit: 'ryder', sides: ['USA', 'Europe'] }, members)).toHaveLength(6);
  });
});

describe('casual round cards', () => {
  const holes = [4, 4, 3, 5].map((par) => ({ par }));
  const round = {
    course: { holes },
    players: [
      { id: 'p1', name: 'Mike Torres' },
      { id: 'p2', name: 'Omar Daymia' },
      { id: 'p3', name: 'Dave Kim' },
      { id: 'p4', name: 'Sam Ortiz' },
    ],
    scores: { p1: [3, 4, 3, null], p2: [4, 4, 3, null], p3: [5, 5, 3, null], p4: [4, 4, 3, null] },
  };
  it('score to par, thru, and money so far', () => {
    const rows = casualRows(round, { games: [{}], totals: { p1: 1400, p2: 600, p3: -800, p4: -1200 } });
    expect(rows.map((r) => [r.pos, r.name, r.score, r.thru, r.extra])).toEqual([
      ['1', 'Mike T.', '-1', '3', '+$14'],
      ['T2', 'Omar D.', 'E', '3', '+$6'],
      ['T2', 'Sam O.', 'E', '3', '-$12'],
      ['4', 'Dave K.', '+2', '3', '-$8'],
    ]);
  });
  it('no games, no money column; nobody started, no rows', () => {
    expect(casualRows(round, { games: [], totals: {} })[0].extra).toBeUndefined();
    expect(casualRows({ ...round, scores: {} }, { games: [] })).toEqual([]);
  });
});
