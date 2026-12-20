import { Capacitor } from '@capacitor/core';
import { appKind, appTag } from './appVersion.js';
// Usage numbers for the owner dashboard (supabase/admin_stats.sql): one
// "opened the app today" per person per day, and casual rounds started (those
// live only on the phone), plus minutes on screen (startHeartbeat below,
// supabase/admin_detail.sql). Nothing else is tracked. Always fails soft: the
// app never waits on or shows an error for these.
import { supabase } from './supabase.js';

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' });
const key = (userId) => `golf-app:visit:${userId}`;

// At most one call a day per person on this phone.
export async function logVisit(userId, storage = globalThis.localStorage) {
  if (!userId) return;
  try {
    if (storage.getItem(key(userId)) === today()) return;
    const { error } = await supabase.rpc('log_visit');
    if (!error) storage.setItem(key(userId), today());
  } catch {
    // offline, or admin_stats.sql not run yet
  }
}

export async function logEvent(kind) {
  try {
    await supabase.rpc('log_event', { p_kind: kind });
  } catch {
    // fail soft
  }
}

// Time in the app (supabase/admin_detail.sql): while the app is on screen,
// one log_heartbeat() a minute (the first right away). Nothing while it's in
// the background or offline; errors are ignored. The server adds at most one
// minute per minute. Returns a stop function.
// Where this copy of the app runs, for the dashboard's App column.
function myAppTag() {
  let standalone = false;
  try {
    standalone = globalThis.matchMedia?.('(display-mode: standalone)').matches || globalThis.navigator?.standalone === true;
  } catch {
    // no matchMedia: a plain browser
  }
  return appTag(appKind({ platform: Capacitor.getPlatform(), standalone }));
}

// Older SQL (before app_version.sql) has log_heartbeat() with no arguments.
const heartbeat = () =>
  supabase.rpc('log_heartbeat', { p_app: myAppTag() }).then((r) => (r.error ? supabase.rpc('log_heartbeat') : r));

export function startHeartbeat({ doc = globalThis.document, nav = globalThis.navigator, rpc = heartbeat, every = 60_000 } = {}) {
  if (!doc) return () => {};
  let timer = null;
  const ping = () => {
    if (doc.visibilityState !== 'visible' || nav?.onLine === false) return;
    try {
      Promise.resolve(rpc()).catch(() => {});
    } catch {
      // fail soft
    }
  };
  const sync = () => {
    clearInterval(timer);
    timer = null;
    if (doc.visibilityState !== 'visible') return;
    ping();
    timer = setInterval(ping, every);
  };
  sync();
  doc.addEventListener('visibilitychange', sync);
  return () => {
    clearInterval(timer);
    doc.removeEventListener('visibilitychange', sync);
  };
}
