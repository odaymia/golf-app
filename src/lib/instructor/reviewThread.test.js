import { describe, expect, it } from 'vitest';
import { canFinish, canRate, canReturn, canWrite, needsInstructor, ratingLine, reviewStatus, threadItems } from './reviewThread.js';

const base = { id: 'r1', instructorId: 'coach', studentId: 'golfer', status: 'open', reply: '', createdAt: '2026-12-01T10:00:00Z' };

describe('swing review threads', () => {
  it('orders messages and shows an old answer as the first coach message', () => {
    const msgs = [
      { id: 'b', senderId: 'golfer', body: 'thanks', createdAt: '2026-12-02T10:00:00Z' },
      { id: 'a', senderId: 'golfer', body: 'one more', createdAt: '2026-12-01T12:00:00Z' },
    ];
    const old = { ...base, status: 'answered', reply: 'Keep your head still', answeredAt: '2026-12-01T11:00:00Z' };
    expect(threadItems(old, msgs).map((m) => m.body)).toEqual(['Keep your head still', 'one more', 'thanks']);
    // once the coach has written in the thread, the reply copy isn't repeated
    const coach = [{ id: 'c', senderId: 'coach', body: 'Keep your head still', createdAt: '2026-12-01T11:00:00Z' }];
    expect(threadItems(old, coach)).toHaveLength(1);
    expect(threadItems(base, [])).toEqual([]);
  });

  it('lets both sides write until fulfilled; only the golfer finishes and rates', () => {
    const answered = { ...base, status: 'answered' };
    expect(canWrite(base, 'coach')).toBe(true);
    expect(canWrite(answered, 'golfer')).toBe(true);
    expect(canWrite(answered, 'stranger')).toBe(false);
    expect(canFinish(base, 'golfer')).toBe(false); // no feedback yet
    expect(canFinish(answered, 'golfer')).toBe(true);
    expect(canFinish(answered, 'coach')).toBe(false);
    const done = { ...base, status: 'done' };
    expect(canWrite(done, 'golfer')).toBe(false);
    expect(canWrite(done, 'coach')).toBe(false);
    expect(canRate(done, 'golfer')).toBe(true);
    expect(canRate(done, 'coach')).toBe(false);
    expect(canRate(answered, 'golfer')).toBe(false);
  });

  it('says whose turn it is', () => {
    expect(needsInstructor(base)).toBe(true);
    expect(needsInstructor({ ...base, status: 'answered', lastFrom: 'student' })).toBe(true);
    expect(needsInstructor({ ...base, status: 'answered', lastFrom: 'instructor' })).toBe(false);
    expect(needsInstructor({ ...base, status: 'done', lastFrom: 'student' })).toBe(false);
    expect(reviewStatus(base, 'instructor')).toBe('Needs your feedback');
    expect(reviewStatus({ ...base, status: 'answered', lastFrom: 'student' }, 'instructor')).toBe('New message');
    expect(reviewStatus({ ...base, status: 'answered', lastFrom: 'instructor' }, 'instructor')).toBe('Waiting on the golfer');
    expect(reviewStatus({ ...base, status: 'answered', lastFrom: 'instructor' }, 'student')).toBe('New feedback');
    expect(reviewStatus(base, 'student')).toBe('Waiting for feedback');
    expect(reviewStatus({ ...base, status: 'done', rating: 5 }, 'student')).toBe('Fulfilled · 5★');
    expect(reviewStatus({ ...base, status: 'done' }, 'instructor')).toBe('Fulfilled');
  });

  it('lets the instructor send a poor video back until the review is closed', () => {
    const back = { ...base, status: 'returned', returnedReason: 'Too dark' };
    expect(canReturn(base, 'coach')).toBe(true);
    expect(canReturn({ ...base, status: 'answered' }, 'coach')).toBe(true);
    expect(canReturn(base, 'golfer')).toBe(false);
    expect(canReturn(back, 'coach')).toBe(false);
    expect(canReturn({ ...base, status: 'done' }, 'coach')).toBe(false);
    expect(canWrite(back, 'golfer')).toBe(false);
    expect(canFinish(back, 'golfer')).toBe(false);
    expect(needsInstructor(back)).toBe(false);
    expect(reviewStatus(back, 'student')).toBe('New video needed');
    expect(reviewStatus(back, 'instructor')).toBe('Sent back for a new video');
  });

  it('shows an instructor rating only once someone rated', () => {
    expect(ratingLine(null)).toBe('');
    expect(ratingLine({ average: 0, count: 0 })).toBe('');
    expect(ratingLine({ average: 4.75, count: 12 })).toBe('4.8 ★ (12 reviews)');
    expect(ratingLine({ average: '5.0', count: 1 })).toBe('5.0 ★ (1 review)');
  });
});
