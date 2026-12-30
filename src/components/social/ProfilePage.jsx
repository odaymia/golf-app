import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon, Logo, TextTabs } from '../ui.jsx';
import { Switch } from '../controls.jsx';
import { LineIcon } from '../golf/art.jsx';
import { startDM } from '../../lib/messages.js';
import { getInstructor, hasSwingReviews } from '../../lib/instructors.js';
import { saveHandicapIndex } from '../../lib/account.js';
import InstructorCard from '../instructor/InstructorCard.jsx';
import MyReviews from '../instructor/MyReviews.jsx';
import { useUnreadNotifications } from '../useUnreadNotifications.js';
import {
  blockStatus,
  blockUser,
  unblockUser,
  follow,
  getPrivacy,
  getPublicProfile,
  golferIndexes,
  listUserPosts,
  profileStats,
  savePrivacy,
  savePublicProfile,
  saveCover,
  unfollow,
  uploadAvatar,
} from '../../lib/social.js';
import { cleanUsername, compactCount, suggestUsername, usernameProblem } from '../../lib/socialFormat.js';
import { coverOf, formatIndex, handicapBadge, parseIndex } from '../../lib/feedLayout.js';
import photoArt from '../../assets/art/photo.webp';
import Avatar from './Avatar.jsx';
import HomeCoursePicker from '../HomeCoursePicker.jsx';
import PostGrid from './PostGrid.jsx';
import { AccoladesTab, LifetimeMoney, StatsTab } from './GolferStats.jsx';
import { loadPlayerStats } from '../../lib/playerStats.js';
import { CoverArt, CoverEditor, CoverSheet } from './ProfileCover.jsx';
import { FeedIcon } from './FeedIcons.jsx';
import { useStatusBar } from './useStatusBar.js';

// A golfer's profile: a cover (the flag, a Scribble background or their own
// photo) with the logo and icons over it, the round photo centered on its
// edge with their handicap index, name, @username · location, bio, home
// course, Posts | Followers | Following, then Posts / Stats / Accolades
// (/ Saved) and the 3-across grid. Your own profile edits itself (camera on
// the cover, Edit profile); instructor tools live in Edit profile.
export default function ProfilePage({ userId, meId, account, nav, back, onSettings, onProfileSaved, initialTab }) {
  const mine = userId === meId;
  const [profile, setProfile] = useState(undefined);
  const [stats, setStats] = useState(null);
  const [posts, setPosts] = useState(null);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState('');
  const [blocks, setBlocks] = useState({ iBlocked: false, blockedMe: false });
  const [teach, setTeach] = useState(null);
  const [swings, setSwings] = useState(initialTab === 'swings'); // my Swing reviews tab // { instructor, tiers } if they teach
  const [tab, setTab] = useState(initialTab ?? 'posts');
  const [career, setCareer] = useState(undefined); // stats, latest rounds and accolades; null = not shared or didn't load
  const [index, setIndex] = useState(undefined); // their shared handicap index (visitors)
  const [shared, setShared] = useState(true); // my "Share my handicap index"
  const [sheet, setSheet] = useState(null); // 'cover' | 'handicap' | 'menu' | 'hcp-note'
  const [cover, setCover] = useState(null); // the cover editor's job
  const [onCover, setOnCover] = useState(true); // cover under the status bar
  const unread = useUnreadNotifications(mine ? meId : null);
  const lockedPrivate = !mine && profile?.isPrivate && stats && stats.followState !== 'following';
  useStatusBar(onCover && !editing);

  const load = useCallback(async () => {
    setError('');
    try {
      loadPlayerStats(userId).then(setCareer);
      getInstructor(userId)
        .then(setTeach)
        .catch(() => setTeach(null));
      if (mine) hasSwingReviews(meId).then((has) => has && setSwings(true));
      if (!mine) golferIndexes([userId]).then((m) => setIndex(m.get(userId) ?? null));
      else
        getPrivacy(meId)
          .then((p) => setShared(p.shareHandicap))
          .catch(() => {});
      const [p, s, list, b] = await Promise.all([
        getPublicProfile(userId),
        profileStats(userId, meId),
        listUserPosts(userId, meId),
        mine ? Promise.resolve({ iBlocked: false, blockedMe: false }) : blockStatus(meId, userId),
      ]);
      setBlocks(b);
      setProfile(p);
      setStats(s);
      setPosts(list);
      if (mine && !p?.username) setEditing(true);
    } catch (e) {
      setError(e.message);
      setProfile(null);
    }
  }, [userId, meId, mine]);

  useEffect(() => {
    load();
  }, [load]);

  // A visitor's view of the index follows changes (coming back to the app).
  useEffect(() => {
    if (mine) return undefined;
    const on = () => document.visibilityState === 'visible' && golferIndexes([userId]).then((m) => setIndex(m.get(userId) ?? null));
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, [mine, userId]);

  // White status bar while the dark cover is under it.
  useEffect(() => {
    const on = () => setOnCover(window.scrollY < 110);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);

  async function toggleFollow() {
    const state = stats.followState;
    if (state === 'following' && profile?.isPrivate && !confirm(`Unfollow @${profile.username}? You'll need to ask again to see their posts.`))
      return;
    try {
      if (state === 'none') {
        const next = await follow(userId);
        setStats((s) => ({
          ...s,
          followState: next,
          iFollow: next === 'following',
          followers: s.followers + (next === 'following' ? 1 : 0),
        }));
        if (next === 'following' && profile?.isPrivate) load();
      } else {
        await unfollow(meId, userId);
        setStats((s) => ({
          ...s,
          followState: 'none',
          iFollow: false,
          followers: s.followers - (state === 'following' ? 1 : 0),
        }));
        if (profile?.isPrivate) load();
      }
    } catch (e) {
      setError(e.message);
      load();
    }
  }

  async function toggleBlock() {
    setSheet(null);
    try {
      if (blocks.iBlocked) {
        await unblockUser(meId, userId);
      } else {
        if (!confirm('Block this golfer? You won’t see each other’s posts or comments, and any follows are removed.')) return;
        await blockUser(userId);
      }
      load();
    } catch (e) {
      setError(e.message);
    }
  }

  async function restoreCover() {
    setSheet(null);
    try {
      setProfile(await saveCover(meId, {}, profile.coverPath));
    } catch (e) {
      setError(e.message);
    }
  }

  if (editing) {
    return (
      <EditProfile
        meId={meId}
        profile={profile}
        account={account}
        firstTime={!profile?.username}
        teach={teach}
        shared={shared}
        nav={nav}
        onHandicap={() => setSheet('handicap')}
        onSaved={(p) => {
          setProfile(p);
          setEditing(false);
          onProfileSaved?.(p);
          load();
        }}
        onCancel={profile?.username ? () => setEditing(false) : back}
      >
        {sheet === 'handicap' && <HandicapSheet account={account} shared={shared} onShared={setShared} onClose={() => setSheet(null)} meId={meId} />}
      </EditProfile>
    );
  }

  async function message() {
    try {
      const id = await startDM(userId);
      nav('thread', { conversationId: id, peer: profile });
    } catch (e) {
      setError(e.message);
    }
  }

  const visible = profile && (mine || (!blocks.iBlocked && !blocks.blockedMe));
  const badge = handicapBadge({
    index: mine ? (account?.index ?? null) : index,
    mine,
    shared: mine ? shared : true,
  });
  const art = coverOf(profile);
  const handle = [profile?.username ? `@${profile.username}` : '', profile?.location].filter(Boolean).join(' · ');

  return (
    <div className="screen pf">
      <header className={`pf-cover ${art.kind === 'photo' ? 'has-photo' : ''}`}>
        {profile && <CoverArt cover={art} />}
        {art.kind === 'photo' && <span className="pf-cover-shade" aria-hidden="true" />}
        <div className="pf-bar">
          {back ? (
            <button className="pf-icon hd-back" onClick={back} aria-label="Back">
              <FeedIcon name="back" size={28} stroke={2.2} />
            </button>
          ) : (
            <Logo className="pf-logo" />
          )}
          {mine ? (
            <span className="pf-icons">
              <button className="pf-icon" onClick={() => nav('new')} aria-label="New post">
                <FeedIcon name="plus" size={27} stroke={2} />
              </button>
              <button className="pf-icon" onClick={() => nav('activity')} aria-label={unread ? `Notifications, ${unread} new` : 'Notifications'}>
                <FeedIcon name="bell" size={26} stroke={2} />
                {unread > 0 && <span className="inbox-badge">{unread > 99 ? '99+' : unread}</span>}
              </button>
              <button className="pf-icon" onClick={onSettings} aria-label="Settings">
                <FeedIcon name="menu" size={27} stroke={2} />
              </button>
            </span>
          ) : (
            visible && (
              <button className="pf-icon" onClick={() => setSheet('menu')} aria-label="More">
                <FeedIcon name="more" size={26} />
              </button>
            )
          )}
        </div>
        {mine && profile && (
          <button className="pf-camera" onClick={() => setSheet('cover')} aria-label="Change cover photo">
            <FeedIcon name="camera" size={21} stroke={1.9} />
          </button>
        )}
      </header>

      {error && <div className="card warn-box pf-pad">{error}</div>}
      {profile === undefined && <p className="muted center pf-pad">Loading…</p>}
      {profile === null && !error && <p className="muted center pf-pad">This golfer hasn&apos;t set up a profile yet.</p>}
      {profile && !mine && blocks.blockedMe && !blocks.iBlocked && <p className="muted center pf-pad">This profile isn&apos;t available.</p>}
      {profile && !mine && blocks.iBlocked && (
        <section className="card center pf-pad">
          <p>
            You blocked <strong>{profile.username ? `@${profile.username}` : profile.displayName}</strong>.
          </p>
          <button className="btn btn-ghost outline" onClick={toggleBlock}>
            Unblock
          </button>
        </section>
      )}
      {visible && (
        <>
          <section className="pf-id">
            <div className="pf-photo">
              <span className="pf-photo-ring">
                <Avatar profile={profile} size={124} />
              </span>
              {badge.show &&
                (badge.add ? (
                  <button className="pf-hcp add" onClick={() => setSheet('handicap')}>
                    <Icon name="plus" size={16} /> Add handicap index
                  </button>
                ) : (
                  <button
                    className={`pf-hcp ${badge.hidden ? 'hidden' : ''}`}
                    onClick={() => setSheet(mine ? 'handicap' : sheet === 'hcp-note' ? null : 'hcp-note')}
                    aria-label={`${badge.value} Handicap Index, ${badge.verified ? 'verified' : 'self-reported'}${badge.hidden ? ', only you can see it' : ''}`}
                  >
                    <strong>{badge.value}</strong> Handicap Index
                    {badge.verified && <FeedIcon name="check" size={15} stroke={2.6} />}
                  </button>
                ))}
            </div>
            {mine && (
              <button className="pf-edit" onClick={() => setEditing(true)}>
                <FeedIcon name="pencil" size={18} stroke={2} /> Edit profile
              </button>
            )}
            <h1 className="pf-name">
              {profile.displayName || profile.username}
              {profile.isPrivate && (
                <span className="lock-mark" role="img" aria-label="Private account">
                  <Icon name="lock" size={18} />
                </span>
              )}
            </h1>
            {handle && <p className="pf-handle">{handle}</p>}
            {sheet === 'hcp-note' && (
              <p className="pf-hcp-line" role="status">
                Handicap index self-reported by {profile.displayName?.split(' ')[0] || 'this golfer'}, not verified
              </p>
            )}
            {badge.hidden && <p className="pf-hcp-line">Your handicap index is hidden: only you can see it</p>}
            {profile.bio && <p className="pf-bio">{profile.bio}</p>}
            {profile.homeCourse &&
              (profile.homeCourseKey ? (
                <button
                  className="pf-course"
                  onClick={() =>
                    nav('course', {
                      course: {
                        key: profile.homeCourseKey,
                        name: profile.homeCourse,
                        place: profile.homeCoursePlace,
                      },
                    })
                  }
                >
                  <LineIcon name="golf" active size={19} />
                  {profile.homeCourse}
                </button>
              ) : (
                <span className="pf-course plain">
                  <LineIcon name="golf" active size={19} />
                  {profile.homeCourse}
                </span>
              ))}
            {!mine && (
              <div className="pf-follow">
                <button className={`pf-btn ${stats && stats.followState !== 'none' ? '' : 'primary'}`} onClick={toggleFollow} disabled={!stats}>
                  {stats?.followState === 'following' ? 'Following' : stats?.followState === 'pending' ? 'Requested' : 'Follow'}
                </button>
                <button className="pf-btn" onClick={message}>
                  Message
                </button>
              </div>
            )}
          </section>

          <div className="pf-counts">
            <button
              className="pf-count"
              onClick={() => document.querySelector('.pf-tabs')?.scrollIntoView({ behavior: 'smooth' })}
              aria-label={`${stats?.posts ?? 0} posts`}
            >
              <strong>{compactCount(stats?.posts ?? 0)}</strong>
              <span>Posts</span>
            </button>
            {['followers', 'following'].map((k) => (
              <button
                key={k}
                className="pf-count"
                onClick={() =>
                  lockedPrivate
                    ? null
                    : nav('follows', {
                        userId,
                        username: profile.username,
                        kind: k,
                      })
                }
                disabled={lockedPrivate}
                aria-label={`${stats?.[k] ?? 0} ${k}`}
              >
                <strong>{compactCount(stats?.[k] ?? 0)}</strong>
                <span>{k === 'followers' ? 'Followers' : 'Following'}</span>
              </button>
            ))}
          </div>

          {!mine && (
            <div className="pf-pad">
              <LifetimeMoney me={meId} them={userId} name={profile.displayName || profile.username} />
            </div>
          )}
          {!mine && teach && teach.instructor.active && (
            <div className="pf-pad">
              <InstructorCard data={teach} userId={userId} meId={meId} mine={false} nav={nav} name={profile?.displayName || profile?.username || 'Your instructor'} />
            </div>
          )}
          {lockedPrivate ? (
            <section className="private-note pf-pad">
              <Icon name="lock" size={30} />
              <strong>This account is private</strong>
              <p className="muted">
                {stats?.followState === 'pending'
                  ? 'Follow request sent. You’ll see their photos and videos once they accept.'
                  : 'Follow this account to see their photos and videos.'}
              </p>
            </section>
          ) : (
            <div className="pf-tabs">
              <TextTabs
                label="Profile"
                tabs={[
                  ['posts', 'Posts'],
                  ...(mine || career?.holes
                    ? [
                        ['stats', 'Stats'],
                        ['accolades', 'Accolades'],
                      ]
                    : []),
                  ...(mine && swings ? [['swings', 'Swing reviews']] : []),
                  ...(mine ? [['saved', 'Saved']] : []),
                ]}
                value={tab}
                onChange={(t) => (t === 'saved' ? nav('saved') : setTab(t))}
              />
            </div>
          )}
          {lockedPrivate ? null : tab === 'stats' ? (
            <div className="pf-pad">
              <StatsTab s={career} mine={mine} meId={meId} />
            </div>
          ) : tab === 'swings' && mine ? (
            <div className="pf-pad">
              <MyReviews meId={meId} nav={nav} />
            </div>
          ) : tab === 'accolades' ? (
            <div className="pf-pad">
              <AccoladesTab s={career} />
            </div>
          ) : posts === null ? (
            <p className="muted center">Loading…</p>
          ) : (
            <PostGrid
              posts={posts}
              onOpen={(p) =>
                nav(
                  'posts',
                  {
                    posts,
                    startId: p.id,
                    title: profile?.username ? `@${profile.username}` : 'Posts',
                  },
                  { tab },
                )
              }
              art={mine ? photoArt : null}
              empty={mine ? 'Share your first round: tap + above.' : 'No posts yet.'}
            />
          )}
        </>
      )}

      {sheet === 'menu' && (
        <div className="sheet-backdrop" onClick={() => setSheet(null)}>
          <div className="sheet post-menu" role="dialog" aria-modal="true" aria-label="Profile options" onClick={(e) => e.stopPropagation()}>
            <button className="danger" onClick={toggleBlock}>
              {blocks.iBlocked ? 'Unblock' : `Block ${profile?.username ? `@${profile.username}` : 'golfer'}`}
            </button>
            <button onClick={() => setSheet(null)}>Cancel</button>
          </div>
        </div>
      )}
      {sheet === 'cover' && profile && (
        <CoverSheet
          profile={profile}
          onClose={() => setSheet(null)}
          onRestore={restoreCover}
          onEdit={(job) => {
            setSheet(null);
            setCover(job);
          }}
        />
      )}
      {cover && (
        <CoverEditor
          meId={meId}
          profile={profile}
          edit={cover}
          onClose={() => setCover(null)}
          onSaved={(p) => {
            setProfile(p);
            setCover(null);
          }}
        />
      )}
      {sheet === 'handicap' && mine && (
        <HandicapSheet account={account} shared={shared} onShared={setShared} onClose={() => setSheet(null)} meId={meId} />
      )}
    </div>
  );
}

// Type your handicap index (self-reported until GHIN is linked) and choose
// whether it shows on your profile and fills in when friends add you
// (privacy_settings.share_handicap). Never worked out by Scribble.
function HandicapSheet({ account, shared, onShared, onClose, meId }) {
  const [text, setText] = useState(account?.index == null ? '' : formatIndex(account.index));
  const [show, setShow] = useState(shared);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function save(remove = false) {
    const parsed = remove ? { value: null } : parseIndex(text);
    if (parsed.error) return setError(parsed.error);
    setBusy(true);
    setError('');
    try {
      await saveHandicapIndex({ id: account.id, email: account.email }, parsed.value);
      if (show !== shared) {
        await savePrivacy(meId, { shareHandicap: show });
        onShared(show);
      }
      onClose();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }

  return (
    <div className="sheet-backdrop" onClick={busy ? undefined : onClose}>
      <div className="sheet pf-hcp-sheet" role="dialog" aria-modal="true" aria-label="Handicap index" onClick={(e) => e.stopPropagation()}>
        <h3>Your handicap index</h3>
        <p className="muted">Type it from GHIN or your club. It shows as self-reported until Scribble can check it with GHIN.</p>
        <label className="field">
          <span>Index</span>
          <input
            inputMode="decimal"
            value={text}
            placeholder="12.4 (or +2.1)"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && save()}
            autoFocus
          />
        </label>
        <div className="toggle">
          <span>Show on my profile</span>
          <Switch checked={show} onChange={setShow} label="Show on my profile" />
        </div>
        <p className="hint">{show ? 'Golfers see it on your profile, and it fills in when a friend adds you to a round.' : 'Only you see it.'}</p>
        {error && <p className="search-error">{error}</p>}
        <button className="btn btn-primary btn-xl" onClick={() => save()} disabled={busy}>
          {busy ? 'Saving…' : 'Save'}
        </button>
        {account?.index != null && (
          <button className="btn btn-ghost" onClick={() => save(true)} disabled={busy}>
            Remove my index
          </button>
        )}
      </div>
    </div>
  );
}

function EditProfile({ meId, profile, account, firstTime, teach, shared, nav, onHandicap, onSaved, onCancel, children }) {
  const [form, setForm] = useState(() => ({
    displayName: profile?.displayName || account?.name || '',
    username: profile?.username || suggestUsername(account?.name),
    bio: profile?.bio ?? '',
    location: profile?.location ?? '',
    home: profile?.homeCourse
      ? {
          name: profile.homeCourse,
          key: profile.homeCourseKey,
          place: profile.homeCoursePlace,
        }
      : account?.homeCourse
        ? {
            name: account.homeCourse,
            key: account.homeCourseKey ?? null,
            place: '',
          }
        : null,
    avatarPath: profile?.avatarPath ?? null,
    avatarUrl: profile?.avatarUrl ?? null,
  }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const fileInput = useRef(null);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  async function pickAvatar(file) {
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const path = await uploadAvatar(meId, file);
      setForm((f) => ({
        ...f,
        avatarPath: path,
        avatarUrl: URL.createObjectURL(file),
      }));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    const username = cleanUsername(form.username);
    const problem = usernameProblem(username);
    if (problem) return setError(problem);
    if (!form.displayName.trim()) return setError('Add your name.');
    setBusy(true);
    setError('');
    try {
      onSaved(
        await savePublicProfile(meId, {
          ...form,
          username,
          homeCourse: form.home?.name ?? '',
          homeCourseKey: form.home?.key ?? null,
          homeCoursePlace: form.home?.place ?? '',
        }),
      );
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }

  return (
    <div className="screen">
      <div className="topbar">
        <button className="btn btn-ghost" onClick={onCancel} disabled={busy}>
          {firstTime ? '‹ Back' : 'Cancel'}
        </button>
        <h1>{firstTime ? 'Your golf profile' : 'Edit profile'}</h1>
        <span />
      </div>
      {firstTime && <p className="muted center">Pick a username so other golfers can find you, follow you and see your posts.</p>}
      <section className="card">
        <div className="avatar-edit">
          <Avatar
            profile={{
              avatarUrl: form.avatarUrl,
              displayName: form.displayName,
            }}
            size={86}
          />
          <input ref={fileInput} type="file" accept="image/*" hidden onChange={(e) => pickAvatar(e.target.files[0])} />
          <button className="btn btn-ghost" onClick={() => fileInput.current.click()} disabled={busy}>
            {form.avatarUrl ? 'Change photo' : 'Add a photo'}
          </button>
        </div>
        <label className="field">
          <span>Name</span>
          <input value={form.displayName} onChange={(e) => set('displayName', e.target.value)} />
        </label>
        <label className="field">
          <span>Username</span>
          <div className="username-input">
            <span>@</span>
            <input
              value={form.username}
              autoCapitalize="none"
              autoCorrect="off"
              onChange={(e) => set('username', cleanUsername(e.target.value).slice(0, 24))}
            />
          </div>
        </label>
        <label className="field">
          <span>Location</span>
          <input value={form.location} maxLength={40} placeholder="San Diego" onChange={(e) => set('location', e.target.value)} />
        </label>
        <label className="field">
          <span>Bio</span>
          <textarea
            className="caption-input"
            rows={3}
            maxLength={300}
            value={form.bio}
            placeholder="Weekend hacker. Chasing single digits."
            onChange={(e) => set('bio', e.target.value)}
          />
        </label>
        <div className="field">
          <span>Home course</span>
          <HomeCoursePicker value={form.home} onChange={(home) => set('home', home)} disabled={busy} />
        </div>
        {!firstTime && (
          <div className="field">
            <span>Handicap index</span>
            <button className="pf-edit-row" onClick={onHandicap} disabled={busy}>
              <span>
                {account?.index == null ? 'Not added' : `${formatIndex(account.index)} · self-reported`}
                {account?.index != null && <em>{shared ? 'Shown on your profile' : 'Hidden from others'}</em>}
              </span>
              <span className="link">{account?.index == null ? 'Add' : 'Change'}</span>
            </button>
          </div>
        )}
        <p className="hint">Everyone in Scribble can see your profile and posts. Your GHIN number stays private.</p>
        {error && <p className="search-error">{error}</p>}
        <button className="btn btn-primary btn-xl" onClick={save} disabled={busy}>
          {busy ? 'Saving…' : firstTime ? 'Create profile' : 'Save'}
        </button>
      </section>
      {!firstTime && (
        <section className="card pf-teach">
          <h3>Teaching</h3>
          {teach ? (
            <>
              {!teach.instructor.active && <p className="muted">Your instructor page is paused, so it doesn’t show on your profile.</p>}
              <div className="row2">
                <button className="btn btn-primary" onClick={() => nav('studio')}>
                  Instructor studio
                </button>
                <button className="btn btn-ghost outline" onClick={() => nav('teach')}>
                  Edit page
                </button>
              </div>
            </>
          ) : (
            <button className="teach-cta" onClick={() => nav('teach')}>
              <strong>Teach golf?</strong> Get paid for tips and swing reviews · Set up an instructor page ›
            </button>
          )}
        </section>
      )}
      {children}
    </div>
  );
}
