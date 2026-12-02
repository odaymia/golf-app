import { describe, it, expect, vi } from 'vitest';

const invoke = vi.fn(() => Promise.resolve({}));
vi.mock('./supabase.js', () => ({ supabase: { functions: { invoke: (...a) => invoke(...a) }, rpc: () => Promise.resolve({}) } }));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => false, getPlatform: () => 'web' }, registerPlugin: () => ({}) }));
const { lockScreenBoard, shortName, syncLiveLeaderboard, pushLeaderboard } = await import('./liveActivity.js');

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
  it('sends at most once per round every 10 s, always the latest board', () => {
    vi.useFakeTimers();
    const b = (toPar) => [e('a', 'Mike Torres', 1, toPar, 5)];
    pushLeaderboard({ eventId: 'r1', board: b(-1) });
    pushLeaderboard({ eventId: 'r1', board: b(-2) });
    pushLeaderboard({ eventId: 'r1', board: b(-3) });
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(invoke.mock.calls[0][1].body.rows[0].score).toBe('-1');
    vi.advanceTimersByTime(10000);
    expect(invoke).toHaveBeenCalledTimes(2);
    expect(invoke.mock.calls[1][1].body.rows[0]).toMatchObject({ score: '-3', ids: ['a'] });
    pushLeaderboard({ eventId: 'r2', board: b(0) }); // another round isn't held up
    expect(invoke).toHaveBeenCalledTimes(3);
    pushLeaderboard({ eventId: 'r3', board: [e('z', 'Z', 1, 0, 0)] }); // nobody started: nothing sent
    expect(invoke).toHaveBeenCalledTimes(3);
    vi.useRealTimers();
  });
});
