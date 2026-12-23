import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { captionStart } from '../../lib/mentions.js';
import Avatar from './Avatar.jsx';
import { MentionText } from './Mentions.jsx';
import PhotoTags from './PhotoTags.jsx';
import ShareSheet from './ShareSheet.jsx';
import FolderSheet from './FolderSheet.jsx';
import MediaViewer from './MediaViewer.jsx';
import { FeedIcon } from './FeedIcons.jsx';
import { setSound, toggleSound, useSound } from './feedSound.js';
import { usePostActions } from './usePostActions.js';
import { compactCount } from '../../lib/socialFormat.js';
import { containHeight, mediaFit, nearby, progressOf, shortAgo, stripColor } from '../../lib/feedLayout.js';

// Posts one screen each, edge to edge above the bottom menu; swipe up and
// down to snap from post to post. `top` is drawn over the posts (the Feed's
// logo, icons and tabs, or a Back button). Used by the Feed and by a
// profile's / course's / saved grid (opened at the tapped post).
//   onActive(index): the post on screen changed (Feed loads more near the end)
export default function FullFeed({ posts, startId, meId, nav, top, onActive, onDeleted, footer }) {
  const root = useRef(null);
  const scroller = useRef(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const startIndex = Math.max(
    0,
    posts.findIndex((p) => p.id === startId),
  );
  const [active, setActive] = useState(startIndex);
  const activeRef = useRef(startIndex);
  const [visible, setVisible] = useState(() => document.visibilityState !== 'hidden');

  // Sit right on top of the bottom menu, whatever its height (safe area,
  // bigger text, Android) — measured, so it's counted once.
  useLayoutEffect(() => {
    const el = root.current;
    const bar = document.querySelector('.bottom-nav');
    const set = () => el?.style.setProperty('--ff-bottom', `${bar && bar.getClientRects().length ? bar.offsetHeight : 0}px`);
    set();
    if (!bar || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(set);
    ro.observe(bar);
    return () => ro.disconnect();
  }, []);

  // The size of one post (the visible screen above the menu).
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return undefined;
    const set = () => setBox((b) => (b.w === el.clientWidth && b.h === el.clientHeight ? b : { w: el.clientWidth, h: el.clientHeight }));
    set();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Open at the start post; keep the same post on screen when the size
  // changes (turning the phone, the browser bar showing or hiding).
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && box.h) el.scrollTop = activeRef.current * box.h;
  }, [box.h]);

  const onScroll = useCallback(() => {
    const el = scroller.current;
    if (!el || !el.clientHeight) return;
    const i = Math.max(0, Math.min(posts.length - 1, Math.round(el.scrollTop / el.clientHeight)));
    if (i !== activeRef.current) {
      activeRef.current = i;
      setActive(i);
    }
  }, [posts.length]);

  useEffect(() => {
    onActive?.(active, posts[active]);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the post on screen changes
  }, [active, posts.length]);

  // The app going to the background pauses the video.
  useEffect(() => {
    const on = () => setVisible(document.visibilityState !== 'hidden');
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);

  return (
    <div className="ff" ref={root}>
      <div className="ff-scroll" ref={scroller} onScroll={onScroll}>
        {posts.map((p, i) => (
          <FullPost
            key={p.id}
            post={p}
            box={box}
            active={i === active && visible}
            near={nearby(i, active)}
            render={nearby(i, active, 4)}
            meId={meId}
            nav={nav}
            onDeleted={onDeleted}
          />
        ))}
        {footer}
      </div>
      <div className="ff-shade-top" aria-hidden="true" />
      {top}
    </div>
  );
}

// Where each video was, so coming back to a post (from its comments or a
// profile) carries on from the same spot. Per app session.
const videoTimes = new Map();

// Each photo's top and bottom colors, for the space around a picture that
// can't fill the screen. Read from a small copy; null when the server
// doesn't allow it (then the dark green shows).
const edgeCache = new Map();
function edgeColors(url) {
  if (!url) return Promise.resolve(null);
  if (!edgeCache.has(url)) {
    edgeCache.set(
      url,
      new Promise((resolve) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.decoding = 'async';
        img.onload = () => {
          try {
            const c = document.createElement('canvas');
            c.width = 24;
            c.height = 24;
            const g = c.getContext('2d', { willReadFrequently: true });
            g.drawImage(img, 0, 0, 24, 24);
            resolve({
              top: stripColor(g.getImageData(0, 0, 24, 3).data),
              bottom: stripColor(g.getImageData(0, 21, 24, 3).data),
            });
          } catch {
            resolve(null);
          }
        };
        img.onerror = () => resolve(null);
        img.src = url;
      }),
    );
  }
  return edgeCache.get(url);
}

const SHORT_CAPTION = 90;

// One full-screen post: media, the author and caption near the bottom, the
// action row (like, comment, share · expand, sound, save) and a video's
// progress bar.
function FullPost({ post, box, active, near, render, meId, nav, onDeleted }) {
  const a = usePostActions(post, meId, { onDeleted });
  const [slide, setSlide] = useState(0);
  const [burst, setBurst] = useState(0);
  const [open, setOpen] = useState(false);
  const [viewer, setViewer] = useState(null); // { start, time }
  const [showTags, setShowTags] = useState(false); // who's in the photo
  const [paused, setPaused] = useState(false);
  const [progress, setProgress] = useState(0);
  const [colors, setColors] = useState({});
  const [sizes, setSizes] = useState(() => post.media.map((m) => (m.width && m.height ? [m.width, m.height] : null)));
  const videos = useRef({});
  const tapTimer = useRef(null);
  const lastTap = useRef(0);
  const sound = useSound();
  const cur = post.media[slide];
  const isVideo = cur?.kind === 'video' && !post.locked;
  const playing = active && !paused && !viewer;

  // Play the video on screen; pause the rest (and remember where they were).
  useEffect(() => {
    Object.entries(videos.current).forEach(([i, v]) => {
      if (!v) return;
      const key = `${post.id}:${i}`;
      if (playing && Number(i) === slide) {
        v.muted = !sound;
        v.play().catch(() => {
          // Sound needs a tap first on phones: carry on muted.
          if (!v.muted) {
            setSound(false);
            v.muted = true;
            v.play().catch(() => {});
          }
        });
      } else if (!v.paused) {
        v.pause();
        videoTimes.set(key, v.currentTime);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sound is applied below
  }, [playing, slide, near]);

  useEffect(() => {
    Object.values(videos.current).forEach((v) => v && (v.muted = !sound));
  }, [sound]);

  // Scrolled away: next time it starts playing again.
  useEffect(() => {
    if (!active) setPaused(false);
  }, [active]);

  useEffect(() => () => clearTimeout(tapTimer.current), []);

  // Colors around a picture that doesn't fill the screen.
  const fits = post.media.map((m, i) => mediaFit({ width: sizes[i]?.[0], height: sizes[i]?.[1], kind: m.kind }, box.w, box.h));
  useEffect(() => {
    if (!render || post.locked) return;
    post.media.forEach((m, i) => {
      if (fits[i] !== 'contain' || colors[i] !== undefined) return;
      edgeColors(m.kind === 'video' ? m.posterUrl : m.url).then((c) => setColors((all) => ({ ...all, [i]: c })));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fits follow sizes and box
  }, [render, sizes, box.w, box.h]);

  const measured = (i) => (w, h) => {
    if (w > 0 && h > 0 && !sizes[i]) setSizes((all) => all.map((s, j) => (j === i ? [w, h] : s)));
  };

  const tagged = !post.locked && cur?.tags?.length > 0;

  // One tap pauses / plays a video, or shows who's tagged in a photo; two
  // taps like the post.
  function onTap() {
    const now = Date.now();
    if (now - lastTap.current < 280) {
      clearTimeout(tapTimer.current);
      lastTap.current = 0;
      setBurst((n) => n + 1);
      a.toggleLike(true);
      return;
    }
    lastTap.current = now;
    if (!isVideo && !tagged) return;
    tapTimer.current = setTimeout(() => (isVideo ? setPaused((p) => !p) : setShowTags((s) => !s)), 260);
  }

  function soundTap() {
    // Inside the tap itself: phones only allow sound from a tap.
    const v = videos.current[slide];
    if (v) {
      v.muted = sound;
      if (!sound && v.paused && playing) v.play().catch(() => {});
    }
    toggleSound();
  }

  function seek(e) {
    const v = videos.current[slide];
    const bar = e.currentTarget.getBoundingClientRect();
    if (!v || !v.duration || !bar.width) return;
    const f = Math.min(1, Math.max(0, (e.clientX - bar.left) / bar.width));
    v.currentTime = f * v.duration;
    setProgress(f);
  }

  function expand() {
    const v = videos.current[slide];
    setViewer({ start: slide, time: v?.currentTime ?? 0 });
  }

  // Where the picture on screen sits, for the counter and the dots.
  const curFit = fits[slide];
  const curH = curFit === 'contain' && cur ? containHeight({ width: sizes[slide]?.[0], height: sizes[slide]?.[1] }, box.w, box.h) : box.h;
  const imgTop = curFit === 'contain' ? (box.h - curH) / 2 : 0;
  const c = colors[slide];
  const bg = c
    ? `linear-gradient(${c.top || '#102C24'} 0%, ${c.top || '#102C24'} 30%, ${c.bottom || '#0B1A15'} 70%, ${c.bottom || '#0B1A15'} 100%)`
    : undefined;
  const name = post.author.displayName || post.author.username || 'Golfer';
  const longCaption = post.caption.length > SHORT_CAPTION;

  return (
    <article
      className={`ff-post ${post.media.length ? '' : 'text-only'}`}
      style={{
        '--img-top': `${imgTop}px`,
        '--img-bottom': `${imgTop + curH}px`,
        background: bg,
      }}
    >
      {post.locked ? (
        <button className="ff-locked" onClick={() => nav('user', { userId: post.userId })}>
          <svg viewBox="0 0 24 24" width="34" height="34" aria-hidden="true">
            <path d="M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
          </svg>
          <strong>For subscribers</strong>
          <span>Subscribe to {post.author.username ? `@${post.author.username}` : 'this instructor'} to see this post</span>
        </button>
      ) : post.media.length > 0 ? (
        <div className="ff-media" onClick={onTap}>
          <div
            className={`ff-track ${post.media.length > 1 ? 'many' : ''}`}
            onScroll={(e) => {
              const i = Math.round(e.currentTarget.scrollLeft / Math.max(1, e.currentTarget.clientWidth));
              if (i !== slide) {
                setSlide(i);
                setProgress(0);
                setPaused(false);
              }
            }}
          >
            {post.media.map((m, i) => {
              const fit = fits[i];
              const h = fit === 'contain' ? containHeight({ width: sizes[i]?.[0], height: sizes[i]?.[1] }, box.w, box.h) : null;
              const style = fit === 'contain' ? { height: h, top: (box.h - h) / 2 } : undefined;
              const ci = colors[i];
              return (
                <div
                  className={`ff-slide ${fit}`}
                  key={i}
                  style={
                    ci && i !== slide
                      ? {
                          background: `linear-gradient(${ci.top} 0 30%, ${ci.bottom} 70% 100%)`,
                        }
                      : undefined
                  }
                >
                  {!render ? null : m.kind === 'video' && near ? (
                    <video
                      ref={(v) => (videos.current[i] = v)}
                      src={m.url}
                      poster={m.posterUrl ?? undefined}
                      style={style}
                      muted
                      loop
                      playsInline
                      preload={active && i === slide ? 'auto' : 'metadata'}
                      onLoadedMetadata={(e) => {
                        const v = e.currentTarget;
                        measured(i)(v.videoWidth, v.videoHeight);
                        const t = videoTimes.get(`${post.id}:${i}`);
                        if (t > 0 && t < v.duration) v.currentTime = t;
                      }}
                      onTimeUpdate={i === slide ? (e) => setProgress(progressOf(e.currentTarget.currentTime, e.currentTarget.duration)) : undefined}
                    />
                  ) : (
                    <img
                      src={m.kind === 'video' ? m.posterUrl : m.url}
                      alt=""
                      style={style}
                      decoding="async"
                      draggable="false"
                      onLoad={m.kind === 'video' ? undefined : (e) => measured(i)(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight)}
                    />
                  )}
                  {showTags && render && m.tags?.length > 0 && (
                    <PhotoTags post={post} index={i} fit={fit} size={sizes[i]} pad={{ top: 118, bottom: 250 }} meId={meId} nav={nav} />
                  )}
                </div>
              );
            })}
          </div>
          {isVideo && paused && active && (
            <span className="ff-play" aria-hidden="true">
              <FeedIcon name="play" size={34} />
            </span>
          )}
          {burst > 0 && (
            <svg key={burst} className="like-burst" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 20s-7-4.4-9.2-8.6C1.3 8.4 3 5 6.4 5c2 0 3.3 1.1 4.1 2.3h3C14.3 6.1 15.6 5 17.6 5 21 5 22.7 8.4 21.2 11.4 19 15.6 12 20 12 20z" />
            </svg>
          )}
        </div>
      ) : null}

      {post.media.length > 1 && !post.locked && (
        <>
          <span className="ff-count" aria-label={`${slide + 1} of ${post.media.length}`}>
            {slide + 1} / {post.media.length}
          </span>
          <span className="ff-dots" aria-hidden="true">
            {post.media.map((_, i) => (
              <i key={i} className={i === slide ? 'on' : ''} />
            ))}
          </span>
        </>
      )}

      <div className="ff-shade-bottom" aria-hidden="true" />

      <div className="ff-info">
        {post.audience === 'subscribers' && !post.locked && <span className="ff-tag">Subscribers only</span>}
        <div className="ff-author">
          <button className="ff-who" onClick={() => nav('user', { userId: post.userId })}>
            <span className="ff-avatar">
              <Avatar profile={post.author} size={39} />
            </span>
            <span className="ff-names">
              <strong>{name}</strong>
              <span>
                {post.author.username ? `@${post.author.username} · ` : ''}
                <time dateTime={post.createdAt}>{shortAgo(post.createdAt)}</time>
              </span>
            </span>
          </button>
          <button className="ff-more" onClick={() => a.setSheet('menu')} aria-label="More">
            <FeedIcon name="more" size={26} />
          </button>
        </div>
        {post.caption && (
          <p className={`ff-caption ${open ? 'open' : ''}`} onClick={() => longCaption && setOpen((o) => !o)}>
            {open || !longCaption ? (
              <MentionText text={post.caption} nav={nav} />
            ) : (
              <>
                <MentionText text={captionStart(post.caption, SHORT_CAPTION - 8)} nav={nav} />… <span className="ff-caption-more">more</span>
              </>
            )}
          </p>
        )}
        {post.course && (
          <button className="ff-course" onClick={() => post.course.key && nav('course', { course: post.course })} disabled={!post.course.key}>
            <FeedIcon name="pin" size={15} stroke={2} />
            {post.course.name}
          </button>
        )}
        <div className="ff-actions">
          <button
            className={`ff-act ${a.liked ? 'on' : ''}`}
            onClick={() => a.toggleLike()}
            aria-pressed={a.liked}
            aria-label={a.liked ? 'Unlike' : 'Like'}
          >
            <FeedIcon name="heart" size={25} filled={a.liked} />
            {a.showLikes && a.likes > 0 && <span>{compactCount(a.likes)}</span>}
          </button>
          <button
            className="ff-act"
            onClick={() => nav('post', { postId: post.id })}
            aria-label={`Comments${post.commentCount ? `, ${post.commentCount}` : ''}`}
          >
            <FeedIcon name="comment" size={25} />
            {post.commentCount > 0 && <span>{compactCount(post.commentCount)}</span>}
          </button>
          <button className="ff-act" onClick={() => a.setSheet('share')} aria-label="Share">
            <FeedIcon name="send" size={25} />
          </button>
          <span className="ff-gap" />
          {post.media.length > 0 && !post.locked && (
            <button className="ff-icon" onClick={expand} aria-label="Show the whole photo or video">
              <FeedIcon name="expand" size={25} />
            </button>
          )}
          {tagged && (
            <button
              className={`ff-icon ${showTags ? 'on' : ''}`}
              onClick={() => setShowTags((s) => !s)}
              aria-pressed={showTags}
              aria-label={showTags ? 'Hide who’s in this photo' : 'See who’s in this photo'}
            >
              <FeedIcon name="people" size={25} />
            </button>
          )}
          {isVideo && (
            <button className="ff-icon" onClick={soundTap} aria-label={sound ? 'Turn sound off' : 'Turn sound on'} aria-pressed={sound}>
              <FeedIcon name={sound ? 'sound' : 'muted'} size={25} />
            </button>
          )}
          <button className={`ff-icon ${a.saved ? 'on' : ''}`} onClick={a.toggleSave} aria-pressed={a.saved} aria-label={a.saved ? 'Unsave' : 'Save'}>
            <FeedIcon name="bookmark" size={25} filled={a.saved} />
          </button>
        </div>
        <div className="ff-progress-row">
          {isVideo && (
            <div
              className="ff-progress"
              role="slider"
              aria-label="Video position"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(progress * 100)}
              tabIndex={0}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture?.(e.pointerId);
                seek(e);
              }}
              onPointerMove={(e) => e.buttons && seek(e)}
            >
              <span className="ff-progress-track">
                <span className="ff-progress-fill" style={{ width: `${progress * 100}%` }} />
                <span className="ff-progress-knob" style={{ left: `${progress * 100}%` }} />
              </span>
            </div>
          )}
        </div>
        {a.toast && (
          <div className="ff-toast">
            <span>Saved</span>
            <button
              className="link"
              onClick={() => {
                a.setToast(false);
                a.setSheet('folders');
              }}
            >
              Add to folder ›
            </button>
          </div>
        )}
        {a.error && (
          <p className="ff-toast ff-error" role="alert" onClick={() => a.setError('')}>
            {a.error}
          </p>
        )}
      </div>

      {a.sheet &&
        createPortal(
          <>
            {a.sheet === 'menu' && (
              <div className="sheet-backdrop" onClick={() => a.setSheet(null)}>
                <div className="sheet post-menu" role="dialog" aria-modal="true" aria-label="Post options" onClick={(e) => e.stopPropagation()}>
                  {a.mine ? (
                    <button className="danger" onClick={a.remove}>
                      Delete post
                    </button>
                  ) : (
                    <>
                      <button onClick={a.report}>Report post</button>
                      <button className="danger" onClick={a.block}>
                        Block {post.author.username ? `@${post.author.username}` : 'user'}
                      </button>
                    </>
                  )}
                  <button onClick={() => a.setSheet(null)}>Cancel</button>
                </div>
              </div>
            )}
            {a.sheet === 'share' && <ShareSheet post={post} meId={meId} onClose={() => a.setSheet(null)} />}
            {a.sheet === 'folders' && <FolderSheet post={post} meId={meId} onClose={() => a.setSheet(null)} />}
          </>,
          document.body,
        )}
      {viewer && <MediaViewer media={post.media} start={viewer.start} startTime={viewer.time} onClose={() => setViewer(null)} />}
    </article>
  );
}
