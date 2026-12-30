// Push notifications on the iPhone app (supabase/push_notifications.sql,
// Edge Function send-push). The only code that registers for pushes or
// handles a tapped notification. Website and Android: does nothing.
// pushTarget is pure and tested.
import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { supabase } from './supabase.js';

import { nativeLive as Native } from './liveActivity.js'; // the LiveLeaderboard plugin also has environment() + setBadge()
export const pushSupported = () => Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios';

const TOKEN_KEY = 'scribble:push-token';
let started = false;

// 'none' (no push here: website, Android) | 'prompt' (Apple hasn't asked yet)
// | 'granted' | 'denied'. PushAsk.jsx explains the alerts before Apple asks.
export async function pushState() {
  if (!pushSupported()) return 'none';
  return PushNotifications.checkPermissions().then(
    (p) => (p.receive === 'prompt-with-rationale' ? 'prompt' : p.receive),
    () => 'none',
  );
}

// Ask once (iOS shows "Scribble Would Like to Send You Notifications"),
// then save this phone's token for the signed-in member. Safe to call on
// every app start: once allowed it just refreshes the token.
export async function startPush() {
  if (!pushSupported() || started) return;
  started = true;
  try {
    PushNotifications.addListener('registration', async ({ value }) => {
      const { env } = await Native.environment().catch(() => ({ env: 'production' }));
      try {
        localStorage.setItem(TOKEN_KEY, value);
      } catch {
        // fine
      }
      const { error } = await supabase.rpc('save_push_device', { p_token: value, p_platform: 'ios', p_env: env });
      if (error) console.warn('Push: saving this phone failed:', error.message);
      else console.info('Push: this phone is saved for notifications');
    });
    PushNotifications.addListener('registrationError', (e) => console.warn('Push registration', e?.error ?? e));
    let perm = await PushNotifications.checkPermissions();
    if (perm.receive === 'prompt' || perm.receive === 'prompt-with-rationale') perm = await PushNotifications.requestPermissions();
    if (perm.receive === 'granted') await PushNotifications.register();
  } catch (e) {
    console.warn('Push', e?.message ?? e);
  }
}

// Signing out: this phone stops getting that member's notifications.
export async function stopPush() {
  if (!pushSupported()) return;
  let token = null;
  try {
    token = localStorage.getItem(TOKEN_KEY);
  } catch {
    // fine
  }
  if (token) await supabase.rpc('forget_push_device', { p_token: token }).catch(() => {});
  await setAppBadge(0);
}

export async function setAppBadge(count) {
  if (!pushSupported()) return;
  await Native.setBadge({ count }).catch(() => {});
}

// Where a tapped notification goes. data: the push's extra keys (kind,
// postId, conversationId, actorId, leagueId). Returns one of:
//   { screen: 'social', start: { name, params } }  or  { screen: 'league', leagueId }  or  { screen: 'home' }
export function pushTarget(data = {}) {
  const { kind, postId, conversationId, actorId, leagueId } = data;
  if ((kind === 'message' || kind === 'mention') && conversationId) return { screen: 'social', start: { name: 'thread', params: { conversationId } } };
  if ((kind === 'league_invite' || kind === 'round_added') && leagueId) return { screen: 'home' };
  if (['review_request', 'review_followup', 'review_rated'].includes(kind)) return { screen: 'social', start: { name: 'studio', params: {} } };
  if (['follow', 'follow_request', 'follow_accept', 'review_answer', 'review_message', 'review_returned'].includes(kind) && actorId)
    return { screen: 'social', start: kind === 'follow_request' ? { name: 'activity', params: {} } : { name: 'user', params: { userId: actorId } } };
  if (postId) return { screen: 'social', start: { name: 'post', params: { postId } } };
  if (actorId) return { screen: 'social', start: { name: 'user', params: { userId: actorId } } };
  return { screen: 'home' };
}

// Taps can arrive before the app is ready (opened from a notification):
// keep the latest until App reads it.
let pendingTap = null;
let tapListener = null;
export function watchPushTaps() {
  if (!pushSupported()) return;
  PushNotifications.addListener('pushNotificationActionPerformed', ({ notification }) => {
    const target = pushTarget(notification?.data ?? {});
    if (tapListener) tapListener(target);
    else pendingTap = target;
  }).catch(() => {});
}
export function onPushTap(fn) {
  tapListener = fn;
  if (pendingTap) {
    fn(pendingTap);
    pendingTap = null;
  }
  return () => {
    if (tapListener === fn) tapListener = null;
  };
}
