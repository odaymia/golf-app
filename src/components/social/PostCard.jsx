import { Icon } from '../ui.jsx';
import { CommentIcon, LikeIcon, SaveIcon, SendIcon } from './PostIcons.jsx';
import { useRef, useState } from 'react';
import { usePostActions } from './usePostActions.js';
import { countLabel, timeAgoLong } from '../../lib/socialFormat.js';
import { captionStart } from '../../lib/mentions.js';
import Avatar from './Avatar.jsx';
import { MentionText } from './Mentions.jsx';
import PhotoTags from './PhotoTags.jsx';
import FeedVideo from './FeedVideo.jsx';
import { FeedIcon } from './FeedIcons.jsx';
import ShareSheet from './ShareSheet.jsx';
import FolderSheet from './FolderSheet.jsx';
import { toggleSound } from './feedSound.js';

// Tallest and widest shapes a post box takes (width / height); media
// outside that range is fitted inside without cropping.
const TALLEST = 9 / 16;
const WIDEST = 1.91;
// Captions longer than this start folded, with "more".
const SHORT_CAPTION = 110;

// One post, edge to edge: header (avatar, name, course, ⋯), full-width
// photos/videos (swipe), action row (like, comment, share; save on the
// right), then likes, caption, comments link and time.
export default function PostCard({ post, meId, nav, onChanged, onDeleted }) {
  const a = usePostActions(post, meId, { onChanged, onDeleted });
  const { liked, likes, saved, toast, setToast, error, toggleLike, toggleSave, remove, block, report, mine } = a;
  const menu = a.sheet === 'menu';
  const setMenu = (on) => a.setSheet(on ? 'menu' : null);
  const sheet = a.sheet === 'menu' ? null : a.sheet;
  const setSheet = a.setSheet;
  const [slide, setSlide] = useState(0);
  const [burst, setBurst] = useState(0); // double-tap heart, keyed to replay
  const [open, setOpen] = useState(false); // long caption unfolded
  const [showTags, setShowTags] = useState(false);
  const track = useRef(null);
  const lastTap = useRef(0);
  // The box takes the first item's shape: from upload, or measured on load.
  const first = post.media[0];
  const [size, setSize] = useState(first?.width && first?.height ? [first.width, first.height] : null);
  const ratio = size ? Math.min(WIDEST, Math.max(TALLEST, size[0] / size[1])) : 4 / 5;

  // Tap a video for sound (on or off); double-tap anything to like it.
  // Sound flips on the first tap, inside the tap itself, because phones only
  // allow sound from a tap; a double tap flips it back.
  function onMediaTap(m) {
    const now = Date.now();
    const double = now - lastTap.current < 300;
    lastTap.current = double ? 0 : now;
    if (m.kind === 'video') toggleSound();
    if (double) {
      setBurst((n) => n + 1);
      toggleLike(true);
    }
  }

  return (
    <article className="post-card">
      <header className="post-head">
        <button className="post-author" onClick={() => nav('user', { userId: post.userId })}>
          <Avatar profile={post.author} size={34} />
          <span>
            <strong>{post.author.username || post.author.displayName}</strong>
            {post.course && (
              <span
                className="post-place"
                role="link"
                tabIndex={0}
                onClick={(e) => {
                  e.stopPropagation();
                  if (post.course.key) nav('course', { course: post.course });
                }}
              >
                {post.course.name}
              </span>
            )}
          </span>
        </button>
        <button className="post-more" onClick={() => setMenu(true)} aria-label="More">
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
            <circle cx="5" cy="12" r="1.7" fill="currentColor" />
            <circle cx="12" cy="12" r="1.7" fill="currentColor" />
            <circle cx="19" cy="12" r="1.7" fill="currentColor" />
          </svg>
        </button>
        {menu && (
          <div className="sheet-backdrop" onClick={() => setMenu(false)}>
            <div className="sheet post-menu" role="dialog" aria-modal="true" aria-label="Post options" onClick={(e) => e.stopPropagation()}>
              {mine ? (
                <button className="danger" onClick={remove}>
                  Delete post
                </button>
              ) : (
                <>
                  <button onClick={report}>Report post</button>
                  <button className="danger" onClick={block}>
                    Block {post.author.username ? `@${post.author.username}` : 'user'}
                  </button>
                </>
              )}
              <button onClick={() => setMenu(false)}>Cancel</button>
            </div>
          </div>
        )}
      </header>

      {post.locked && (
        <button className="post-locked" onClick={() => nav('user', { userId: post.userId })}>
          <span className="lock-icon" aria-hidden="true">
            <Icon name="lock" size={30} />
          </span>
          <strong>For subscribers</strong>
          <span>Subscribe to {post.author.username ? `@${post.author.username}` : 'this instructor'} to see this post</span>
        </button>
      )}
      {post.audience === 'subscribers' && !post.locked && <p className="subs-only-tag">Subscribers only</p>}
      {post.media.length > 0 && (
        <div className="post-media">
          <div className="media-track" ref={track} onScroll={(e) => setSlide(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}>
            {post.media.map((m, i) => (
              <div className="media-slide" key={i} onClick={() => onMediaTap(m)} style={{ aspectRatio: ratio }}>
                {m.kind === 'video' ? (
                  <FeedVideo src={m.url} poster={m.posterUrl} onSize={i === 0 && !size ? (w, h) => w && h && setSize([w, h]) : undefined} />
                ) : (
                  <img
                    src={m.url}
                    alt=""
                    loading="lazy"
                    onLoad={i === 0 && !size ? (e) => setSize([e.currentTarget.naturalWidth, e.currentTarget.naturalHeight]) : undefined}
                  />
                )}
                {showTags && m.tags?.length > 0 && <PhotoTags post={post} index={i} meId={meId} nav={nav} />}
              </div>
            ))}
          </div>
          {post.media[slide]?.tags?.length > 0 && (
            <button className="pt-toggle" onClick={() => setShowTags((s) => !s)} aria-pressed={showTags} aria-label={showTags ? 'Hide who’s in this photo' : 'See who’s in this photo'}>
              <FeedIcon name="people" size={17} stroke={2.1} />
            </button>
          )}
          {post.media.length > 1 && (
            <span className="media-count" aria-hidden="true">
              {slide + 1}/{post.media.length}
            </span>
          )}
          {burst > 0 && (
            <svg key={burst} className="like-burst" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 20s-7-4.4-9.2-8.6C1.3 8.4 3 5 6.4 5c2 0 3.3 1.1 4.1 2.3h3C14.3 6.1 15.6 5 17.6 5 21 5 22.7 8.4 21.2 11.4 19 15.6 12 20 12 20z" />
            </svg>
          )}
        </div>
      )}

      <div className="post-actions">
        {post.media.length > 1 && (
          <div className="media-dots" aria-hidden="true">
            {post.media.map((_, i) => (
              <span key={i} className={i === slide ? 'on' : ''} />
            ))}
          </div>
        )}
        <button className={`like-btn ${liked ? 'on' : ''}`} onClick={() => toggleLike()} aria-pressed={liked} aria-label={liked ? 'Unlike' : 'Like'}>
          <LikeIcon on={liked} />
        </button>
        <button className="comment-btn" onClick={() => nav('post', { postId: post.id })} aria-label="Comments">
          <CommentIcon />
        </button>
        <button className="share-btn" onClick={() => setSheet('share')} aria-label="Share">
          <SendIcon />
        </button>
        <button className={`save-btn ${saved ? 'on' : ''}`} onClick={toggleSave} aria-pressed={saved} aria-label={saved ? 'Unsave' : 'Save'}>
          <SaveIcon on={saved} />
        </button>
      </div>
      {toast && (
        <div className="save-toast">
          <span>Saved</span>
          <button
            className="link"
            onClick={() => {
              setToast(false);
              setSheet('folders');
            }}
          >
            Add to folder ›
          </button>
        </div>
      )}
      {sheet === 'share' && <ShareSheet post={post} meId={meId} onClose={() => setSheet(null)} />}
      {sheet === 'folders' && <FolderSheet post={post} meId={meId} onClose={() => setSheet(null)} />}
      <div className="post-body">
        {likes > 0 && (!post.hideLikes || mine) && <p className="post-likes">{countLabel(likes, 'like')}</p>}
        {post.hideLikes && !mine && liked && <p className="post-likes">You liked this</p>}
        {post.caption && (
          <p className="post-caption">
            <button className="caption-name" onClick={() => nav('user', { userId: post.userId })}>
              {post.author.username || post.author.displayName}
            </button>{' '}
            {open || post.caption.length <= SHORT_CAPTION ? (
              <MentionText text={post.caption} nav={nav} />
            ) : (
              <>
                <MentionText text={captionStart(post.caption, SHORT_CAPTION - 10)} nav={nav} />…{' '}
                <button className="caption-more" onClick={() => setOpen(true)}>
                  more
                </button>
              </>
            )}
          </p>
        )}
        {post.commentCount > 0 && (
          <button className="post-comments" onClick={() => nav('post', { postId: post.id })}>
            {post.commentCount === 1 ? 'View 1 comment' : `View all ${post.commentCount} comments`}
          </button>
        )}
        <p className="post-time">{timeAgoLong(post.createdAt)}</p>
        {error && <p className="search-error">{error}</p>}
      </div>
    </article>
  );
}
