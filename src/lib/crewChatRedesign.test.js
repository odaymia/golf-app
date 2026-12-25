import { describe, it, expect } from 'vitest';
import {
  CHAT_VIDEO_MAX_MB,
  MEMBER_COLORS,
  canDelete,
  canEdit,
  copyText,
  durationText,
  eventStatus,
  groupMessages,
  isReplySwipe,
  mediaBox,
  memberColor,
  mergeMessages,
  messageBody,
  pinText,
  planStatus,
  prependMessages,
  reactionEmoji,
  videoProblem,
} from './crewChat.js';

const msg = (id, senderId, createdAt, extra = {}) => ({ id, senderId, createdAt, kind: 'text', body: id, ...extra });

describe('club chat redesign', () => {
  it('groups messages from the same person in a row', () => {
    const list = [
      msg('a', 'sean', '2026-12-19T18:52:00Z'),
      msg('b', 'sean', '2026-12-19T18:53:00Z'),
      msg('c', 'me', '2026-12-19T18:54:00Z'),
      msg('d', 'sean', '2026-12-19T18:55:00Z'),
      msg('e', 'sean', '2026-12-19T19:30:00Z'), // over 10 minutes later: a new group
    ];
    const g = groupMessages(list);
    expect(g.map((x) => x.first)).toEqual([true, false, true, true, true]);
    expect(g.map((x) => x.last)).toEqual([false, true, true, true, true]);
    expect(g[0].newDay).toBe(true);
    expect(g[1].newDay).toBe(false);
  });

  it('a new day starts a new group', () => {
    const g = groupMessages([msg('a', 'sean', '2026-12-18T12:00:00'), msg('b', 'sean', '2026-12-19T12:01:00')]);
    expect(g[1].newDay).toBe(true);
    expect(g[1].first).toBe(true);
  });

  it('gives each member the same color every time', () => {
    expect(memberColor('user-1')).toBe(memberColor('user-1'));
    expect(MEMBER_COLORS).toContain(memberColor('user-2'));
    const many = new Set(Array.from({ length: 40 }, (_, i) => memberColor(`u${i}`)));
    expect(many.size).toBeGreaterThan(4);
  });

  it('merges the latest page with older messages already loaded', () => {
    const older = [msg('a', 'x', '2026-12-19T10:00:00Z'), msg('b', 'x', '2026-12-19T11:00:00Z'), msg('gone', 'x', '2026-12-19T12:30:00Z')];
    const page = [msg('c', 'x', '2026-12-19T12:00:00Z'), msg('d', 'x', '2026-12-19T13:00:00Z', { body: 'edited' })];
    const pending = msg('tmp', 'me', '2026-12-19T13:05:00Z', { pending: true });
    const merged = mergeMessages([...older, pending], page);
    expect(merged.map((m) => m.id)).toEqual(['a', 'b', 'c', 'd', 'tmp']); // 'gone' was deleted on the server
    expect(merged[3].body).toBe('edited');
    expect(mergeMessages([pending], []).map((m) => m.id)).toEqual(['tmp']);
    expect(prependMessages(page, [older[0], page[0]]).map((m) => m.id)).toEqual(['a', 'c', 'd']);
  });

  it('edit, delete and copy', () => {
    expect(canEdit(msg('a', 'me', 't'), 'me')).toBe(true);
    expect(canEdit(msg('a', 'me', 't', { kind: 'photo' }), 'me')).toBe(false);
    expect(canEdit(msg('a', 'sean', 't'), 'me')).toBe(false);
    expect(canDelete(msg('a', 'me', 't', { kind: 'poll' }), 'me')).toBe(true);
    expect(canDelete(msg('a', 'sean', 't'), 'me')).toBe(false);
    expect(copyText(msg('a', 'x', 't', { body: 'See you' }))).toBe('See you');
    expect(copyText({ kind: 'photo', body: 'Photo' })).toBe('');
    expect(copyText({ kind: 'video', body: 'Video: nice', data: { caption: 'nice' } })).toBe('nice');
  });

  it('swipe right to reply', () => {
    expect(isReplySwipe(70, 5)).toBe(true);
    expect(isReplySwipe(30, 0)).toBe(false);
    expect(isReplySwipe(70, 60)).toBe(false); // mostly scrolling
    expect(isReplySwipe(-80, 0)).toBe(false);
  });

  it('videos: body, limits, length and shape', () => {
    expect(messageBody('video', {}, '')).toBe('Video');
    expect(messageBody('video', {}, ' Nice drive ')).toBe('Video: Nice drive');
    expect(pinText({ kind: 'video', body: 'Video: x', data: { caption: 'x' } })).toBe('Video: x');
    expect(videoProblem({ size: 20 * 1024 * 1024, duration: 60 })).toBeNull();
    expect(videoProblem({ size: 1000, duration: Infinity })).toBeNull(); // no known length
    expect(videoProblem({ size: (CHAT_VIDEO_MAX_MB + 1) * 1024 * 1024, duration: 60 })).toMatch(/too big/);
    expect(videoProblem({ size: 1000, duration: 200 })).toMatch(/up to 3 minutes/);
    expect(videoProblem({ size: 1000, duration: 30 }, { maxSeconds: 20 })).toMatch(/0:30/);
    expect(durationText(42)).toBe('0:42');
    expect(durationText(185.4)).toBe('3:05');
    expect(durationText(3730)).toBe('1:02:10');
    expect(mediaBox(1080, 1920)).toEqual({ width: 180, height: 320 });
    expect(mediaBox(1920, 1080)).toEqual({ width: 240, height: 135 });
    expect(mediaBox(0, 0)).toEqual({ width: 240, height: 240 });
  });

  it('old reactions show as emoji', () => {
    expect(reactionEmoji('like')).toBe('❤️');
    expect(reactionEmoji('haha')).toBe('😂');
    expect(reactionEmoji('🔥')).toBe('🔥');
  });

  it('round plan card status', () => {
    const t = (spotsLeft, n = 0) => ({ spotsLeft, in: Array(n).fill('x') });
    expect(planStatus({ date: '2026-12-01' }, t(null), '2026-12-19')).toMatchObject({ open: false, state: 'past' });
    expect(planStatus({ date: '2026-12-26', spots: 4 }, t(0, 4), '2026-12-19')).toMatchObject({ label: 'Full · wait list open', state: 'full' });
    expect(planStatus({ date: '2026-12-26', spots: 4 }, t(1, 3), '2026-12-19').label).toBe('1 spot left');
    expect(planStatus({ date: '2026-12-26' }, t(null, 2), '2026-12-19').label).toBe('2 in');
  });

  it('tournament / league card status', () => {
    const today = '2026-12-19';
    expect(eventStatus(undefined).state).toBe('loading');
    expect(eventStatus(null).label).toBe('No longer available');
    expect(eventStatus({ rounds: [{ status: 'final', date: '2026-12-01' }] }, {}, today).label).toBe('Finished');
    expect(eventStatus({ me: 'player', rounds: [{ status: 'open', date: '2026-12-26' }] }, {}, today).label).toBe('You’re in');
    expect(eventStatus({ rounds: [{ status: 'open', date: '2026-12-10' }] }, { reason: null }, today).state).toBe('started');
    expect(eventStatus({ rounds: [] }, { reason: 'full', spotsLeft: 0 }, today).label).toBe('Full');
    expect(eventStatus({ rounds: [] }, { reason: 'closed' }, today).label).toBe('Sign-up closed');
    expect(eventStatus({ rounds: [] }, { reason: 'off' }, today).label).toBe('Sign-up not open');
    expect(eventStatus({ rounds: [{ date: '2026-12-26' }] }, { reason: null, spotsLeft: 3 }, today)).toMatchObject({ label: '3 spots left', open: true });
  });
});
