// Swing review threads (supabase/swing_review_thread.sql), pure: the
// messages shown under a swing, what each side may do, and the wording.
// A review is 'open' (waiting for the instructor's first answer),
// 'answered' (the two keep talking) or 'done' (the golfer marked it
// fulfilled; then they rate it 1-5 stars) or 'returned' (the instructor
// asked for a better video; it doesn't count against the golfer's month).
// Tested in reviewThread.test.js.

// The thread in order. Reviews answered before threads existed keep their
// answer only in `reply`: it shows as the instructor's first message.
export function threadItems(review, messages = []) {
  const list = [...messages].sort((a, b) => (a.createdAt ?? '').localeCompare(b.createdAt ?? ''));
  const coachWrote = list.some((m) => m.senderId === review.instructorId);
  if (review.reply && !coachWrote) {
    list.unshift({ id: `reply-${review.id}`, senderId: review.instructorId, body: review.reply, createdAt: review.answeredAt ?? review.createdAt, legacy: true });
  }
  return list;
}

export const isDone = (review) => review.status === 'done';
export const isReturned = (review) => review.status === 'returned';
export const isClosed = (review) => isDone(review) || isReturned(review);

// Either side can write until the golfer marks it fulfilled.
export function canWrite(review, meId) {
  return !isClosed(review) && (meId === review.studentId || meId === review.instructorId);
}

// Only the golfer, and only once the instructor has answered.
export function canFinish(review, meId) {
  return meId === review.studentId && review.status === 'answered';
}

export function canRate(review, meId) {
  return meId === review.studentId && isDone(review);
}

// The instructor can send a poor video back until the review is closed.
export function canReturn(review, meId) {
  return meId === review.instructorId && !isClosed(review);
}

// Does the instructor need to act? (Studio's count and highlight.)
export function needsInstructor(review) {
  return review.status === 'open' || (review.status === 'answered' && review.lastFrom === 'student');
}

// One line under a review in the list, for the instructor or the golfer.
export function reviewStatus(review, role) {
  if (isDone(review)) return review.rating ? `Fulfilled · ${review.rating}★` : 'Fulfilled';
  if (isReturned(review)) return role === 'instructor' ? 'Sent back for a new video' : 'New video needed';
  if (role === 'instructor') {
    if (review.status === 'open') return 'Needs your feedback';
    return review.lastFrom === 'student' ? 'New message' : 'Waiting on the golfer';
  }
  if (review.status === 'open') return 'Waiting for feedback';
  return review.lastFrom === 'instructor' ? 'New feedback' : 'Waiting on the instructor';
}

export const STAR_WORDS = ['', 'Not helpful', 'A little helpful', 'Helpful', 'Very helpful', 'Fantastic'];

// "4.8 ★ (12)" on an instructor's page; nothing until someone has rated.
export function ratingLine(r) {
  if (!r || !r.count) return '';
  return `${Number(r.average).toFixed(1)} ★ (${r.count} review${r.count === 1 ? '' : 's'})`;
}
