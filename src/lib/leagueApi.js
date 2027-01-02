// League data in Supabase. The only module that reads/writes league tables.
// The last copy of each league is cached on the phone, and scores entered
// with no signal wait in a queue until they can be sent.
import { supabase } from './supabase.js';
import { formatPoints, formatWithPoints } from './league/ryder.js';
import { boughtTier, fieldSizeProblem, plansLive } from './plans.js';
import { isComingUp } from './homeRound.js';
import { clubBrand } from './clubs.js';

const CACHE = 'golf-app:league:';
const QUEUE = 'golf-app:score-queue';

const read = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
};
const write = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage full or blocked
  }
};

const offline = (e) => /fetch|network|Load failed|Failed to fetch/i.test(e?.message ?? String(e));

function friendly(error) {
  const msg = error?.message ?? String(error);
  if (offline(error)) return 'No connection. Try again when you have signal.';
  if (/event_scores/.test(msg) && /row-level security/i.test(msg))
    return "You can only enter scores for your own group. Ask the commissioner if your group is wrong.";
  if (/row-level security|permission/i.test(msg)) return 'Only the commissioner can do that.';
  return msg;
}

async function call(promise) {
  let result;
  try {
    result = await promise;
  } catch (e) {
    const err = new Error(friendly(e));
    err.offline = offline(e);
    throw err;
  }
  if (result.error) {
    const err = new Error(friendly(result.error));
    err.offline = offline(result.error);
    throw err;
  }
  return result.data;
}

// Members without an account are invited (by email) or legacy name-only
// spots; only members with an account can be grouped, matched or scored.
const MEMBER_COLUMNS = 'id, league_id, user_id, name, ghin_number, handicap_index, team, role, created_at';

const toMember = (r) => ({
  id: r.id,
  userId: r.user_id,
  active: !!r.user_id,
  inviteEmail: '',
  // Added by the commissioner and hasn't accepted yet (supabase/invites.sql).
  pending: r.invite_status === 'pending',
  name: r.name,
  index: r.handicap_index == null ? null : Number(r.handicap_index),
  ghinNumber: r.ghin_number ?? '',
  team: r.team ?? '',
  role: r.role, // 'commissioner' | 'member' | 'viewer' (watching only)
  // false = in the league but not playing: an organizer who isn't playing,
  // or a viewer (supabase/watchers.sql).
  plays: r.plays !== false && r.role !== 'viewer',
});

const toEvent = (r) => ({
  id: r.id,
  name: r.name,
  date: r.event_date,
  course: r.course,
  matchups: r.matchups ?? [],
  groups: r.groups ?? [],
  teeSheet: r.tee_sheet ?? null,
  sideGames: r.side_games ?? null,
  // "fourball@2" = 2 points per match (league/ryder.js formatPoints).
  matchFormat: formatPoints(r.match_format).format,
  matchPoints: formatPoints(r.match_format).points,
  status: r.status,
  tier: r.tier ?? 'regular',
  rsvp: r.rsvp ?? {}, // { memberId: true (in) | false (can't make it) }
  seasonId: r.season_id ?? null, // league_seasons.sql
});

// A league season (supabase/league_seasons.sql); endedAt null = current.
const toSeason = (r) => ({
  id: r.id,
  number: r.number,
  name: r.name,
  settings: r.settings ?? null,
  summary: r.summary ?? null,
  startedAt: r.started_at,
  endedAt: r.ended_at ?? null,
});

const toLeague = (r) => ({ id: r.id, name: r.name, code: r.invite_code, settings: r.settings, createdAt: r.created_at, clubId: r.club_id ?? null });

// --- Leagues ---------------------------------------------------------------

export async function listMyLeagues() {
  try {
    const rows = await call(supabase.from('leagues').select('*').order('created_at', { ascending: false }));
    // Which ones I only watch (or run without playing).
    const { data: s } = await supabase.auth.getSession();
    const uid = s?.session?.user?.id;
    const mine = uid
      ? await call(supabase.from('league_members').select('league_id, role, plays').eq('user_id', uid)).catch(() => [])
      : [];
    const roleOf = Object.fromEntries(mine.map((m) => [m.league_id, m.role === 'viewer' ? 'watching' : m.plays === false ? 'organizing' : 'playing']));
    // Each one's rounds (status + day), so Home can move finished ones to
    // Completed (lib/competitions.js). Unknown (null) keeps it current.
    // Each round's name and course too, for the Golf tab's lists (lib/myGolf.js).
    const ids = rows.map((r) => r.id);
    const evQuery = (cols) => call(supabase.from('league_events').select(cols).in('league_id', ids));
    const events = rows.length
      ? await evQuery('id, league_id, name, status, event_date, course_name:course->>name')
          .catch(() => evQuery('league_id, status, event_date'))
          .catch(() => null)
      : [];
    const roundsOf = (id) =>
      events &&
      events.filter((e) => e.league_id === id).map((e) => ({ id: e.id ?? null, name: e.name ?? null, status: e.status, date: e.event_date, course: e.course_name ?? null }));
    // Seasons (league_seasons.sql): the current one's name and finished ones; [] before that SQL.
    const seasons = rows.length
      ? await call(supabase.from('league_seasons').select('id, league_id, name, number, ended_at').in('league_id', ids)).catch(() => [])
      : [];
    const seasonsOf = (id) =>
      seasons
        .filter((x) => x.league_id === id)
        .map((x) => ({ id: x.id, name: x.name, number: x.number, endedAt: x.ended_at }))
        .sort((a, b) => b.number - a.number);
    const leagues = rows.map((r) => ({ ...toLeague(r), myRole: roleOf[r.id] ?? 'playing', rounds: roundsOf(r.id), seasons: seasonsOf(r.id) }));
    write(`${CACHE}list`, leagues);
    return leagues;
  } catch (e) {
    if (e.offline) return read(`${CACHE}list`, []);
    throw e;
  }
}

// playing = false: the organizer runs it without playing (watchers.sql).
// clubId: it belongs to that club, so all its staff run it (clubs.sql).
export async function createLeague({ name, settings, profile, playing = true, clubId = null }) {
  const id = await call(
    supabase.rpc(clubId ? 'create_club_league' : 'create_league', {
      ...(clubId ? { p_club: clubId } : {}),
      p_name: name,
      p_settings: settings,
      p_member_name: profile.name,
      p_index: profile.index,
      p_ghin: profile.ghinNumber || null,
    }),
  );
  if (!playing) {
    const { data: s } = await supabase.auth.getSession();
    const uid = s?.session?.user?.id;
    if (uid) await setPlaying(id, uid, false).catch(() => {});
  }
  return id;
}

// The tournament a setup already made, if its first try got that far.
async function findTournament(setupId) {
  const rows = await call(supabase.from('leagues').select('id').eq('settings->>setupId', setupId));
  return rows[0]?.id ?? null;
}

// A whole new tournament (lib/league/tournamentSetup.js): the tournament,
// then all of its rounds in one request, so it never ends up with some of
// them. Safe to call again after it failed partway (no signal): it picks up
// the tournament already made and updates it, rather than making a second.
// Returns the tournament's id.
export async function createTournament({ name, settings, rounds, profile, playing = true, clubId = null }) {
  const made = await findTournament(settings.setupId);
  const id = made ?? (await createLeague({ name, settings, profile, clubId }));
  if (made) {
    // Anything changed since the first try.
    await updateLeague(id, { name, settings });
    await call(supabase.from('league_events').delete().eq('league_id', id).not('id', 'in', `(${rounds.map((r) => r.id).join(',')})`));
  }
  const { data: s } = await supabase.auth.getSession();
  const uid = s?.session?.user?.id;
  if (uid && (made || !playing)) await setPlaying(id, uid, playing);
  // Rounds on the same day keep this order by when they were created.
  const now = Date.now();
  await call(
    supabase.from('league_events').upsert(
      rounds.map((r, i) => ({
        id: r.id,
        league_id: id,
        name: r.name,
        event_date: r.date || null,
        course: r.course,
        created_at: new Date(now + i).toISOString(),
        ...('matchFormat' in r ? { match_format: formatWithPoints(r.matchFormat, r.matchPoints) } : {}),
      })),
    ),
  );
  return id;
}

// Leaving a setup that only got partway: remove what it made, if anything.
export async function discardTournament(setupId) {
  const id = await findTournament(setupId);
  if (id) await deleteLeague(id);
}

// An organizer in or out of the field (my own spot; commissioners only).
export function setPlaying(leagueId, userId, plays) {
  return call(supabase.from('league_members').update({ plays }).eq('league_id', leagueId).eq('user_id', userId)).catch((e) => {
    if (/plays/.test(e.message)) throw new Error('Run supabase/watchers.sql in Supabase first.');
    throw e;
  });
}

// Commissioner: move a spectator into the field as a player.
export async function addToField(memberId, leagueId = null) {
  if (leagueId) await checkField(leagueId, 1);
  return call(supabase.from('league_members').update({ role: 'member', plays: true }).eq('id', memberId));
}

// "This is…": move a name-only spot (e.g. a past season's player) onto
// someone with an account, then remove it (supabase/merge_members.sql).
export function mergeMember(fromId, intoId) {
  return call(supabase.rpc('merge_league_member', { p_from: fromId, p_into: intoId }));
}

// The commissioner links a name-only spot to someone's Scribble account
// (golfer: { id: userId }). Their scores and history stay on the spot; they
// get Accept / Decline on Home like anyone added (supabase/invites.sql).
// Already in the league under another spot: that spot takes this one's
// history instead ("This is…").
export async function linkAccount(spot, golfer, people) {
  const already = people.find((p) => p.userId === golfer.id);
  if (already) return mergeMember(spot.id, already.id);
  return call(supabase.from('league_members').update({ user_id: golfer.id }).eq('id', spot.id).is('user_id', null));
}

// The organizer accepts waiting spots for players (supabase/invites.sql).
export function acceptInvitesFor(memberIds) {
  return call(supabase.rpc('accept_invites_for', { p_members: memberIds }));
}

export function stopWatching(leagueId) {
  return call(supabase.rpc('stop_watching', { p_league: leagueId }));
}

export async function joinLeague(code, profile) {
  try {
    return await call(
      supabase.rpc('join_league', {
        p_code: code,
        p_member_name: profile.name,
        p_index: profile.index,
        p_ghin: profile.ghinNumber || null,
      }),
    );
  } catch (e) {
    if (/No league/i.test(e.message)) throw new Error('No league with that code. Check it with your commissioner.');
    throw e;
  }
}

// Online sign-up (supabase/signup.sql). What the sign-up link shows: null =
// no league with that code.
export async function signupInfo(code) {
  try {
    return await call(supabase.rpc('signup_info', { p_code: code }));
  } catch (e) {
    if (/signup_info/.test(e.message)) throw new Error('Online sign-up isn’t set up yet. Ask the organizer to add you.');
    throw e;
  }
}

// signupInfo plus the format, payouts and each round's course and tee
// times, for the Details sheet on a club chat's tournament card
// (supabase/event_details.sql). Before that SQL is run: signupInfo.
export async function eventInfo(code) {
  try {
    return await call(supabase.rpc('event_details', { p_code: code }));
  } catch (e) {
    if (/event_details/.test(e.message)) return signupInfo(code);
    throw e;
  }
}

// Take a spot in the field. Returns the league id.
export function signUp(code, profile) {
  return call(
    supabase.rpc('sign_up', { p_code: code, p_member_name: profile.name, p_index: profile.index, p_ghin: profile.ghinNumber || null }),
  );
}

// Team formats: sign up with my teammates (their account ids) and, when the
// organizer lets teams name themselves, our team name. Returns the league id.
export async function signUpTeam(code, profile, partnerIds, teamName) {
  try {
    return await call(
      supabase.rpc('sign_up_team', {
        p_code: code,
        p_member_name: profile.name,
        p_index: profile.index,
        p_ghin: profile.ghinNumber || null,
        p_partners: partnerIds,
        p_team: teamName?.trim() || null,
      }),
    );
  } catch (e) {
    if (/sign_up_team/.test(e.message)) throw new Error('Team sign-up isn’t set up yet. Ask the organizer to add your team.');
    throw e;
  }
}

// Rename my team (when teams name themselves). Returns the saved name.
export async function renameMyTeam(leagueId, name) {
  try {
    return await call(supabase.rpc('rename_my_team', { p_league: leagueId, p_name: name }));
  } catch (e) {
    if (/rename_my_team/.test(e.message)) throw new Error('Renaming teams isn’t set up yet. Ask the organizer.');
    throw e;
  }
}

// Give the spot back (before you have scores).
export function withdrawSignup(leagueId) {
  return call(supabase.rpc('withdraw_signup', { p_league: leagueId }));
}

// Everything for one league: { league, members, events, scores: {eventId: {memberId: gross}} }
export async function loadLeague(id) {
  await flushScores().catch(() => {});
  try {
    const [league, members, events, scores] = await Promise.all([
      call(supabase.from('leagues').select('*').eq('id', id).single()),
      // Newest columns first; older databases fall back (watchers.sql, invites.sql).
      call(supabase.from('league_members').select(`${MEMBER_COLUMNS}, invite_status, plays`).eq('league_id', id).order('created_at'))
        .catch(() => call(supabase.from('league_members').select(`${MEMBER_COLUMNS}, invite_status`).eq('league_id', id).order('created_at')))
        .catch(() => call(supabase.from('league_members').select(MEMBER_COLUMNS).eq('league_id', id).order('created_at'))),
      call(supabase.from('league_events').select('*').eq('league_id', id).order('event_date').order('created_at')),
      call(supabase.from('event_scores').select('event_id, member_id, gross').eq('league_id', id)),
    ]);
    // Each scorekeeper's own cards (to spot disagreements); missing table is fine.
    const entryRows = await call(
      supabase.from('score_entries').select('event_id, member_id, scorer_id, gross').eq('league_id', id),
    ).catch(() => []);
    const everyone = members.map(toMember);
    // Anyone already in a match or with a score card is playing, whatever
    // their switch says (so the scoring never loses a player).
    // Only this season's rounds count (the scores include finished seasons').
    const current = new Set(events.map((e) => e.id));
    const inPlay = new Set([
      ...events.flatMap((e) => (e.matchups ?? []).flatMap((mu) => (mu.sides ?? []).flat())),
      ...scores.filter((s) => current.has(s.event_id) && (s.gross ?? []).some((g) => g != null)).map((s) => s.member_id),
    ]);
    const data = {
      league: toLeague(league),
      // members = players only (standings, groups, matches, cards); people =
      // everyone in it, including organizers not playing and viewers.
      members: everyone.filter((m) => m.plays || inPlay.has(m.id)),
      people: everyone,
      events: events.map(toEvent),
      scores: {},
      entries: {},
    };
    for (const e of entryRows) {
      (data.entries[e.event_id] ??= []).push({ memberId: e.member_id, scorerId: e.scorer_id, gross: e.gross });
    }
    for (const s of scores) {
      data.scores[s.event_id] = data.scores[s.event_id] ?? {};
      data.scores[s.event_id][s.member_id] = s.gross;
    }
    // Seasons (league_seasons.sql; none before it's run, and none for tournaments).
    const seasons = await call(supabase.from('league_seasons').select('*').eq('league_id', id).order('number')).catch(() => []);
    data.seasons = seasons.map(toSeason);
    data.season = data.seasons.find((x) => !x.endedAt) ?? null;
    data.club = await clubBrand(data.league.clubId).catch(() => null);
    // What it has paid for (supabase/billing.sql); null before that's run.
    const plan = await supabase.rpc('league_plan', { p_league: id });
    data.plan = plan.error ? null : plan.data;
    // Commissioners also see who's been invited by email (others can't).
    const invites = await supabase.rpc('league_invites', { p_league: id });
    if (!invites.error) {
      const byId = Object.fromEntries((invites.data ?? []).map((r) => [r.member_id, r.email]));
      data.members = data.members.map((m) => (byId[m.id] ? { ...m, inviteEmail: byId[m.id] } : m));
      data.people = data.people.map((m) => (byId[m.id] ? { ...m, inviteEmail: byId[m.id] } : m));
    }
    write(`${CACHE}${id}`, data);
    return withQueued(data);
  } catch (e) {
    const cached = read(`${CACHE}${id}`, null);
    if (e.offline && cached) return { ...withQueued(cached), offline: true };
    throw e;
  }
}

export function updateLeague(id, patch) {
  return call(supabase.from('leagues').update(patch).eq('id', id));
}

// Deletes the league and (by cascade) its members, rounds and scores.
// Row level security lets only a commissioner do it; anyone else deletes 0 rows.
export async function deleteLeague(id) {
  const rows = await call(supabase.from('leagues').delete().eq('id', id).select('id'));
  if (!rows?.length) throw new Error('Only the commissioner can delete this league.');
  try {
    localStorage.removeItem(`${CACHE}${id}`);
  } catch {
    // nothing cached
  }
}

// --- Members ---------------------------------------------------------------

// Plan limits on field size (docs/pricing.md): only while plans are live
// (or billing test mode on this phone). The database checks too once plans
// are on; this gives the message before anything is sent.
async function checkField(leagueId, adding) {
  if (!plansLive() || adding <= 0) return;
  const { data: plan, error } = await supabase.rpc('league_plan', { p_league: leagueId });
  if (error || !plan) return;
  const msg = fieldSizeProblem({ kind: plan.kind, players: plan.players + adding, paidTier: boughtTier(plan), firstFree: plan.firstFree, club: plan.club, trial: plan.trial });
  if (msg) throw new Error(msg);
}

const memberRow = (m) => ({
  name: m.name.trim(),
  handicap_index: m.index,
  ghin_number: m.ghinNumber?.trim() || null,
  team: m.team?.trim() || null,
});

// Invite a player by email. They join the spot when they sign in with it.
export async function addMember(leagueId, m) {
  await checkField(leagueId, 1);
  return call(
    supabase.from('league_members').insert({ league_id: leagueId, ...memberRow(m), invite_email: m.email?.trim().toLowerCase() || null }),
  );
}

// Put players on a team / Ryder Cup side ('' takes them off).
export function setTeam(memberIds, team) {
  return call(supabase.from('league_members').update({ team: team?.trim() || null }).in('id', memberIds));
}

// Add Scribble members straight to the league, linked to their accounts
// (golfers: [{ id: userId, name, index }]). People already in are skipped.
// Returns how many were added.
export async function addAccounts(leagueId, golfers, members, team = null) {
  const have = new Set(members.map((m) => m.userId).filter(Boolean));
  const rows = golfers
    .filter((g) => !have.has(g.id))
    .map((g) => ({
      league_id: leagueId,
      user_id: g.id,
      name: g.name.trim().slice(0, 60),
      handicap_index: g.index ?? null,
      role: 'member',
      ...(team ? { team } : {}),
    }));
  await checkField(leagueId, rows.length);
  if (rows.length) await call(supabase.from('league_members').insert(rows));
  return rows.length;
}

// Invite many at once (roster import).
export async function addMembers(leagueId, list) {
  await checkField(leagueId, list.length);
  return call(
    supabase.from('league_members').insert(
      list.map((m) => ({ league_id: leagueId, ...memberRow(m), invite_email: m.email?.trim().toLowerCase() || null })),
    ),
  );
}

export function updateMember(id, m) {
  const row = memberRow(m);
  if ('email' in m) row.invite_email = m.email?.trim().toLowerCase() || null;
  return call(supabase.from('league_members').update(row).eq('id', id));
}

// Link spots I've been invited to by email (after sign-in). Quietly 0 if
// the invite system isn't set up yet.
export async function claimMyInvites() {
  const { data, error } = await supabase.rpc('claim_my_invites');
  return error ? 0 : data ?? 0;
}

export const inviteLink = (code) => `https://scribblegolfclub.com/app/?join=${code}`;

export function setMemberRole(id, role) {
  return call(supabase.from('league_members').update({ role }).eq('id', id));
}

export function removeMember(id) {
  return call(supabase.from('league_members').delete().eq('id', id));
}

// --- Events ----------------------------------------------------------------

export async function createEvent(leagueId, { name, date, course, tier = 'regular', matchFormat = null, matchPoints = 1, matchups = null, groups = null }) {
  const row = await call(
    supabase
      .from('league_events')
      .insert({
        league_id: leagueId,
        name,
        event_date: date || null,
        course,
        ...(tier !== 'regular' ? { tier } : {}),
        ...(matchFormat ? { match_format: formatWithPoints(matchFormat, matchPoints) } : {}),
        ...(matchups ? { matchups } : {}),
        ...(groups ? { groups } : {}),
      })
      .select()
      .single(),
  );
  return toEvent(row);
}

export function updateEvent(id, patch) {
  const row = {};
  if ('name' in patch) row.name = patch.name;
  if ('date' in patch) row.event_date = patch.date || null;
  if ('matchups' in patch) row.matchups = patch.matchups;
  if ('status' in patch) row.status = patch.status;
  if ('course' in patch) row.course = patch.course;
  if ('tier' in patch) row.tier = patch.tier;
  if ('groups' in patch) row.groups = patch.groups;
  if ('teeSheet' in patch) row.tee_sheet = patch.teeSheet;
  if ('sideGames' in patch) row.side_games = patch.sideGames;
  if ('matchFormat' in patch) row.match_format = formatWithPoints(patch.matchFormat, patch.matchPoints);
  return call(supabase.from('league_events').update(row).eq('id', id));
}

export function deleteEvent(id) {
  return call(supabase.from('league_events').delete().eq('id', id));
}

// --- Seasons (supabase/league_seasons.sql) ----------------------------------

// Every round of the league's finished seasons (each with its seasonId).
export async function loadPastEvents(leagueId) {
  try {
    const rows = await call(supabase.rpc('past_season_events', { p_league: leagueId }));
    const events = (rows ?? []).map(toEvent);
    write(`${CACHE}past:${leagueId}`, events);
    return events;
  } catch (e) {
    if (e.offline) return read(`${CACHE}past:${leagueId}`, []);
    throw e;
  }
}

// Ends the current season and starts the next (commissioners). players:
// member ids in the new season's field; summary from seasonSummary().
export function startSeason(leagueId, { name, settings, players, summary }) {
  return call(
    supabase.rpc('start_league_season', { p_league: leagueId, p_name: name, p_settings: settings, p_players: players, p_summary: summary }),
  );
}

export function renameSeason(seasonId, name) {
  return call(supabase.rpc('rename_league_season', { p_season: seasonId, p_name: name }));
}

// Finished seasons' fee trackers (commissioners): { seasonId: { memberId: entry } }.
export async function loadPastFees(leagueId) {
  const rows = await call(
    supabase.from('league_season_fees').select('season_id, member_id, fee_cents, paid_cents, paid_on, note').eq('league_id', leagueId),
  ).catch(() => []);
  const out = {};
  for (const r of rows) {
    (out[r.season_id] ??= {})[r.member_id] = { feeCents: r.fee_cents, paidCents: r.paid_cents ?? 0, paidOn: r.paid_on, note: r.note ?? '' };
  }
  return out;
}

// --- League fees (supabase/league_fees.sql; commissioners only) -------------

// { entries: { memberId: { feeCents, paidCents, paidOn, note } }, ready }.
// ready = false until league_fees.sql has been run.
export async function loadFees(leagueId) {
  const { data, error } = await supabase.from('league_fees').select('member_id, fee_cents, paid_cents, paid_on, note').eq('league_id', leagueId);
  if (error) {
    if (/league_fees/.test(error.message) && /exist|schema cache/i.test(error.message)) return { entries: {}, ready: false };
    throw new Error(friendly(error));
  }
  const entries = {};
  for (const r of data ?? []) entries[r.member_id] = { feeCents: r.fee_cents, paidCents: r.paid_cents ?? 0, paidOn: r.paid_on, note: r.note ?? '' };
  return { entries, ready: true };
}

// entry from feeEntry() (league/fees.js); null clears the player's row.
export function saveFee(leagueId, memberId, entry) {
  if (!entry) return call(supabase.from('league_fees').delete().eq('member_id', memberId));
  return call(
    supabase.from('league_fees').upsert(
      { member_id: memberId, league_id: leagueId, fee_cents: entry.feeCents, paid_cents: entry.paidCents, paid_on: entry.paidOn, note: entry.note || null },
      { onConflict: 'member_id' },
    ),
  );
}

// --- Scores (offline-safe) ---------------------------------------------------

function queue() {
  return read(QUEUE, {});
}

// Overlay scores still waiting to be sent, so the phone shows what was entered.
function withQueued(data) {
  const q = queue();
  const scores = structuredClone(data.scores);
  for (const row of Object.values(q)) {
    if (row.league_id !== data.league.id) continue;
    scores[row.event_id] = scores[row.event_id] ?? {};
    scores[row.event_id][row.member_id] = row.gross;
  }
  return { ...data, scores, pending: Object.values(q).filter((r) => r.league_id === data.league.id).length };
}

// Save one member's card. Always lands in the queue first, then sends.
// gross: the official card; mine (optional): this scorekeeper's own numbers,
// kept separately so two scorekeepers can be compared.
// Returns { sent: boolean, refused?: message }: refused when the server said
// no (round marked final, not your group), so the score is not saved.
const refused = new Map(); // "event:member" -> why its last card was refused
export async function saveScore(leagueId, eventId, memberId, gross, mine = null) {
  const q = queue();
  const key = `${eventId}:${memberId}`;
  refused.delete(key);
  q[key] = {
    league_id: leagueId,
    event_id: eventId,
    member_id: memberId,
    gross,
    ...(mine ? { mine } : {}),
    updated_at: new Date().toISOString(),
  };
  write(QUEUE, q);
  try {
    await flushScores();
    return refused.has(key) ? { sent: false, refused: refused.get(key) } : { sent: true };
  } catch {
    return { sent: false };
  }
}

// Clear one hole (1-based) for some players: the official card and every
// scorekeeper's own card (supabase/clear_hole.sql). Cards still waiting in
// this phone's queue lose that hole too, so they can't bring it back.
export async function clearHole(eventId, memberIds, hole) {
  const q = queue();
  for (const id of memberIds) {
    const r = q[`${eventId}:${id}`];
    if (!r) continue;
    r.gross = r.gross.map((g, i) => (i === hole - 1 ? null : g));
    if (r.mine) r.mine = r.mine.map((g, i) => (i === hole - 1 ? null : g));
  }
  write(QUEUE, q);
  await call(supabase.rpc('clear_hole', { p_event: eventId, p_members: memberIds, p_hole: hole }));
}

// Send queued cards one by one. No signal: stop and keep them. Refused by the
// server (e.g. the round was marked final): drop that card so it can't block
// the rest. Throws only when offline.
export async function flushScores() {
  const rows = Object.values(queue());
  let sent = 0;
  for (const r of rows) {
    try {
      const { mine, ...official } = r;
      await call(supabase.from('event_scores').upsert(official, { onConflict: 'event_id,member_id' }));
      if (mine) {
        // My own copy; quietly skipped if the table isn't set up yet.
        await call(
          supabase
            .from('score_entries')
            .upsert(
              { event_id: r.event_id, member_id: r.member_id, league_id: r.league_id, gross: mine, updated_at: r.updated_at },
              { onConflict: 'event_id,member_id,scorer_id' },
            ),
        ).catch((e) => {
          if (e.offline) throw e;
        });
      }
      sent++;
    } catch (e) {
      if (e.offline) throw e;
      console.warn('Score refused', e.message);
      refused.set(`${r.event_id}:${r.member_id}`, e.message);
    }
    // Drop only this version; a newer edit made meanwhile stays queued.
    const now = queue();
    const key = `${r.event_id}:${r.member_id}`;
    if (now[key]?.updated_at === r.updated_at) {
      delete now[key];
      write(QUEUE, now);
    }
  }
  return sent;
}

export function pendingScoreCount() {
  return Object.keys(queue()).length;
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => flushScores().catch(() => {}));
}

// --- Invites, round answers and today's round (home screen) -----------------

// What to show at the top of the home screen for this player:
//   invites: leagues/tournaments that added them and wait for Accept/Decline
//   rounds:  upcoming rounds they're grouped in and haven't answered
//   today:   rounds today they're in (Tee off)
// Fails soft to nothing (offline, or supabase/invites.sql not run yet).
export async function homeLeagueStatus(userId, today) {
  const empty = { invites: [], rounds: [], today: [], upcoming: [] };
  if (!userId) return empty;
  try {
    let mine = await call(supabase.from('league_members').select('id, league_id, invite_status, role, plays').eq('user_id', userId))
      .catch(() => call(supabase.from('league_members').select('id, league_id, invite_status').eq('user_id', userId)))
      .catch(() => call(supabase.from('league_members').select('id, league_id').eq('user_id', userId)));
    // Rounds and Tee off only where I play (not watching or organizing).
    mine = mine.filter((m) => m.role !== 'viewer' && m.plays !== false);
    if (!mine.length) return empty;
    const leagueIds = [...new Set(mine.map((m) => m.league_id))];
    const leagues = await call(supabase.from('leagues').select('id, name, settings').in('id', leagueIds));
    const cols = 'id, league_id, name, event_date, status, groups, matchups, tee_sheet, course';
    const evQuery = (c) =>
      supabase.from('league_events').select(c).in('league_id', leagueIds).neq('status', 'final').gte('event_date', today).order('event_date').limit(60);
    const events = await call(evQuery(`${cols}, rsvp`)).catch(() => call(evQuery(cols)));
    const leagueOf = (id) => leagues.find((l) => l.id === id);
    const memberIn = (leagueId) => mine.find((m) => m.league_id === leagueId);
    const invites = mine
      .filter((m) => m.invite_status === 'pending' && leagueOf(m.league_id))
      .map((m) => ({ leagueId: m.league_id, name: leagueOf(m.league_id).name, kind: leagueOf(m.league_id).settings?.kind ?? 'league' }));
    const pendingLeagues = new Set(invites.map((i) => i.leagueId));
    const rows = events.map(toEvent).map((e, i) => ({ ...e, leagueId: events[i].league_id }));
    const inGroup = (e, memberId) => (e.groups ?? []).some((g) => g.includes(memberId)) || (e.matchups ?? []).some((mu) => mu.sides.flat().includes(memberId));
    const todayRounds = [];
    const rounds = [];
    const upcoming = [];
    for (const e of rows) {
      const m = memberIn(e.leagueId);
      if (!m || pendingLeagues.has(e.leagueId)) continue;
      const league = leagueOf(e.leagueId);
      const grouped = (e.groups ?? []).length || (e.matchups ?? []).length;
      if (e.date === today && (!grouped || inGroup(e, m.id))) {
        if (!todayRounds.some((t) => t.leagueId === e.leagueId)) todayRounds.push({ leagueId: e.leagueId, leagueName: league.name, event: e, memberId: m.id });
      } else if (isComingUp(e.date, today) && inGroup(e, m.id) && e.rsvp?.[m.id] === undefined) {
        rounds.push({ leagueId: e.leagueId, leagueName: league.name, event: e, memberId: m.id });
      }
      // Every round I'm in over the next 7 days (a round nobody's grouped in yet is everyone's).
      if (isComingUp(e.date, today) && (!grouped || inGroup(e, m.id))) upcoming.push({ leagueId: e.leagueId, leagueName: league.name, event: e, memberId: m.id });
    }
    return { invites, rounds: rounds.slice(0, 3), today: todayRounds, upcoming };
  } catch {
    return empty;
  }
}

// Accept or decline a league/tournament spot (declining gives it up).
export function respondLeagueInvite(leagueId, accept) {
  return call(supabase.rpc('respond_league_invite', { p_league: leagueId, p_accept: accept }));
}

// I'm in / can't make it for a round.
export function respondRound(eventId, playing) {
  return call(supabase.rpc('respond_round', { p_event: eventId, p_in: playing }));
}

// --- Foursome side games (supabase/foursome_games.sql) -------------------------

// { sets } for one group in a round, or [] when none / not set up yet.
export async function loadGroupGames(eventId, groupKey) {
  const { data, error } = await supabase.from('group_side_games').select('sets, updated_at').eq('event_id', eventId).eq('group_key', groupKey).maybeSingle();
  if (error) {
    if (/group_side_games/.test(error.message)) throw new Error('Side games aren’t set up yet (run supabase/foursome_games.sql).');
    throw new Error(error.message);
  }
  return data?.sets ?? [];
}

// Every group's side games in a round: [{ group_key, sets }] (a set can
// include players from other foursomes, so each group reads them all).
export async function loadEventGames(eventId) {
  const { data, error } = await supabase.from('group_side_games').select('group_key, sets').eq('event_id', eventId);
  if (error) {
    if (/group_side_games/.test(error.message)) throw new Error('Side games aren’t set up yet (run supabase/foursome_games.sql).');
    throw new Error(error.message);
  }
  return data ?? [];
}

export function saveGroupGames(eventId, groupKey, sets) {
  return call(supabase.from('group_side_games').upsert({ event_id: eventId, group_key: groupKey, sets }, { onConflict: 'event_id,group_key' }));
}
