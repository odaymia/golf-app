import { describe, it, expect, vi } from 'vitest';
import { pushText, shouldPush, alertPayload } from '../../supabase/functions/send-push/index.ts';

vi.mock('./supabase.js', () => ({ supabase: {} }));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => false, getPlatform: () => 'web' }, registerPlugin: () => ({}) }));
vi.mock('@capacitor/push-notifications', () => ({ PushNotifications: {} }));
const { pushTarget } = await import('./pushNotifications.js');

const n = (type, extra = {}) => ({ id: '1', user_id: 'me', actor_id: 'mike', type, body: '', created_at: 't1', read_at: null, ...extra });

describe('push notification text', () => {
  it('reads like the in-app list, with the person first', () => {
    expect(pushText(n('like'), 'Mike Torres')).toBe('Mike Torres liked your post.');
    expect(pushText(n('comment', { body: 'Nice drive!' }), 'Mike')).toBe('Mike commented: Nice drive!');
    expect(pushText(n('message', { body: 'Tee time is 8:10' }), 'Mike')).toBe('Mike: Tee time is 8:10');
    expect(pushText(n('mention', { conversation_id: 'c1', body: 'CGA · @Omar you in?' }), 'Mike')).toBe('Mike tagged you in CGA · @Omar you in?');
    expect(pushText(n('mention', { post_id: 'p', comment_id: 'k', body: 'nice' }), 'Mike')).toBe('Mike mentioned you in a comment: nice');
    expect(pushText(n('mention', { post_id: 'p', body: '' }), 'Mike')).toBe('Mike tagged you in a post.');
    expect(pushText(n('subs_open', { body: 'from $4.99 a month' }), 'Coach Kim')).toBe('Coach Kim opened subscriptions, from $4.99 a month. You asked to hear first.');
    expect(pushText(n('review_message', { body: 'Try this drill' }), 'Coach Kim')).toBe('Coach Kim wrote about your swing: Try this drill');
    expect(pushText(n('review_followup', { body: 'Got it' }), 'Mike')).toBe('Mike replied about their swing: Got it');
    expect(pushText(n('review_rated', { body: '5 stars' }), 'Mike')).toBe('Mike rated your swing review 5 stars.');
    expect(pushText(n('review_returned', { body: 'Too dark' }), 'Coach Kim')).toBe('Coach Kim asked for a new swing video: Too dark. It doesn’t count toward your month.');
    expect(pushText(n('league_invite', { body: 'Thanksgiving Cup' }), 'Mike')).toBe('Mike added you to Thanksgiving Cup. Accept it on your Golf home screen.');
    expect(pushText(n('follow'), '')).toBe('Someone started following you.');
    // Videos and photos in a chat.
    expect(pushText(n('message', { body: 'Video' }), 'Sean')).toBe('Sean sent a video');
    expect(pushText(n('message', { body: 'Ajji’s · Video' }), 'Sean')).toBe('Sean sent a video in Ajji’s');
    expect(pushText(n('message', { body: 'Ajji’s · Video: Pured it' }), 'Sean')).toBe('Sean sent a video in Ajji’s: Pured it');
    expect(pushText(n('message', { body: 'Ajji’s · Photo' }), 'Sean')).toBe('Sean sent a photo in Ajji’s');
    expect(pushText(n('message', { body: 'Ajji’s · Videos tonight?' }), 'Sean')).toBe('Sean: Ajji’s · Videos tonight?');
    expect(pushText(n('mystery'), 'Mike')).toBe('');
  });
  it('pushes new notifications, and updated ones only when they came back unread', () => {
    expect(shouldPush('INSERT', n('like'), null)).toBe(true);
    expect(shouldPush('INSERT', n('like', { read_at: 'x' }), null)).toBe(false);
    expect(shouldPush('UPDATE', n('message', { created_at: 't2' }), n('message'))).toBe(true); // another message in the chat
    expect(shouldPush('UPDATE', n('message', { read_at: 'x' }), n('message'))).toBe(false); // just marked read
    expect(shouldPush('UPDATE', n('message'), n('message'))).toBe(false); // nothing new
    expect(shouldPush('DELETE', n('like'), null)).toBe(false);
  });
  it('carries the badge, the text and where to go', () => {
    const p = alertPayload(n('message', { conversation_id: 'c1' }), 'Mike: hi', 3);
    expect(p.aps).toEqual({ alert: { body: 'Mike: hi' }, sound: 'default', badge: 3 });
    expect(p).toMatchObject({ kind: 'message', conversationId: 'c1', actorId: 'mike' });
    expect(alertPayload(n('comment'), 'x'.repeat(300), 1).aps.alert.body).toHaveLength(218);
  });
});

describe('tapping a notification', () => {
  it('opens the chat, post, profile, requests, studio or home', () => {
    expect(pushTarget({ kind: 'message', conversationId: 'c1' })).toEqual({ screen: 'social', start: { name: 'thread', params: { conversationId: 'c1' } } });
    expect(pushTarget({ kind: 'like', postId: 'p1', actorId: 'a' }).start).toEqual({ name: 'post', params: { postId: 'p1' } });
    expect(pushTarget({ kind: 'follow', actorId: 'a' }).start).toEqual({ name: 'user', params: { userId: 'a' } });
    expect(pushTarget({ kind: 'follow_request', actorId: 'a' }).start.name).toBe('activity');
    expect(pushTarget({ kind: 'review_request', actorId: 'a' }).start.name).toBe('studio');
    expect(pushTarget({ kind: 'review_followup', actorId: 'a' }).start.name).toBe('studio');
    expect(pushTarget({ kind: 'review_rated', actorId: 'a' }).start.name).toBe('studio');
    expect(pushTarget({ kind: 'review_message', actorId: 'coach' }).start).toEqual({ name: 'user', params: { userId: 'coach' } });
    expect(pushTarget({ kind: 'review_returned', actorId: 'coach' }).start).toEqual({ name: 'user', params: { userId: 'coach' } });
    expect(pushTarget({ kind: 'league_invite', leagueId: 'l1' })).toEqual({ screen: 'home' });
    expect(pushTarget({})).toEqual({ screen: 'home' });
  });
});
