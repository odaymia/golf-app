import { describe, expect, it } from 'vitest';
import { HCPS, PARS } from './games/test-helpers.js';
import { activeCasualRounds, casualCard, isComingUp, leagueCard, orderCards } from './homeRound.js';

const holes = PARS.map((par, i) => ({ par, hcp: HCPS[i] }));
const course = { name: 'Steele Canyon', holes, tee: { name: 'Blue', rating: 72, slope: 113 } };
const card = (n, over = {}) => PARS.map((p, i) => (i < n ? over[i + 1] ?? p : null));

const casual = (n, patch = {}) => ({
  id: 'r1',
  status: 'active',
  shared: true,
  updatedAt: 1000,
  course: { name: 'Steele Canyon', holes },
  tee: course.tee,
  handicap: { allowance: 100, offLow: true },
  players: [
    { id: 'a', name: 'Alex Rivera', index: 0, userId: 'ua' },
    { id: 'b', name: 'Mike Torres', index: 0, userId: 'ub' },
  ],
  games: [{ id: 'skins', type: 'skins', net: false, carryover: true, validate: false, mode: 'perSkin', stake: 100 }],
  scores: { a: card(n, { 1: 3 }), b: card(n) },
  ...patch,
});

describe('home round card', () => {
  it('casual round: next hole, gross to par and money so far', () => {
    const c = casualCard(casual(5), 'ua');
    expect(c.stats).toEqual([
      { label: 'Hole', value: '6', circled: true },
      { label: 'Gross', value: '−1' },
      { label: 'Money', value: '+$1' },
    ]);
    expect(c).toMatchObject({ started: true, finished: false });
  });

  it('no games: no money; not started: no score', () => {
    const c = casualCard(casual(0, { games: [] }), 'ua');
    expect(c.stats).toEqual([{ label: 'Hole', value: '1', circled: true }, { label: 'Gross', value: '–' }]);
    expect(c.started).toBe(false);
  });

  it('only rounds touched in the last day count as in progress', () => {
    const now = 10 * 24 * 3600 * 1000;
    const list = [casual(3, { updatedAt: now - 1000 }), casual(3, { updatedAt: now - 3 * 24 * 3600 * 1000 }), casual(18, { updatedAt: now, status: 'final' })];
    expect(activeCasualRounds(list, now)).toHaveLength(1);
  });

  const league = (settings, matchups = []) => {
    const event = { id: 'e1', name: 'Round 1', date: '2026-12-03', status: 'open', course, groups: matchups.length ? [] : [['a', 'b']], matchups };
    return {
      item: { leagueId: 'L', leagueName: 'Scribble Classic', memberId: 'b', event },
      data: {
        league: { settings },
        members: ['a', 'b', 'c'].map((id) => ({ id, name: id.toUpperCase(), index: 0, team: null })),
        events: [event],
        scores: { e1: { a: card(4, { 1: 3 }), b: card(3, { 2: 5 }), c: card(6, { 1: 5 }) } },
      },
    };
  };

  it('tournament round: my hole, score and tied position, not assumed first', () => {
    const { item, data } = league({ kind: 'tournament', scoring: 'stroke', net: true, unit: 'individual', rounds: 1 });
    const c = leagueCard(item, data);
    expect(c.stats).toEqual([
      { label: 'Hole', value: '4', circled: true },
      { label: 'Net', value: '+1' },
      { label: 'Position', value: 'T2' },
    ]);
    expect(c.sub).toBe('Steele Canyon · Round 1');
  });

  it('match play says how I stand, from my side', () => {
    const { item, data } = league({ scoring: 'match', season: 'record', net: false, unit: 'individual' }, [{ sides: [['a'], ['b']] }]);
    const c = leagueCard(item, data);
    expect(c.stats[1]).toEqual({ label: 'Match', value: '2 down' });
  });

  it('works before the league has loaded', () => {
    const { item } = league({});
    expect(leagueCard(item, null)).toMatchObject({ started: false, stats: [], title: 'Scribble Classic' });
  });

  it('under way first, then not started, then finished', () => {
    const order = orderCards([{ key: 'done', started: true, finished: true }, { key: 'new', started: false }, { key: 'live', started: true, finished: false }]);
    expect(order.map((c) => c.key)).toEqual(['live', 'new', 'done']);
  });
});

describe('isComingUp', () => {
  it('is tomorrow through 7 days out, never today or later', () => {
    expect(isComingUp('2026-12-03', '2026-12-03')).toBe(false);
    expect(isComingUp('2026-12-04', '2026-12-03')).toBe(true);
    expect(isComingUp('2026-12-10', '2026-12-03')).toBe(true);
    expect(isComingUp('2026-12-11', '2026-12-03')).toBe(false);
    expect(isComingUp('2027-03-18', '2026-12-03')).toBe(false);
    expect(isComingUp(null, '2026-12-03')).toBe(false);
  });
  it('works across a year end and a clock change', () => {
    expect(isComingUp('2027-01-05', '2026-12-29')).toBe(true);
    expect(isComingUp('2027-01-06', '2026-12-29')).toBe(false);
    expect(isComingUp('2027-03-18', '2027-03-11')).toBe(true);
    expect(isComingUp('2027-03-19', '2027-03-11')).toBe(false);
  });
});
