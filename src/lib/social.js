// Social feed data in Supabase: public profiles, posts, media, likes,
// comments, follows, reports, saved posts and save folders. The only module
// that touches those tables and the "media" storage bucket (direct messages
// live in messages.js).
import { notifyChoices } from './notifySettings.js';
import { supabase } from './supabase.js';
import { prepareImage, prepareVideo, extFor, canShrinkVideo } from './media.js';
import { uploadFile } from './storageUpload.js';
import { fileFraction, overallProgress, progressWeight, runLimited, MAX_VIDEO_PICK_BYTES } from './upload.js';
import { mediaPath, MAX_VIDEO_BYTES } from './socialFormat.js';
import { rankPosts } from './searchHistory.js';

const BUCKET = 'media';
export const PREMIUM = 'premium'; // private bucket: subscriber-only media and swing reviews

function friendly(error) {
  const msg = error?.message ?? String(error);
  if (/fetch|network|Load failed/i.test(msg)) return 'No connection. Try again when you have signal.';
  if (/public_profiles_username_key|duplicate key.*username/i.test(msg)) return 'That username is taken. Try another.';
  if (/exceeded the maximum allowed size|Payload too large/i.test(msg)) return 'That file is too big (50 MB max).';
  if (/row-level security.*post_comments/i.test(msg)) return 'Comments on this post are limited.';
  if (/row-level security.*messages/i.test(msg)) return 'This golfer isn’t taking messages from you.';
  if (/mime type|invalid_mime/i.test(msg)) return 'That file type isn’t supported. Use a photo or an MP4/MOV video.';
  return msg;
}

export async function call(promise) {
  let result;
  try {
    result = await promise;
  } catch (e) {
    throw new Error(friendly(e));
  }
  if (result.error) throw new Error(friendly(result.error));
  return result.data;
}

export function mediaUrl(path) {
  if (!path) return null;
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

// --- Public profiles ---------------------------------------------------------

const toProfile = (r) =>
  r && {
    id: r.id,
    username: r.username ?? '',
    displayName: r.display_name ?? '',
    bio: r.bio ?? '',
    avatarUrl: mediaUrl(r.avatar_path),
    avatarPath: r.avatar_path ?? null,
    homeCourse: r.home_course ?? '',
    homeCourseKey: r.home_course_key ?? null,
    homeCoursePlace: r.home_course_place ?? '',
    isPrivate: !!r.is_private,
    hideLikeCounts: !!r.hide_like_counts,
    // Cover + location (supabase/profile_cover.sql; absent before it's run).
    location: r.location ?? '',
    coverPath: r.cover_path ?? null,
    coverUrl: mediaUrl(r.cover_path),
    coverStyle: r.cover_style ?? null,
    coverCrop: r.cover_crop ?? null,
  };

export async function getPublicProfile(id) {
  return toProfile(await call(supabase.from('public_profiles').select('*').eq('id', id).maybeSingle()));
}

export async function findProfileByUsername(username) {
  return toProfile(await call(supabase.from('public_profiles').select('*').eq('username', username).maybeSingle()));
}

// Which of these usernames someone else already has.
export async function takenUsernames(names, meId) {
  const rows = await call(supabase.from('public_profiles').select('id, username').in('username', names));
  return new Set(rows.filter((r) => r.id !== meId).map((r) => r.username));
}

// A search term safe inside a PostgREST or=() filter (quoted, so spaces,
// commas and dots are fine; wildcards and quotes removed).
const searchTerm = (q) => q.trim().replace(/[%_"\\*()]/g, '').replace(/\s+/g, ' ');
const like = (col, term) => `${col}.ilike."%${term}%"`;

// People search: username or name contains q. withHomeCourse also finds
// golfers whose home course matches (listed after name matches).
export async function searchProfiles(q, meId, { withHomeCourse = false, limit = 20 } = {}) {
  const term = searchTerm(q);
  if (term.length < 2) return [];
  const cols = ['username', 'display_name', ...(withHomeCourse ? ['home_course'] : [])];
  const rows = await call(
    supabase
      .from('public_profiles')
      .select('*')
      // Everyone with a name is findable, username or not (supabase/profile_search.sql).
      .or(cols.map((c) => like(c, term)).join(','))
      .limit(limit),
  );
  const hidden = meId ? await hiddenUserIds(meId).catch(() => new Set()) : new Set();
  const t = term.toLowerCase();
  const byName = (r) => `${r.username ?? ''} ${r.display_name ?? ''}`.toLowerCase().includes(t);
  return rows
    .filter((r) => r.id !== meId && !hidden.has(r.id) && (r.username || r.display_name))
    .sort((a, b) => Number(byName(b)) - Number(byName(a)))
    .map((r) => ({ ...toProfile(r), matchedBy: byName(r) ? 'name' : 'home course' }));
}

// Posts for a search: tagged at a matching course, a caption that mentions
// it, or by a golfer whose name matches. Ranked by rankPosts.
export async function searchPosts(q, meId) {
  const term = searchTerm(q);
  if (term.length < 2) return [];
  const people = await call(
    supabase.from('public_profiles').select('id').or([like('username', term), like('display_name', term)].join(',')).limit(30),
  );
  const ors = [like('course_name', term), like('course_place', term), like('caption', term)];
  if (people.length) ors.push(`user_id.in.(${people.map((p) => p.id).join(',')})`);
  const rows = await call(
    supabase.from('posts').select(POST_SELECT).or(ors.join(',')).order('created_at', { ascending: false }).limit(90),
  );
  const posts = await withMyLikes(await visible(rows.map(toPost), meId), meId);
  return rankPosts(posts, term, new Set(people.map((p) => p.id)));
}

export async function savePublicProfile(id, p) {
  const row = {
    id,
    username: p.username,
    display_name: p.displayName?.trim() ?? '',
    bio: p.bio?.trim() ?? '',
    avatar_path: p.avatarPath ?? null,
    home_course: p.homeCourse?.trim() || null,
    home_course_key: p.homeCourse?.trim() ? p.homeCourseKey ?? null : null,
    home_course_place: p.homeCourse?.trim() ? p.homeCoursePlace || null : null,
    updated_at: new Date().toISOString(),
  };
  if (p.location !== undefined) row.location = p.location.trim().slice(0, 40) || null;
  const save = (r) => call(supabase.from('public_profiles').upsert(r).select().single());
  try {
    return toProfile(await save(row));
  } catch (e) {
    // profile_cover.sql not run yet: save everything else.
    if (!('location' in row) || !/location/i.test(e.message)) throw e;
    const { location: _skip, ...rest } = row;
    return toProfile(await save(rest));
  }
}

// --- Profile cover (supabase/profile_cover.sql) -----------------------------

// A cover photo, shrunk on the phone (1600 px wide is sharp on any phone),
// into the member's own folder of the media bucket.
export async function uploadCover(userId, file) {
  const { blob, width, height } = await prepareImage(file, 1600, 0.85);
  const path = `${userId}/cover-${Date.now()}.jpg`;
  await call(supabase.storage.from(BUCKET).upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000' }));
  return { path, width, height };
}

// Saves the cover: a photo (path + crop), a Scribble background (style), or
// neither (the default). The old photo is removed once the new one is saved.
export async function saveCover(userId, { path = null, style = null, crop = null }, oldPath = null) {
  const row = await call(
    supabase
      .from('public_profiles')
      .update({ cover_path: path, cover_style: path ? null : style, cover_crop: path ? crop : null, updated_at: new Date().toISOString() })
      .eq('id', userId)
      .select()
      .single(),
  ).catch((e) => {
    if (/cover_/i.test(e.message)) throw new Error('Covers need one more Supabase step (supabase/profile_cover.sql).');
    throw e;
  });
  if (oldPath && oldPath !== path && oldPath.startsWith(`${userId}/`)) {
    supabase.storage.from(BUCKET).remove([oldPath]).catch(() => {});
  }
  return toProfile(row);
}

// Throws away a cover photo that was uploaded but never saved (Cancel / error).
export function discardCover(userId, path) {
  if (path?.startsWith(`${userId}/`)) supabase.storage.from(BUCKET).remove([path]).catch(() => {});
}

// Account settings changed the home course: mirror it onto the public
// profile. Does nothing until the golfer has set up their golf profile.
export function syncHomeCourse(userId, home) {
  return call(
    supabase
      .from('public_profiles')
      .update({
        home_course: home?.name || null,
        home_course_key: home?.key ?? null,
        home_course_place: home?.place || null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', userId),
  );
}

export async function uploadAvatar(userId, file) {
  const { blob } = await prepareImage(file, 480, 0.85);
  const path = `${userId}/avatar-${Date.now()}.jpg`;
  await call(supabase.storage.from(BUCKET).upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000' }));
  return path;
}

// Counts only accepted follows. followState: 'none' | 'pending' (requested) | 'following'.
export async function profileStats(userId, meId) {
  const head = { count: 'exact', head: true };
  const [posts, followers, following, mine] = await Promise.all([
    supabase.from('posts').select('id', head).eq('user_id', userId),
    supabase.from('follows').select('follower', head).eq('followee', userId).eq('status', 'accepted'),
    supabase.from('follows').select('followee', head).eq('follower', userId).eq('status', 'accepted'),
    meId && meId !== userId
      ? supabase.from('follows').select('status').eq('follower', meId).eq('followee', userId)
      : Promise.resolve({ data: [] }),
  ]);
  for (const r of [posts, followers, following, mine]) if (r.error) throw new Error(friendly(r.error));
  const state = mine.data?.[0]?.status;
  return {
    posts: posts.count ?? 0,
    followers: followers.count ?? 0,
    following: following.count ?? 0,
    followState: state === 'accepted' ? 'following' : state === 'pending' ? 'pending' : 'none',
    iFollow: state === 'accepted',
  };
}

// Follow someone. Returns 'following', or 'pending' if their account is
// private (the database decides).
export async function follow(followee) {
  const row = await call(supabase.from('follows').insert({ followee }).select('status').single());
  return row?.status === 'pending' ? 'pending' : 'following';
}

// My follow state with each of these golfers, and whether they follow me:
// Map(userId -> { state: 'following' | 'pending' | 'none', followsMe }).
// Blocked people (either way) are left out.
export async function followStates(meId, userIds) {
  const ids = [...new Set(userIds.filter((id) => id && id !== meId))];
  if (!meId || !ids.length) return new Map();
  const [mine, theirs, hidden] = await Promise.all([
    call(supabase.from('follows').select('followee, status').eq('follower', meId).in('followee', ids)),
    call(supabase.from('follows').select('follower').eq('followee', meId).eq('status', 'accepted').in('follower', ids)),
    hiddenUserIds(meId).catch(() => new Set()),
  ]);
  const map = new Map();
  for (const id of ids) {
    if (hidden.has(id)) continue;
    const row = mine.find((r) => r.followee === id);
    map.set(id, {
      state: row?.status === 'accepted' ? 'following' : row?.status === 'pending' ? 'pending' : 'none',
      followsMe: theirs.some((r) => r.follower === id),
    });
  }
  return map;
}

// Unfollow, or take back a follow request.
export function unfollow(meId, followee) {
  return call(supabase.from('follows').delete().eq('follower', meId).eq('followee', followee));
}

// Someone's followers or the people they follow (accepted only), newest
// first, each with my own follow state so the list can show Follow buttons.
// kind: 'followers' | 'following'
export async function listFollows(userId, kind, meId) {
  const followers = kind === 'followers';
  const rows = await call(
    supabase
      .from('follows')
      .select('follower, followee, created_at')
      .eq(followers ? 'followee' : 'follower', userId)
      .eq('status', 'accepted')
      .order('created_at', { ascending: false })
      .limit(500),
  );
  const ids = rows.map((r) => (followers ? r.follower : r.followee));
  if (!ids.length) return [];
  const [people, mine, hidden] = await Promise.all([
    call(supabase.from('public_profiles').select('*').in('id', ids)),
    meId ? call(supabase.from('follows').select('followee, status').eq('follower', meId).in('followee', ids)) : [],
    meId ? hiddenUserIds(meId).catch(() => new Set()) : new Set(),
  ]);
  const state = new Map(mine.map((f) => [f.followee, f.status === 'accepted' ? 'following' : 'pending']));
  return ids
    .filter((id) => !hidden.has(id))
    .map((id) => ({
      id,
      profile: toProfile(people.find((p) => p.id === id)) ?? { id, username: '', displayName: 'Golfer' },
      followState: id === meId ? 'me' : state.get(id) ?? 'none',
    }));
}

// Golfers' home courses (public profile), for leaderboards: Map(userId -> name).
// Fails soft to an empty map.
export async function homeCourses(userIds) {
  const ids = [...new Set(userIds.filter(Boolean))];
  if (!ids.length) return new Map();
  const { data, error } = await supabase.from('public_profiles').select('id, home_course').in('id', ids);
  if (error || !data) return new Map();
  return new Map(data.filter((r) => r.home_course).map((r) => [r.id, r.home_course]));
}

// Golfers' handicap indexes (only those who share them): Map(userId -> index).
// Fails soft to an empty map (offline, or handicap_sharing.sql not run).
export async function golferIndexes(userIds) {
  if (!userIds.length) return new Map();
  const { data, error } = await supabase.rpc('handicap_indexes', { p_users: userIds });
  if (error || !data) return new Map();
  return new Map(data.filter((r) => r.handicap_index != null).map((r) => [r.user_id, Number(r.handicap_index)]));
}

// Golfers to suggest when adding players: people I follow, then people
// matching `q` (name or username). Each with their shared index, if any.
// [{ id, name, username, avatarUrl, index, friend }]
export async function findGolfers(meId, q = '') {
  const term = q.trim();
  const friendsP = listFollows(meId, 'following', meId).catch(() => []);
  const searchP = term.length >= 2 ? searchProfiles(term, meId, { limit: 12 }).catch(() => []) : Promise.resolve([]);
  const [friends, found] = await Promise.all([friendsP, searchP]);
  const t = term.toLowerCase();
  const matches = (p) => !t || `${p.username} ${p.displayName}`.toLowerCase().includes(t);
  const list = [
    ...friends.filter((f) => matches(f.profile)).map((f) => ({ ...f.profile, friend: true })),
    ...found.filter((p) => !friends.some((f) => f.id === p.id)).map((p) => ({ ...p, friend: false })),
  ].slice(0, 12);
  const idx = await golferIndexes(list.map((p) => p.id));
  return list.map((p) => ({
    id: p.id,
    name: p.displayName || p.username,
    username: p.username,
    avatarUrl: p.avatarUrl,
    displayName: p.displayName,
    index: idx.has(p.id) ? idx.get(p.id) : null,
    friend: p.friend,
  }));
}

// People asking to follow my private account, newest first.
export async function listFollowRequests(meId) {
  const rows = await call(
    supabase.from('follows').select('follower, created_at').eq('followee', meId).eq('status', 'pending').order('created_at', { ascending: false }),
  ).catch(() => []);
  if (!rows.length) return [];
  const people = await call(supabase.from('public_profiles').select('*').in('id', rows.map((r) => r.follower)));
  return rows.map((r) => ({
    userId: r.follower,
    createdAt: r.created_at,
    profile: toProfile(people.find((p) => p.id === r.follower)) ?? { id: r.follower, username: '', displayName: 'Golfer' },
  }));
}

export function acceptFollower(meId, followerId) {
  return call(supabase.from('follows').update({ status: 'accepted' }).eq('followee', meId).eq('follower', followerId));
}

// Decline a request, or remove someone who follows you.
export function removeFollower(meId, followerId) {
  return call(supabase.from('follows').delete().eq('followee', meId).eq('follower', followerId));
}

// --- Settings ------------------------------------------------------------------

export const DEFAULT_PRIVACY = {
  isPrivate: false,
  hideLikeCounts: false,
  allowMessages: 'everyone', // everyone | following | none
  allowComments: 'everyone', // everyone | followers | none
  notify: notifyChoices(null),
  shareHandicap: true,
  shareStats: true,
  readReceipts: true,
};

export async function getPrivacy(meId) {
  const [profile, row] = await Promise.all([
    call(supabase.from('public_profiles').select('is_private, hide_like_counts').eq('id', meId).maybeSingle()),
    call(supabase.from('privacy_settings').select('*').eq('user_id', meId).maybeSingle()),
  ]);
  return {
    isPrivate: !!profile?.is_private,
    hideLikeCounts: !!profile?.hide_like_counts,
    allowMessages: row?.allow_messages ?? DEFAULT_PRIVACY.allowMessages,
    allowComments: row?.allow_comments ?? DEFAULT_PRIVACY.allowComments,
    notify: notifyChoices(row?.notify),
    shareHandicap: row?.share_handicap ?? true,
    shareStats: row?.share_stats ?? true,
    readReceipts: row?.read_receipts ?? true,
    hasProfile: !!profile,
  };
}

// Save any of the settings above. Profile-level ones need a social profile
// (username) first.
export async function savePrivacy(meId, patch) {
  const profileRow = {};
  if ('isPrivate' in patch) profileRow.is_private = patch.isPrivate;
  if ('hideLikeCounts' in patch) profileRow.hide_like_counts = patch.hideLikeCounts;
  if (Object.keys(profileRow).length) {
    const rows = await call(supabase.from('public_profiles').update(profileRow).eq('id', meId).select('id'));
    if (!rows.length) throw new Error('Set up your profile (pick a username) first.');
  }
  const row = {};
  if ('allowMessages' in patch) row.allow_messages = patch.allowMessages;
  if ('allowComments' in patch) row.allow_comments = patch.allowComments;
  if ('notify' in patch) row.notify = patch.notify;
  if ('shareHandicap' in patch) row.share_handicap = patch.shareHandicap;
  if ('shareStats' in patch) row.share_stats = patch.shareStats;
  if ('readReceipts' in patch) row.read_receipts = patch.readReceipts;
  if (Object.keys(row).length) {
    await call(supabase.from('privacy_settings').upsert({ user_id: meId, ...row, updated_at: new Date().toISOString() }, { onConflict: 'user_id' }));
  }
}

// May I comment on this post? (their comment setting, privacy). Fails open
// so an older database never hides the comment box; the database still decides.
export async function canComment(postId) {
  const { data, error } = await supabase.rpc('can_comment', { p_post: postId });
  return error ? true : !!data;
}

// --- Posts -------------------------------------------------------------------

export const POST_SELECT =
  '*, author:public_profiles!posts_user_id_fkey(id, username, display_name, avatar_path, hide_like_counts), post_media(*), post_likes(count), post_comments(count)';

export const toPost = (r) => ({
  id: r.id,
  userId: r.user_id,
  caption: r.caption ?? '',
  audience: r.audience ?? 'public',
  course: r.course_key || r.course_name ? { key: r.course_key, name: r.course_name, place: r.course_place } : null,
  createdAt: r.created_at,
  author: toProfile(r.author) ?? { id: r.user_id, username: '', displayName: '' },
  hideLikes: !!r.author?.hide_like_counts,
  media: [...(r.post_media ?? [])]
    .sort((a, b) => a.position - b.position)
    .map((m) => ({
      kind: m.kind,
      position: m.position,
      bucket: m.bucket ?? BUCKET,
      path: m.path,
      // Private (subscriber-only) media gets signed links in withMyLikes.
      url: m.bucket === PREMIUM ? null : mediaUrl(m.path),
      posterUrl: m.bucket === PREMIUM ? null : mediaUrl(m.poster_path),
      posterPath: m.poster_path,
      width: m.width,
      height: m.height,
    })),
  likeCount: r.post_likes?.[0]?.count ?? 0,
  commentCount: r.post_comments?.[0]?.count ?? 0,
});

// --- Blocking ------------------------------------------------------------------
// People you blocked, and people who blocked you, are hidden from each other.
let hiddenCache = null; // { meId, ids: Set }

export async function hiddenUserIds(meId) {
  if (hiddenCache?.meId === meId) return hiddenCache.ids;
  const rows = await call(supabase.from('blocks').select('blocker, blocked'));
  const ids = new Set(rows.map((r) => (r.blocker === meId ? r.blocked : r.blocker)));
  hiddenCache = { meId, ids };
  return ids;
}

export async function blockUser(userId) {
  await call(supabase.rpc('block_user', { p_user: userId }));
  hiddenCache = null;
}

export async function unblockUser(meId, userId) {
  await call(supabase.from('blocks').delete().eq('blocker', meId).eq('blocked', userId));
  hiddenCache = null;
}

// Who I've blocked, with their public profiles, for Settings.
export async function listBlocked(meId) {
  const rows = await call(supabase.from('blocks').select('blocked, created_at').eq('blocker', meId)).catch(() => []);
  if (!rows.length) return [];
  const profiles = await call(
    supabase.from('public_profiles').select('*').in('id', rows.map((r) => r.blocked)),
  );
  return rows.map((r) => ({
    id: r.blocked,
    profile: toProfile(profiles.find((p) => p.id === r.blocked)) ?? { id: r.blocked, username: '', displayName: 'Golfer' },
  }));
}

// Does either of us block the other?
// Fails soft: if blocking isn't set up yet (account_safety.sql not run), no one is blocked.
export async function blockStatus(meId, userId) {
  const rows = await call(
    supabase
      .from('blocks')
      .select('blocker, blocked')
      .or(`and(blocker.eq.${meId},blocked.eq.${userId}),and(blocker.eq.${userId},blocked.eq.${meId})`),
  ).catch(() => []);
  return { iBlocked: rows.some((r) => r.blocker === meId), blockedMe: rows.some((r) => r.blocker === userId) };
}

export async function visible(posts, meId) {
  const hidden = await hiddenUserIds(meId).catch(() => new Set());
  return hidden.size ? posts.filter((p) => !hidden.has(p.userId)) : posts;
}

// Adds likedByMe and savedByMe. Saves fail soft (saves_messages.sql not run yet).
export async function withMyLikes(posts, meId) {
  if (!posts.length || !meId) return posts.map((p) => ({ ...p, likedByMe: false, savedByMe: false }));
  const ids = posts.map((p) => p.id);
  const [rows, saves, tagged] = await Promise.all([
    call(supabase.from('post_likes').select('post_id').eq('user_id', meId).in('post_id', ids)),
    call(supabase.from('saved_posts').select('post_id').eq('user_id', meId).in('post_id', ids)).catch(() => []),
    withPhotoTags(posts, meId),
  ]);
  const liked = new Set(rows.map((r) => r.post_id));
  const saved = new Set(saves.map((r) => r.post_id));
  const withAccess = await withPremium(tagged, meId);
  return withAccess.map((p) => ({ ...p, likedByMe: liked.has(p.id), savedByMe: saved.has(p.id) }));
}

// Signed links (1 hour) for private media paths; paths storage refuses are left out.
export async function signPremium(paths) {
  const list = [...new Set(paths.filter(Boolean))];
  if (!list.length) return new Map();
  const { data, error } = await supabase.storage.from(PREMIUM).createSignedUrls(list, 3600);
  if (error) return new Map();
  return new Map((data ?? []).filter((d) => d.signedUrl && !d.error).map((d) => [d.path, d.signedUrl]));
}

// Subscriber-only posts: sign their media (the database only returns media
// rows to the author and active subscribers) and mark the rest `locked`.
async function withPremium(posts, meId) {
  const premium = posts.filter((p) => p.audience === 'subscribers');
  if (!premium.length) return posts.map((p) => ({ ...p, locked: false }));
  const authors = [...new Set(premium.map((p) => p.userId).filter((id) => id !== meId))];
  const subs = authors.length
    ? await call(
        supabase
          .from('instructor_subscriptions')
          .select('instructor_id, status, current_period_end')
          .eq('subscriber_id', meId)
          .in('instructor_id', authors),
      ).catch(() => [])
    : [];
  const now = new Date().toISOString();
  const access = new Set(subs.filter((s) => s.status === 'active' && (!s.current_period_end || s.current_period_end > now)).map((s) => s.instructor_id));
  const signed = await signPremium(premium.flatMap((p) => p.media.filter((m) => m.bucket === PREMIUM).flatMap((m) => [m.path, m.posterPath])));
  return posts.map((p) => {
    if (p.audience !== 'subscribers') return { ...p, locked: false };
    const locked = p.userId !== meId && !access.has(p.userId);
    const media = locked
      ? []
      : p.media
          .map((m) => (m.bucket === PREMIUM ? { ...m, url: signed.get(m.path) ?? null, posterUrl: signed.get(m.posterPath) ?? null } : m))
          .filter((m) => m.url);
    return { ...p, locked, media };
  });
}

// Newest first. `before` (an ISO time) loads the next page.
export async function listFeed({ meId, mode = 'all', before = null, limit = 10 }) {
  let q = supabase.from('posts').select(POST_SELECT).order('created_at', { ascending: false }).limit(limit);
  if (before) q = q.lt('created_at', before);
  if (mode === 'following') {
    const rows = await call(supabase.from('follows').select('followee').eq('follower', meId).eq('status', 'accepted'));
    const ids = [meId, ...rows.map((r) => r.followee)];
    q = q.in('user_id', ids);
  }
  return withMyLikes(await visible((await call(q)).map(toPost), meId), meId);
}

export async function listUserPosts(userId, meId) {
  const rows = await call(supabase.from('posts').select(POST_SELECT).eq('user_id', userId).order('created_at', { ascending: false }).limit(60));
  return withMyLikes(await visible(rows.map(toPost), meId), meId);
}

export async function listCoursePosts(courseKey, meId) {
  const rows = await call(
    supabase.from('posts').select(POST_SELECT).eq('course_key', courseKey).order('created_at', { ascending: false }).limit(60),
  );
  return withMyLikes(await visible(rows.map(toPost), meId), meId);
}

export async function getPost(id, meId) {
  const row = await call(supabase.from('posts').select(POST_SELECT).eq('id', id).maybeSingle());
  if (!row) return null;
  return (await withMyLikes([toPost(row)], meId))[0];
}

// files: File[] (photos/videos). onProgress({ fraction, stage, files }):
// fraction 0-1 for the whole post, stage 'shrinking' | 'uploading' | 'saving',
// files = each file's own fraction.
// Fast path: videos are shrunk to 720p on the phone first (media.js), up to
// three files upload at once, big ones in resumable pieces (storageUpload.js).
// Files go up before the post exists (it has its id already), so nobody sees
// a post without its photos while they upload.
// Biggest video someone can pick: 50 MB as is, or much bigger when this
// browser can shrink it first (what's uploaded must still be under 50 MB).
export function videoPickLimit() {
  return canShrinkVideo() ? MAX_VIDEO_PICK_BYTES : MAX_VIDEO_BYTES;
}

export async function createPost({ userId, caption, course, files, tags = [], onProgress, audience = 'public' }) {
  const bucketName = audience === 'subscribers' ? PREMIUM : BUCKET;
  for (const f of files) {
    if (f.type.startsWith('video/') && f.size > videoPickLimit()) {
      throw new Error(`“${f.name}” is over ${Math.round(videoPickLimit() / 1024 / 1024)} MB. Trim it to a shorter clip and try again.`);
    }
  }
  const postId = crypto.randomUUID();
  const state = files.map((f) => ({ weight: progressWeight(f), shrinking: false, shrink: 0, upload: 0 }));
  const report = (stage) =>
    onProgress?.({
      stage: stage ?? (state.some((x) => x.shrinking && x.shrink < 1) ? 'shrinking' : 'uploading'),
      fraction: overallProgress(state.map((x) => ({ weight: x.weight, fraction: fileFraction(x) }))),
      files: state.map(fileFraction),
    });
  report('uploading');

  const uploaded = [];
  let preparing = Promise.resolve(); // one video shrinks at a time; uploads overlap it
  try {
    const rows = await runLimited(files, 3, async (f, i) => {
      const isVideo = f.type.startsWith('video/');
      const step = preparing.then(() =>
        isVideo
          ? prepareVideo(f, {
              onShrink: (p) => {
                state[i].shrinking = true;
                state[i].shrink = p;
                report();
              },
            })
          : prepareImage(f),
      );
      preparing = step.catch(() => {});
      const prepared = await step;
      if (isVideo && prepared.blob.size > MAX_VIDEO_BYTES) {
        throw new Error(
          prepared.shrunk
            ? `“${f.name}” is too long to post (over 50 MB even after shrinking). Trim it to a shorter clip.`
            : `“${f.name}” is over 50 MB. Trim it to a shorter clip and try again.`,
        );
      }
      state[i].shrink = 1;
      const type = isVideo ? prepared.type : 'image/jpeg';
      const path = mediaPath(userId, postId, i, isVideo ? extFor({ type }) : 'jpg');
      const posterPath = isVideo && prepared.poster ? mediaPath(userId, postId, `${i}-poster`, 'jpg') : null;
      // Both settle before failing, so a clean-up can't miss a file.
      const sent = await Promise.allSettled([
        uploadFile(bucketName, path, prepared.blob, {
          contentType: type,
          onProgress: (p) => {
            state[i].upload = p;
            report();
          },
        }).then(() => uploaded.push(path)),
        posterPath && uploadFile(bucketName, posterPath, prepared.poster, { contentType: 'image/jpeg' }).then(() => uploaded.push(posterPath)),
      ]);
      const bad = sent.find((r) => r.status === 'rejected');
      if (bad) throw bad.reason;
      state[i].upload = 1;
      report();
      return {
        post_id: postId,
        position: i,
        kind: isVideo ? 'video' : 'image',
        path,
        poster_path: posterPath,
        ...(bucketName === PREMIUM ? { bucket: PREMIUM } : {}),
        width: prepared.width,
        height: prepared.height,
      };
    });
    report('saving');
    await call(
      supabase.from('posts').insert({
        id: postId,
        caption: caption.trim(),
        course_key: course?.key ?? null,
        course_name: course?.name ?? null,
        course_place: course?.place ?? null,
        ...(audience === 'subscribers' ? { audience } : {}),
      }),
    );
    try {
      if (rows.length) await call(supabase.from('post_media').insert(rows));
    } catch (e) {
      await supabase.from('posts').delete().eq('id', postId);
      throw e;
    }
    // Who's in the photos (post_tags, supabase/notification_settings.sql). The post stands without them.
    const people = tags.flatMap((list, i) => list.map((t) => ({ post_id: postId, position: i, user_id: t.userId, x: t.x, y: t.y })));
    let tagsSaved = true;
    if (people.length) await call(supabase.from('post_tags').insert(people)).catch(() => (tagsSaved = false));
    return { postId, tagsSaved };
  } catch (e) {
    // Don't leave half-uploaded files behind.
    if (uploaded.length) await supabase.storage.from(bucketName).remove(uploaded);
    throw e;
  }
}

export const MAX_PHOTO_TAGS = 20; // per post, the same as photo_tag_check()

export function removeMyPhotoTag(postId, position, meId) {
  return call(supabase.from('post_tags').delete().eq('post_id', postId).eq('position', position).eq('user_id', meId));
}

// Puts who's tagged on each photo: media[].tags = [{ userId, name, x, y }].
// Fails soft (before notification_settings.sql is run); blocked people are left out.
async function withPhotoTags(posts, meId) {
  const ids = posts.filter((p) => p.media.some((m) => m.kind === 'image')).map((p) => p.id);
  if (!ids.length) return posts;
  const [rows, hidden] = await Promise.all([
    call(supabase.from('post_tags').select('post_id, position, x, y, user_id, person:public_profiles(id, username, display_name)').in('post_id', ids)).catch(() => []),
    hiddenUserIds(meId).catch(() => new Set()),
  ]);
  if (!rows.length) return posts;
  const on = (p, i) =>
    rows
      .filter((r) => r.post_id === p.id && r.position === i && r.person && !hidden.has(r.user_id))
      .map((r) => ({ userId: r.user_id, name: r.person.display_name || r.person.username || 'Golfer', x: r.x, y: r.y }));
  return posts.map((p) => ({ ...p, media: p.media.map((m) => ({ ...m, tags: on(p, m.position) })) }));
}

export async function deletePost(post) {
  await call(supabase.from('posts').delete().eq('id', post.id));
  for (const b of [BUCKET, PREMIUM]) {
    const paths = post.media.filter((m) => (m.bucket ?? BUCKET) === b).flatMap((m) => [m.path, m.posterPath]).filter(Boolean);
    if (paths.length) await supabase.storage.from(b).remove(paths);
  }
}

export function likePost(postId) {
  return call(supabase.from('post_likes').insert({ post_id: postId }));
}

export function unlikePost(meId, postId) {
  return call(supabase.from('post_likes').delete().eq('post_id', postId).eq('user_id', meId));
}

export async function listComments(postId, meId) {
  const rows = await call(
    supabase
      .from('post_comments')
      .select('*, author:public_profiles!post_comments_user_id_fkey(id, username, display_name, avatar_path)')
      .eq('post_id', postId)
      .order('created_at'),
  );
  const hidden = meId ? await hiddenUserIds(meId).catch(() => new Set()) : new Set();
  return rows
    .filter((r) => !hidden.has(r.user_id))
    .map((r) => ({
      id: r.id,
      body: r.body,
      createdAt: r.created_at,
      userId: r.user_id,
      parentId: r.parent_id ?? null,
      author: toProfile(r.author),
    }));
}

// A comment, or a reply when parentId is given (the database keeps replies
// one level deep and sends reply/mention notifications).
export function addComment(postId, body, parentId = null) {
  return call(
    supabase.from('post_comments').insert({ post_id: postId, body: body.trim(), ...(parentId ? { parent_id: parentId } : {}) }),
  );
}

// People to suggest after typing "@": people I follow first, then anyone
// whose username or name matches. [{ id, username, displayName, avatarUrl }]
// anyone: also people without a username (photo tags don't need one).
export async function mentionCandidates(meId, q, { anyone = false } = {}) {
  const t = q.trim().toLowerCase();
  const [friends, found] = await Promise.all([
    listFollows(meId, 'following', meId).catch(() => []),
    t.length >= 2 ? searchProfiles(t, meId, { limit: 10 }).catch(() => []) : Promise.resolve([]),
  ]);
  const ok = (p) => p.username || (anyone && p.displayName);
  const match = (p) => ok(p) && (!t || `${p.username} ${p.displayName}`.toLowerCase().includes(t));
  const list = [...friends.map((f) => f.profile).filter(match), ...found.filter((p) => ok(p) && !friends.some((f) => f.id === p.id))];
  return list.slice(0, 8);
}

export function deleteComment(id) {
  return call(supabase.from('post_comments').delete().eq('id', id));
}

// Delete every photo/video/avatar in my folder (before deleting my account).
// Every file in a member's folder of one bucket (two levels deep).
async function filesIn(bucketName, userId) {
  const bucket = supabase.storage.from(bucketName);
  const paths = [];
  const { data: top, error } = await bucket.list(userId, { limit: 1000 });
  if (error) throw new Error(friendly(error));
  for (const item of top ?? []) {
    if (item.id) {
      paths.push(`${userId}/${item.name}`); // a file (e.g. avatar)
    } else {
      const { data: inner } = await bucket.list(`${userId}/${item.name}`, { limit: 1000 });
      for (const f of inner ?? []) paths.push(`${userId}/${item.name}/${f.name}`);
    }
  }
  return paths;
}

async function removeAll(bucketName, paths) {
  const bucket = supabase.storage.from(bucketName);
  for (let i = 0; i < paths.length; i += 100) {
    const { error: e } = await bucket.remove(paths.slice(i, i + 100));
    if (e) throw new Error(friendly(e));
  }
}

// Delete every photo/video/avatar I uploaded (before deleting my account):
// public media, subscriber-only media, and swing review videos I sent.
export async function deleteMyMedia(userId) {
  const paths = await filesIn(BUCKET, userId);
  await removeAll(BUCKET, paths);
  // Private files fail soft if instructors.sql hasn't been run yet.
  const premium = await filesIn(PREMIUM, userId).catch(() => []);
  const reviews = await call(supabase.from('swing_reviews').select('video_path, poster_path').eq('student_id', userId)).catch(() => []);
  const privatePaths = [...premium, ...reviews.flatMap((r) => [r.video_path, r.poster_path]).filter(Boolean)];
  if (privatePaths.length) await removeAll(PREMIUM, privatePaths);
  return paths.length + privatePaths.length;
}

// --- Saved posts and folders (private to you) -----------------------------------

export function savePost(postId) {
  return call(supabase.from('saved_posts').upsert({ post_id: postId }, { onConflict: 'user_id,post_id', ignoreDuplicates: true }));
}

// Unsaving also takes the post out of every folder.
export async function unsavePost(meId, postId) {
  await call(supabase.from('save_folder_posts').delete().eq('user_id', meId).eq('post_id', postId));
  await call(supabase.from('saved_posts').delete().eq('user_id', meId).eq('post_id', postId));
}

// Posts by id, in the order given (missing/hidden ones dropped).
async function postsInOrder(ids, meId) {
  if (!ids.length) return [];
  const rows = await call(supabase.from('posts').select(POST_SELECT).in('id', ids));
  const byId = new Map(rows.map((r) => [r.id, toPost(r)]));
  const posts = ids.map((id) => byId.get(id)).filter(Boolean);
  return withMyLikes(await visible(posts, meId), meId);
}

export async function listSaved(meId) {
  const rows = await call(
    supabase.from('saved_posts').select('post_id').eq('user_id', meId).order('created_at', { ascending: false }).limit(300),
  );
  return postsInOrder(rows.map((r) => r.post_id), meId);
}

// [{ id, name, count, covers: [url x up to 4] }] oldest first, plus the
// covers of "All saved".
export async function listFolders(meId) {
  const [folders, links, saved] = await Promise.all([
    call(supabase.from('save_folders').select('*').eq('user_id', meId).order('created_at')),
    call(supabase.from('save_folder_posts').select('folder_id, post_id, created_at').eq('user_id', meId).order('created_at', { ascending: false })),
    call(supabase.from('saved_posts').select('post_id').eq('user_id', meId).order('created_at', { ascending: false }).limit(4)),
  ]);
  const coverIds = [...new Set([...saved.map((r) => r.post_id), ...links.map((l) => l.post_id)])];
  const media = coverIds.length
    ? await call(supabase.from('post_media').select('post_id, kind, path, poster_path, position').in('post_id', coverIds))
    : [];
  const coverOf = (postId) => {
    const m = media.filter((x) => x.post_id === postId).sort((a, b) => a.position - b.position)[0];
    return m ? mediaUrl(m.kind === 'video' ? m.poster_path : m.path) : null;
  };
  const covers = (ids) => ids.map(coverOf).filter(Boolean).slice(0, 4);
  return {
    all: { count: null, covers: covers(saved.map((r) => r.post_id)) },
    folders: folders.map((f) => {
      const ids = links.filter((l) => l.folder_id === f.id).map((l) => l.post_id);
      return { id: f.id, name: f.name, count: ids.length, covers: covers(ids.slice(0, 4)) };
    }),
  };
}

export async function createFolder(name) {
  return call(supabase.from('save_folders').insert({ name: name.trim().slice(0, 60) }).select().single());
}

export function renameFolder(id, name) {
  return call(supabase.from('save_folders').update({ name: name.trim().slice(0, 60) }).eq('id', id));
}

export function deleteFolder(id) {
  return call(supabase.from('save_folders').delete().eq('id', id));
}

export async function getFolder(id) {
  return call(supabase.from('save_folders').select('*').eq('id', id).maybeSingle());
}

export async function listFolderPosts(folderId, meId) {
  const rows = await call(
    supabase.from('save_folder_posts').select('post_id').eq('folder_id', folderId).order('created_at', { ascending: false }),
  );
  return postsInOrder(rows.map((r) => r.post_id), meId);
}

// Which of my folders hold this post.
export async function foldersWithPost(meId, postId) {
  const rows = await call(supabase.from('save_folder_posts').select('folder_id').eq('user_id', meId).eq('post_id', postId));
  return rows.map((r) => r.folder_id);
}

// Put a post in (or take it out of) a folder. Adding also saves it.
export async function setInFolder(folderId, postId, on) {
  if (on) {
    await savePost(postId);
    return call(
      supabase.from('save_folder_posts').upsert({ folder_id: folderId, post_id: postId }, { onConflict: 'folder_id,post_id', ignoreDuplicates: true }),
    );
  }
  return call(supabase.from('save_folder_posts').delete().eq('folder_id', folderId).eq('post_id', postId));
}

// Link that opens a post in the app (after sign-in).
export const postLink = (id) => `https://scribblegolfclub.com/app/?post=${id}`;

export function reportPost(postId, reason) {
  return call(supabase.from('post_reports').insert({ post_id: postId, reason: reason?.slice(0, 500) ?? '' }));
}
