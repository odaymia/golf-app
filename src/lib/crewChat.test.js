import { describe, it, expect } from 'vitest';
import { cleanPlan, cleanPoll, dayLabel, eventData, initials, messageBody, namesText, nextReaction, pinText, planProblem, planTally, pollChoose, pollProblem, pollTally, reactionTally, seenBy, seenText, timeText } from './crewChat.js';

describe('club chat', () => {
  it('times and inbox lines', () => {
    expect(timeText('08:10')).toBe('8:10 AM');
    expect(timeText('12:05')).toBe('12:05 PM');
    expect(timeText('00:30')).toBe('12:30 AM');
    expect(timeText('')).toBe('');
    expect(messageBody('text', null, '  hi  ')).toBe('hi');
    expect(messageBody('photo', {}, '')).toBe('Photo');
    expect(messageBody('poll', { question: 'Where Saturday?' })).toBe('Poll: Where Saturday?');
    expect(messageBody('plan', { date: '2026-12-12', time: '08:10', course: 'Steele Canyon' })).toMatch(/^Round: .*Dec 12 · 8:10 AM at Steele Canyon$/);
    expect(messageBody('event', { kind: 'tournament', name: 'Member-Guest' })).toBe('Tournament: Member-Guest. Tap I’m in to sign up.');
  });

  it('polls: checks, tally, choosing', () => {
    expect(pollProblem({ question: '', options: ['a', 'b'] })).toBe('Ask a question.');
    expect(pollProblem({ question: 'Q', options: ['a', ' '] })).toBe('Give at least two choices.');
    expect(pollProblem({ question: 'Q', options: ['Steele', 'steele'] })).toBe('Two choices are the same.');
    expect(pollProblem({ question: 'Q', options: ['a', 'b'] })).toBeNull();
    expect(cleanPoll({ question: 'Q', options: ['1', '2', '3', '4', '5', '6', '7'] }).options).toHaveLength(6);
    const data = { question: 'Where?', options: ['A', 'B', 'C'] };
    const votes = [
      { userId: 'me', choice: '1' },
      { userId: 'x', choice: '1' },
      { userId: 'y', choice: '0' },
    ];
    const t = pollTally(data, votes, 'me');
    expect(t.voted).toBe(3);
    expect(t.options.map((o) => [o.count, o.pct, o.mine])).toEqual([
      [1, 33, false],
      [2, 67, true],
      [0, 0, false],
    ]);
    expect(pollChoose(data, t, 2)).toEqual(['2']); // single: switch
    expect(pollChoose(data, t, 1)).toEqual([]); // tap mine again: take it back
    const multi = { ...data, multi: true };
    expect(pollChoose(multi, t, 2)).toEqual(['1', '2']);
  });

  it('plans: who is in, wait list, mine', () => {
    expect(planProblem({ date: '', course: 'X' })).toBe('Pick a day.');
    expect(planProblem({ date: '2026-12-01', course: 'X' }, '2026-12-06')).toBe('That day has passed.');
    expect(planProblem({ date: '2026-12-12', course: '' }, '2026-12-06')).toBe('Say where you’re playing.');
    expect(planProblem({ date: '2026-12-12', course: 'Steele' }, '2026-12-06')).toBeNull();
    expect(cleanPlan({ date: '2026-12-12', time: '8:10', spots: '4' })).toMatchObject({ time: '', spots: 4 });
    const votes = [
      { userId: 'a', choice: 'in', at: '1' },
      { userId: 'b', choice: 'out', at: '2' },
      { userId: 'c', choice: 'in', at: '3' },
      { userId: 'me', choice: 'in', at: '4' },
    ];
    expect(planTally({ spots: 2 }, votes, 'me')).toEqual({ in: ['a', 'c'], waitlist: ['me'], out: ['b'], mine: 'wait', spotsLeft: 0 });
    expect(planTally({ spots: 4 }, votes, 'b')).toMatchObject({ mine: 'out', spotsLeft: 1 });
    expect(planTally({ spots: null }, votes, 'a')).toMatchObject({ in: ['a', 'c', 'me'], spotsLeft: null, mine: 'in' });
  });

  it('events, days, names', () => {
    expect(eventData({ id: 'L', code: 'ABC', name: 'Champs', settings: { kind: 'tournament' } }, { date: '2026-12-12', course: { name: 'Steele' } })).toEqual({
      leagueId: 'L',
      code: 'ABC',
      name: 'Champs',
      kind: 'tournament',
      date: '2026-12-12',
      course: 'Steele',
    });
    const now = new Date('2026-12-06T15:00:00');
    expect(dayLabel('2026-12-06T08:00:00', now)).toBe('Today');
    expect(dayLabel('2026-12-05T23:00:00', now)).toBe('Yesterday');
    expect(initials('Saturday Crew')).toBe('SC');
    expect(initials('dawgs')).toBe('DA');
    expect(initials('2027 CGA TOUR')).toBe('CGA');
    expect(initials('Test club')).toBe('TC');
    expect(initials('2027')).toBe('20');
    const nameOf = (id) => ({ a: 'Mike', b: 'Dave' })[id];
    expect(namesText(['a', 'b', 'me'], nameOf, 'me')).toBe('Mike, Dave and you');
    expect(namesText(['a'], nameOf, 'me')).toBe('Mike');
  });

  describe('round plan course', () => {
    it('keeps the course page key only for shared courses', () => {
      expect(cleanPlan({ date: '2099-01-01', course: 'Steele Canyon', courseKey: 'oga-123', place: 'Jamul, CA' })).toMatchObject({ courseKey: 'oga-123', place: 'Jamul, CA' });
      expect(cleanPlan({ date: '2099-01-01', course: 'Sycuan', courseKey: 'sc-willow' }).courseKey).toBe('sc-willow');
      expect(cleanPlan({ date: '2099-01-01', course: 'My muni', courseKey: 'k3j2h1' }).courseKey).toBe(null); // typed in: no page
      expect(cleanPlan({ date: '2099-01-01', course: '', courseKey: 'oga-1', place: 'X' })).toMatchObject({ courseKey: null, place: '' });
    });
  });

  describe('reactions', () => {
    const r = (userId, reaction, at) => ({ userId, reaction, at });
    it('counts each kind in a fixed order and knows mine', () => {
      // Old app versions' 'like' / 'haha' show as the emoji, mixed with new ones.
      const t = reactionTally([r('a', 'haha', '2'), r('me', 'like', '3'), r('b', '❤️', '1'), r('c', '🔥', '4')], 'me');
      expect(t.list.map((x) => [x.key, x.count, x.mine])).toEqual([
        ['❤️', 2, true],
        ['😂', 1, false],
        ['🔥', 1, false],
      ]);
      expect(t.list[0].users).toEqual(['b', 'me']);
      expect(t.mine).toBe('❤️');
      expect(reactionTally([], 'me')).toEqual({ list: [], mine: null });
    });
    it('the same one again takes it back', () => {
      expect(nextReaction('❤️', '❤️')).toBe(null);
      expect(nextReaction('❤️', '😂')).toBe('😂');
      expect(nextReaction(null, '🔥')).toBe('🔥');
    });
  });

  describe('seen by', () => {
    const m = { senderId: 'me', createdAt: '2026-12-09T10:00:00.000Z' };
    const names = { a: 'Mike', b: 'Dave', c: 'Sam', d: 'Ana', e: 'Lee' };
    it('people who opened the chat after it was sent, first first', () => {
      const times = { a: '2026-12-09T10:05:00.000Z', b: '2026-12-09T09:00:00.000Z', c: '2026-12-09T10:01:00.000Z', me: '2026-12-09T11:00:00.000Z' };
      expect(seenBy(m, times, 'me')).toEqual(['c', 'a']);
      expect(seenBy(m, times, 'me', new Set(['c']))).toEqual(['a']);
      expect(seenBy(m, {}, 'me')).toEqual([]);
    });
    it('reads naturally', () => {
      const n = (id) => names[id];
      expect(seenText([], n, 4)).toBe('');
      expect(seenText(['a'], n, 4)).toBe('Seen by Mike');
      expect(seenText(['a', 'b'], n, 4)).toBe('Seen by Mike and Dave');
      expect(seenText(['a', 'b', 'c'], n, 5)).toBe('Seen by Mike, Dave and Sam');
      expect(seenText(['a', 'b', 'c', 'd'], n, 5)).toBe('Seen by Mike, Dave and 2 others');
      expect(seenText(['a', 'b'], n, 2)).toBe('Seen by everyone');
      expect(seenText(['a'], n, 1)).toBe('Seen by Mike'); // a DM-sized club: just the name
    });
  });

  it('pinned messages in one line', () => {
    expect(pinText({ kind: 'text', body: 'Tee times moved to 8' })).toBe('Tee times moved to 8');
    expect(pinText({ kind: 'photo', body: 'Photo' })).toBe('Photo');
    expect(pinText({ kind: 'photo', body: 'Our four' })).toBe('Photo: Our four');
    expect(pinText({ kind: 'plan', body: 'Round: Sat, Dec 12 at Sycuan' })).toBe('Round: Sat, Dec 12 at Sycuan');
  });
});
