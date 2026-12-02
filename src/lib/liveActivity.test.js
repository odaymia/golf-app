import { describe, it, expect, vi } from 'vitest';

vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => false, getPlatform: () => 'web' }, registerPlugin: () => ({}) }));
const { lockScreenBoard, shortName, syncLiveLeaderboard } = await import('./liveActivity.js');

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
