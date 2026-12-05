// Owner dashboard data (supabase/admin_stats.sql). Only owner accounts
// (public.app_admins) get anything back.
import { supabase } from './supabase.js';

export async function amIAdmin() {
  const { data, error } = await supabase.rpc('am_i_admin');
  if (error) throw new Error(/am_i_admin/.test(error.message) ? 'Run supabase/admin_stats.sql in Supabase first.' : error.message);
  return !!data;
}

export async function loadAdminStats() {
  const { data, error } = await supabase.rpc('admin_stats');
  if (error) throw new Error(error.message);
  return data;
}

// Every account (owners only): [{ user_id, email, name, username, joined,
// last_seen, active_days_30, leagues }], newest first.
export async function loadAdminUsers() {
  const { data, error } = await supabase.rpc('admin_users');
  if (error) throw new Error(/admin_users/.test(error.message) ? 'Run the latest supabase/admin_stats.sql to see the user list.' : error.message);
  return data ?? [];
}

// Free for life (supabase/billing.sql): who has it, as { userId: { note, since } }.
export async function loadFreeAccess() {
  const { data, error } = await supabase.rpc('admin_free_access');
  if (error) throw new Error(/admin_free_access/.test(error.message) ? 'Run the latest supabase/billing.sql to give free access.' : error.message);
  return Object.fromEntries((data ?? []).map((r) => [r.user_id, { note: r.note, since: r.created_at }]));
}

export async function setFreeAccess(userId, on, note = '') {
  const { error } = await supabase.rpc('set_free_access', { p_user: userId, p_on: on, p_note: note });
  if (error) throw new Error(error.message);
}
