// Club accounts (supabase/clubs.sql): a club's name and logo, its staff, and
// the leagues and tournaments they run together. The only module that
// touches the club tables and their functions.
import { supabase } from './supabase.js';
import { call, mediaUrl } from './social.js';
import { prepareLogo } from './media.js';
import { leagueSettings } from './league/format.js';

const toClub = (r) => ({ id: r.id, name: r.name, city: r.city ?? '', logoPath: r.logo_path ?? null, logoUrl: mediaUrl(r.logo_path) });

// { clubs: [{...club, role}], invites: [{...club}] }: where I'm on the staff,
// and clubs asking me to join it. Empty with no signal or before clubs.sql.
export async function myClubs(userId) {
  const none = { clubs: [], invites: [] };
  if (!userId) return none;
  const { data, error } = await supabase.from('club_staff').select('role, status, clubs (id, name, city, logo_path)').eq('user_id', userId).order('created_at');
  if (error) return none;
  const rows = data.filter((r) => r.clubs);
  return {
    clubs: rows.filter((r) => r.status === 'accepted').map((r) => ({ ...toClub(r.clubs), role: r.role })),
    invites: rows.filter((r) => r.status === 'pending').map((r) => toClub(r.clubs)),
  };
}

// The club a league or tournament belongs to, for its name and logo; null if
// it has none or it can't be read.
export async function clubBrand(clubId) {
  if (!clubId) return null;
  const { data } = await supabase.from('clubs').select('id, name, city, logo_path').eq('id', clubId).maybeSingle();
  return data ? toClub(data) : null;
}

// Everything on the club page: { club, staff, events, mine } (mine = leagues
// I organize that belong to no club, so they can be moved in).
export async function loadClub(clubId, userId) {
  const [row, staffRows, leagues, organizing] = await Promise.all([
    call(supabase.from('clubs').select('id, name, city, logo_path').eq('id', clubId).maybeSingle()),
    call(supabase.from('club_staff').select('user_id, role, status, created_at').eq('club_id', clubId).order('created_at')),
    call(supabase.from('leagues').select('id, name, settings, club_id, created_at').order('created_at', { ascending: false })),
    call(supabase.from('league_members').select('league_id').eq('user_id', userId).eq('role', 'commissioner')),
  ]);
  if (!row) throw new Error('This club isn’t here any more, or you’re no longer on its staff.');
  const ids = leagues.filter((l) => l.club_id === clubId).map((l) => l.id);
  const [people, rounds] = await Promise.all([
    call(supabase.from('public_profiles').select('id, username, display_name, avatar_path').in('id', staffRows.map((s) => s.user_id))),
    ids.length ? call(supabase.from('league_events').select('league_id, name, event_date, status').in('league_id', ids)) : [],
  ]);
  const who = Object.fromEntries(people.map((p) => [p.id, p]));
  const run = new Set(organizing.map((m) => m.league_id));
  return {
    club: toClub(row),
    staff: staffRows.map((s) => ({
      userId: s.user_id,
      role: s.role,
      pending: s.status === 'pending',
      displayName: who[s.user_id]?.display_name || who[s.user_id]?.username || 'Golfer',
      username: who[s.user_id]?.username ?? '',
      avatarUrl: mediaUrl(who[s.user_id]?.avatar_path),
    })),
    events: clubEvents(leagues.filter((l) => l.club_id === clubId), rounds),
    mine: leagues.filter((l) => !l.club_id && run.has(l.id)).map((l) => ({ id: l.id, name: l.name })),
  };
}

// Pure: a club's leagues and tournaments with the next round of each, the
// soonest first, then ones with nothing scheduled, then finished ones.
// today: 'YYYY-MM-DD'.
export function clubEvents(leagues, rounds, today = new Date().toLocaleDateString('en-CA')) {
  const rank = { next: 0, open: 1, done: 2 };
  return leagues
    .map((l) => {
      const settings = leagueSettings(l.settings);
      const mine = rounds.filter((r) => r.league_id === l.id);
      const open = mine.filter((r) => r.status !== 'final');
      const next = open.filter((r) => r.event_date && r.event_date >= today).sort((a, b) => a.event_date.localeCompare(b.event_date))[0] ?? null;
      const finals = mine.length - open.length;
      // A tournament is over once its planned rounds are final; a league
      // can always get another week, so it's just waiting for one.
      const done = settings.kind === 'tournament' && mine.length > 0 && !open.length && finals >= (settings.rounds ?? 1);
      return {
        id: l.id,
        name: l.name,
        kind: settings.kind === 'tournament' ? 'tournament' : 'league',
        settings,
        rounds: mine.length,
        finals,
        next: next && { name: next.name, date: next.event_date },
        state: next ? 'next' : done ? 'done' : 'open',
      };
    })
    .sort((a, b) => rank[a.state] - rank[b.state] || (a.next?.date ?? '').localeCompare(b.next?.date ?? '') || a.name.localeCompare(b.name));
}

// True once supabase/clubs.sql is in the database (so the app can offer it).
export async function clubsReady() {
  const { error } = await supabase.from('clubs').select('id').limit(0);
  return !error;
}

export const createClub = ({ name, city }) => call(supabase.rpc('create_club', { p_name: name, p_city: city ?? '' }));
export const deleteClub = (clubId) => call(supabase.rpc('delete_club', { p_club: clubId }));
export const inviteStaff = (clubId, userId) => call(supabase.rpc('invite_club_staff', { p_club: clubId, p_user: userId }));
export const removeStaff = (clubId, userId) => call(supabase.rpc('remove_club_staff', { p_club: clubId, p_user: userId }));
export const respondClubInvite = (clubId, accept) => call(supabase.rpc('respond_club_invite', { p_club: clubId, p_accept: accept }));
// clubId null = take it off its club.
export const setLeagueClub = (leagueId, clubId) => call(supabase.rpc('set_league_club', { p_league: leagueId, p_club: clubId }));
// Makes sure I'm an organizer of a club league before it opens.
export const openClubLeague = (leagueId) => call(supabase.rpc('open_club_league', { p_league: leagueId }));

export function saveClub(clubId, { name, city }) {
  return call(supabase.from('clubs').update({ name: name.trim(), city: city.trim() }).eq('id', clubId));
}

// Upload a new logo (file) or take it off (null). The old one is deleted.
export async function setClubLogo(club, file) {
  const bucket = supabase.storage.from('media');
  let path = null;
  if (file) {
    path = `clubs/${club.id}/logo-${Date.now()}.png`;
    await call(bucket.upload(path, await prepareLogo(file), { contentType: 'image/png', cacheControl: '31536000' }));
  }
  await call(supabase.from('clubs').update({ logo_path: path }).eq('id', club.id));
  if (club.logoPath) bucket.remove([club.logoPath]).catch(() => {});
  return { logoPath: path, logoUrl: mediaUrl(path) };
}
