import { useCallback, useEffect, useRef, useState } from 'react';
import { listFeed } from '../../lib/social.js';
import { unreadCount } from '../../lib/messages.js';
import { FEED_FILTERS, filterPosts } from '../../lib/feedLayout.js';
import { Logo, PenLine } from '../ui.jsx';
import photoArt from '../../assets/art/photo.webp';
import FullFeed from './FullFeed.jsx';
import { FeedIcon } from './FeedIcons.jsx';
import { useStatusBar } from './useStatusBar.js';
import { useUnreadNotifications } from '../useUnreadNotifications.js';

// What the feed had loaded, so coming back from a post's comments or a
// golfer's profile reopens the same post instead of the top.
let saved = null; // { meId, mode, filter, posts, more }

// The feed: everyone's posts ("For you") or people you follow, one post a
// screen. The logo, new post, search, notifications and messages, the two
// tabs and the filter sit over the posts.
export default function Feed({ meId, nav, params = {} }) {
  const restore = params.at && saved?.meId === meId ? saved : null;
  const [mode, setMode] = useState(restore?.mode ?? 'all');
  const [filter, setFilter] = useState(restore?.filter ?? 'all');
  const [posts, setPosts] = useState(restore?.posts ?? null);
  const [more, setMore] = useState(restore?.more ?? true);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [unread, setUnread] = useState(0);
  const [filters, setFilters] = useState(false);
  const alerts = useUnreadNotifications(meId);
  const at = useRef(params.at ?? null);
  const skipFirst = useRef(!!restore);
  useStatusBar(true);

  // Unread conversations, for the badge on the messages button.
  useEffect(() => {
    const check = () =>
      unreadCount(meId)
        .then(setUnread)
        .catch(() => {});
    check();
    const t = setInterval(check, 30000);
    return () => clearInterval(t);
  }, [meId]);

  const load = useCallback(
    async (reset) => {
      setLoading(true);
      setError('');
      try {
        const before = reset ? null : posts?.at(-1)?.createdAt;
        const page = await listFeed({ meId, mode, before, limit: 10 });
        setPosts((prev) => (reset || !prev ? page : [...prev, ...page.filter((p) => !prev.some((q) => q.id === p.id))]));
        setMore(page.length === 10);
      } catch (e) {
        setError(e.message);
        if (reset) setPosts([]);
      } finally {
        setLoading(false);
      }
    },
    [meId, mode, posts],
  );

  useEffect(() => {
    if (skipFirst.current) {
      skipFirst.current = false;
      return;
    }
    setPosts(null);
    at.current = null;
    load(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload when the tab changes
  }, [mode, meId]);

  useEffect(() => {
    if (posts) saved = { meId, mode, filter, posts, more };
  }, [meId, mode, filter, posts, more]);

  const shown = filterPosts(posts, filter);

  // Near the end (or a filter that leaves too few): load the next page.
  const onActive = (i, post) => {
    if (post) at.current = post.id;
    if (more && !loading && posts && i >= shown.length - 3) load(false);
  };
  useEffect(() => {
    if (shown && shown.length < 3 && more && !loading && posts?.length) load(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- when the filtered list changes
  }, [shown?.length, more]);

  // Going to a post's comments or a profile remembers the post on screen.
  const go = (name, p) => nav(name, p, { at: at.current });

  const top = (
    <header className="ff-top">
      <div className="ff-bar">
        <Logo className="ff-logo" />
        <div className="ff-icons">
          <button className="ff-top-btn" onClick={() => nav('new')} aria-label="New post">
            <FeedIcon name="plus" size={27} stroke={2} />
          </button>
          <button className="ff-top-btn" onClick={() => go('search')} aria-label="Search golfers, courses, posts">
            <FeedIcon name="search" size={26} stroke={2} />
          </button>
          <button className="ff-top-btn" onClick={() => go('activity')} aria-label={alerts ? `Notifications, ${alerts} new` : 'Notifications'}>
            <FeedIcon name="bell" size={26} stroke={2} />
            {alerts > 0 && <span className="inbox-badge">{alerts > 9 ? '9+' : alerts}</span>}
          </button>
          <button className="ff-top-btn" onClick={() => go('inbox')} aria-label={unread ? `Messages, ${unread} unread` : 'Messages'}>
            <FeedIcon name="send" size={26} stroke={2} />
            {unread > 0 && <span className="inbox-badge">{unread > 9 ? '9+' : unread}</span>}
          </button>
        </div>
      </div>
      <div className="ff-tabs-row">
        <div className="ff-tabs" role="tablist" aria-label="Feed">
          {[
            ['all', 'For you'],
            ['following', 'Following'],
          ].map(([k, label]) => (
            <button key={k} role="tab" aria-selected={mode === k} className={mode === k ? 'on' : ''} onClick={() => setMode(k)}>
              <span>
                {label}
                {mode === k && <PenLine className="ff-underline" />}
              </span>
            </button>
          ))}
        </div>
        <button className={`ff-top-btn ${filter !== 'all' ? 'filtered' : ''}`} onClick={() => setFilters(true)} aria-label="Filter posts">
          <FeedIcon name="sliders" size={26} stroke={2} />
        </button>
      </div>
    </header>
  );

  const empty = posts && shown.length === 0 && !loading;

  return (
    <div className="screen feed-screen ff-screen">
      {posts === null || empty || error ? (
        <div className="ff ff-empty-wrap">
          <div className="ff-shade-top" aria-hidden="true" />
          {top}
          <div className="ff-empty">
            {posts === null && !error ? (
              <p>Loading…</p>
            ) : error && !shown?.length ? (
              <>
                <p>{error}</p>
                <button className="btn ff-empty-btn" onClick={() => load(true)}>
                  Try again
                </button>
              </>
            ) : (
              <>
                {filter === 'all' && <img className="ff-empty-art" src={photoArt} alt="" />}
                <h3>
                  {filter !== 'all'
                    ? `No ${filter === 'video' ? 'videos' : 'photos'} here yet`
                    : mode === 'following'
                      ? 'Nothing from people you follow yet'
                      : 'No posts yet'}
                </h3>
                <p>
                  {filter !== 'all'
                    ? 'Try Everything in the filter.'
                    : mode === 'following'
                      ? 'Follow golfers from their profiles, or check For you.'
                      : 'Be the first: share a photo or video from your round.'}
                </p>
                <button className="btn ff-empty-btn" onClick={() => (filter !== 'all' ? setFilter('all') : nav('new'))}>
                  {filter !== 'all' ? 'Show everything' : 'Share a post'}
                </button>
              </>
            )}
          </div>
        </div>
      ) : (
        <FullFeed
          key={`${mode}:${filter}`}
          posts={shown}
          startId={at.current}
          meId={meId}
          nav={go}
          top={top}
          onActive={onActive}
          onDeleted={(id) => setPosts((ps) => ps.filter((x) => x.id !== id))}
        />
      )}
      {filters && (
        <div className="sheet-backdrop" onClick={() => setFilters(false)}>
          <div className="sheet post-menu" role="dialog" aria-modal="true" aria-label="Show in the feed" onClick={(e) => e.stopPropagation()}>
            {FEED_FILTERS.map(([k, label]) => (
              <button
                key={k}
                className={filter === k ? 'chosen' : ''}
                aria-pressed={filter === k}
                onClick={() => {
                  setFilter(k);
                  at.current = null;
                  setFilters(false);
                }}
              >
                {label}
                {filter === k ? ' ✓' : ''}
              </button>
            ))}
            <button onClick={() => setFilters(false)}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}
