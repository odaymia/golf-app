// The swing review screen, rendered for each side and state (no network).
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('../../lib/instructors.js', () => ({
  listReviewMessages: vi.fn(() => Promise.resolve([])),
  listAllMyReviews: vi.fn(() => Promise.resolve([])),
  sendReviewMessage: vi.fn(),
  deleteReviewMessage: vi.fn(),
  finishReview: vi.fn(),
  rateReview: vi.fn(),
  returnReview: vi.fn(),
}));
const { default: ReviewThread } = await import('./ReviewThread.jsx');

const review = { id: 'r', instructorId: 'coach', studentId: 'golfer', status: 'open', reply: '', note: 'slicing', videoUrl: 'https://x/v.mp4', createdAt: '2026-12-01T10:00:00Z' };
const html = (r, me) => renderToStaticMarkup(<ReviewThread review={r} meId={me} otherName="Kim" />);

describe('ReviewThread', () => {
  it('gives the instructor download, feedback and "ask for a new video"', () => {
    const h = html(review, 'coach');
    expect(h).toContain('Download video');
    expect(h).toContain('Send feedback');
    expect(h).toContain('Ask for a new one');
    expect(h).not.toContain('Mark as fulfilled');
  });
  it('lets the golfer follow up, then fulfil, then rate', () => {
    expect(html(review, 'golfer')).not.toContain('Mark as fulfilled'); // no answer yet
    const answered = { ...review, status: 'answered', reply: 'Head still', answeredAt: '2026-12-01T11:00:00Z', lastFrom: 'instructor' };
    const a = html(answered, 'golfer');
    expect(a).toContain('Head still');
    expect(a).toContain('Mark as fulfilled');
    expect(a).toContain('Ask a follow-up question');
    const done = html({ ...answered, status: 'done' }, 'golfer');
    expect(done).toContain('Rate this review');
    expect(done).not.toContain('Ask a follow-up question');
    expect(html({ ...answered, status: 'done', rating: 5, ratingNote: 'Great' }, 'coach')).toContain('Fantastic');
  });
  it('tells the golfer when a new video was asked for', () => {
    const h = html({ ...review, status: 'returned', returnedReason: 'Too dark', videoUrl: null }, 'golfer');
    expect(h).toContain('Kim asked for a new video.');
    expect(h).toContain('Too dark');
    expect(h).not.toContain('Ask a follow-up question');
  });
});
