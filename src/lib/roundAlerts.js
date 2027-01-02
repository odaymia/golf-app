// Round alerts (supabase/round_alerts.sql). The only code that touches
// round_alerts. The database decides who may send and who can read each one.
import { supabase } from './supabase.js';
import { call } from './social.js';
import { ALERT_HOURS } from './league/alerts.js';

const toAlert = (r) => ({ id: r.id, userId: r.user_id, to: r.to_members, label: r.to_label, body: r.body, createdAt: r.created_at });

// Recent ones I can read, newest first.
export async function listAlerts(eventId) {
  const since = new Date(Date.now() - ALERT_HOURS * 3600000).toISOString();
  const rows = await call(
    supabase.from('round_alerts').select('id, user_id, to_members, to_label, body, created_at').eq('event_id', eventId).gt('created_at', since).order('created_at', { ascending: false }).limit(30),
  );
  return rows.map(toAlert);
}

// members: member ids, or null for everyone.
export async function sendAlert(eventId, { body, members = null, label = 'Everyone' }) {
  try {
    return await call(supabase.rpc('send_round_alert', { p_event: eventId, p_body: body.trim(), p_members: members, p_label: label }));
  } catch (e) {
    throw /send_round_alert/.test(e.message) ? new Error('Alerts aren’t switched on yet. Use Chat for now.') : e;
  }
}

export const takeBackAlert = (id) => call(supabase.from('round_alerts').delete().eq('id', id));

// The ones I've tapped Got it on (this phone).
const KEY = 'scribble:alerts-seen';
export function dismissedAlerts() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}
export function dismissAlert(id) {
  const list = [...dismissedAlerts().filter((x) => x !== id), id].slice(-100);
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // storage blocked: it comes back when the round is opened again
  }
  return list;
}
