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

// supabase/admin_detail.sql -------------------------------------------------
const needDetail = (error, fn) => new Error(new RegExp(fn).test(error.message) ? 'Run supabase/admin_detail.sql in Supabase to see this.' : error.message);

// Right now: { in_app, playing, minutes_today, rounds: [{ kind, name, course, players, holes, last_at }] }.
export async function loadLive() {
  const { data, error } = await supabase.rpc('admin_live');
  if (error) throw needDetail(error, 'admin_live');
  return data;
}

// Time in the app per person, as { userId: { minutes_7, minutes_30, minutes_total, seen_at } }.
export async function loadUserMinutes() {
  const { data, error } = await supabase.rpc('admin_user_minutes');
  if (error) throw needDetail(error, 'admin_user_minutes');
  return Object.fromEntries((data ?? []).map((r) => [r.user_id, r]));
}

// { userId: { app: 'iphone 1.0.7' | 'browser 1.0.7' | 'old' …, at } }
// (supabase/app_version.sql; empty before it's run).
export async function loadAppVersions() {
  const { data, error } = await supabase.rpc('admin_app_versions');
  if (error) return {};
  return data ?? {};
}

// One person: { usage, casual_started, casual: [...], league: [...] }.
export async function loadUserDetail(userId) {
  const { data, error } = await supabase.rpc('admin_user_detail', { p_user: userId });
  if (error) throw needDetail(error, 'admin_user_detail');
  return data;
}

// supabase/admin_delete.sql: delete for everyone (owners only). Can't be undone.
async function adminDelete(fn, args) {
  const { error } = await supabase.rpc(fn, args);
  if (error) throw new Error(new RegExp(fn).test(error.message) ? 'Run supabase/admin_delete.sql in Supabase first.' : error.message);
}
export const deleteCasualRound = (id) => adminDelete('admin_delete_casual_round', { p_round: id });
export const deleteLeagueRound = (eventId) => adminDelete('admin_delete_league_round', { p_event: eventId });
export const deleteCompetition = (eventId) => adminDelete('admin_delete_competition', { p_event: eventId });

// supabase/admin_competitions.sql -------------------------------------------
const needCompetitions = (error) => new Error(/admin_competition/.test(error.message) ? 'Run supabase/admin_competitions.sql in Supabase to see this.' : error.message);

// Every league and tournament, newest first: [{ id, name, kind, settings,
// organizer, created, players, rounds: [{ status, date, past }], last_score }].
export async function loadCompetitions() {
  const { data, error } = await supabase.rpc('admin_competitions');
  if (error) throw needCompetitions(error);
  return data ?? [];
}

// One of them: { people: [...], rounds: [...] }.
export async function loadCompetitionDetail(leagueId) {
  const { data, error } = await supabase.rpc('admin_competition_detail', { p_league: leagueId });
  if (error) throw needCompetitions(error);
  return data;
}
