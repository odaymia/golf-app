import { describe, expect, it } from 'vitest';
import { clubEvents } from './clubs.js';

const L = (id, name, kind, extra = {}) => ({ id, name, settings: { kind, ...extra } });
const R = (league_id, event_date, status = 'scheduled', name = 'Week') => ({ league_id, event_date, status, name });
const T = '2026-12-04';

describe('clubEvents', () => {
  it('orders by next round, then nothing scheduled, then finished', () => {
    const list = clubEvents(
      [L('done', 'Old Classic', 'tournament'), L('idle', 'Seniors', 'league'), L('late', 'Ladies', 'league'), L('soon', 'Mens', 'league')],
      [R('done', '2026-11-01', 'final'), R('late', '2026-12-20'), R('soon', '2026-12-18'), R('soon', '2026-12-04', 'scheduled', 'Week 2'), R('soon', '2026-11-20', 'final')],
      T,
    );
    expect(list.map((e) => [e.id, e.state])).toEqual([['soon', 'next'], ['late', 'next'], ['idle', 'open'], ['done', 'done']]);
    expect(list[0].next).toEqual({ name: 'Week 2', date: '2026-12-04' });
    expect(list[0]).toMatchObject({ rounds: 3, finals: 1 });
  });
  it('a tournament with planned rounds left, or an old round still open, is not finished', () => {
    const [a] = clubEvents([L('t', 'Two day', 'tournament', { rounds: 2 })], [R('t', '2026-12-01', 'final')], T);
    expect(a.state).toBe('open');
    const [b] = clubEvents([L('t', 'One day', 'tournament')], [R('t', '2026-12-01')], T);
    expect(b.state).toBe('open');
  });
  it('a league between weeks is never finished', () => {
    expect(clubEvents([L('l', 'Mens', 'league')], [R('l', '2026-12-01', 'final')], T)[0].state).toBe('open');
  });
});
