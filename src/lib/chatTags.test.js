import { describe, expect, it } from 'vitest';
import { activeTag, findTags, insertTag, splitTags, tagMatches } from './chatTags.js';
import { notifyChoices, notifySummary } from './notifySettings.js';
import { notificationText } from './notifications.js';
import { pushTarget } from './pushNotifications.js';

const mike = { id: 'm', displayName: 'Mike Jones', username: 'mikej' };
const mike2 = { id: 'm2', displayName: 'Mike Lee' };
const dave = { id: 'd', displayName: 'Dave O’Neil' };
const jose = { id: 'j', displayName: 'José Díaz', username: 'jose.d' };
const all = [mike, mike2, dave, jose];

describe('tagging in club chats', () => {
  it('knows when a tag is being typed', () => {
    expect(activeTag('hey @mi')).toEqual({ start: 4, query: 'mi' });
    expect(activeTag('@')).toEqual({ start: 0, query: '' });
    expect(activeTag('mail me@golf')).toBeNull();
    expect(activeTag('@mike done')).toBeNull();
  });
  it('suggests by any part of the name, or the username', () => {
    expect(tagMatches(all, 'mi').map((p) => p.id)).toEqual(['m', 'm2']);
    expect(tagMatches(all, 'lee').map((p) => p.id)).toEqual(['m2']);
    expect(tagMatches(all, 'jose.').map((p) => p.id)).toEqual(['j']);
    expect(tagMatches(all, '')).toHaveLength(4);
  });
  it('puts the name in where the caret is', () => {
    expect(insertTag('hey @mi you in?', 7, mike)).toEqual({ text: 'hey @Mike Jones you in?', caret: 16 });
  });
  it('finds full names, usernames and first names only one person has', () => {
    expect(findTags('@Mike Jones and @dave, @JOSE.D?', all)).toEqual([
      { id: 'm', name: 'Mike Jones' },
      { id: 'd', name: 'dave' },
      { id: 'j', name: 'JOSE.D' },
    ]);
    expect(findTags('@Mike you in?', all)).toEqual([]); // two Mikes
    expect(findTags('mail bob@dave', all)).toEqual([]);
    expect(findTags('@Davey', all)).toEqual([]);
    expect(findTags('@José', all)).toEqual([{ id: 'j', name: 'José' }]);
  });
  it('two people with the same name: the one picked', () => {
    const twin = { id: 'x', displayName: 'Mike Jones' };
    expect(findTags('@Mike Jones hi', [mike, twin])).toEqual([]);
    expect(findTags('@Mike Jones hi', [mike, twin], [twin])).toEqual([{ id: 'x', name: 'Mike Jones' }]);
  });
  it('splits a message for drawing, back to back tags too', () => {
    const tags = [{ id: 'm', name: 'Mike Jones' }, { id: 'd', name: 'Dave' }];
    expect(splitTags('(@Mike Jones @Dave) hi', tags)).toEqual([
      { text: '(' }, { text: '@Mike Jones', id: 'm' }, { text: ' ' }, { text: '@Dave', id: 'd' }, { text: ') hi' },
    ]);
    expect(splitTags('plain', null)).toEqual([{ text: 'plain' }]);
    expect(splitTags('plain', 'junk')).toEqual([{ text: 'plain' }]);
  });
});

describe('notification settings', () => {
  it('everything on until changed; new kinds follow the older choice', () => {
    expect(Object.values(notifyChoices(null)).every(Boolean)).toBe(true);
    const c = notifyChoices({ message: false, comment: false, mention: true });
    expect(c).toMatchObject({ message: false, club: false, comment: false, mention: true, league: true });
    expect(notifySummary(c)).toBe('5 of 8 on');
    expect(notifySummary(notifyChoices(null))).toBe('All on');
  });
  it('a club tag reads and opens as the club', () => {
    expect(notificationText({ type: 'mention', conversationId: 'c', body: 'CGA · @Omar hi' })).toBe('tagged you in CGA · @Omar hi');
    expect(notificationText({ type: 'mention', postId: 'p', commentId: 'k', body: 'hi' })).toMatch(/mentioned you in a comment/);
    expect(notificationText({ type: 'mention', postId: 'p', commentId: null, body: '' })).toBe('tagged you in a post.');
    expect(notificationText({ type: 'mention', postId: 'p', commentId: null, body: 'Fun day' })).toBe('tagged you in a post: Fun day');
    expect(pushTarget({ kind: 'mention', conversationId: 'c' }).start.name).toBe('thread');
    expect(pushTarget({ kind: 'mention', postId: 'p' }).start.name).toBe('post');
  });
});
