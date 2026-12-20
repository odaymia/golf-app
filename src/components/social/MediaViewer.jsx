import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FeedIcon } from './FeedIcons.jsx';
import { useSound } from './feedSound.js';
import { useStatusBar } from './useStatusBar.js';

// The expand button: a post's photos and videos whole (nothing cropped) on
// black, swipe between them; photos pinch (or double-tap) to zoom and drag
// while zoomed; videos play with their own controls from where the feed was.
export default function MediaViewer({ media, start = 0, startTime = 0, onClose }) {
  const [index, setIndex] = useState(start);
  const track = useRef(null);
  useStatusBar(true, '#000000');

  useEffect(() => {
    const el = track.current;
    if (el) el.scrollLeft = start * el.clientWidth;
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [start, onClose]);

  return createPortal(
    <div className="mv" role="dialog" aria-modal="true" aria-label="Full photo or video">
      <div className="mv-track" ref={track} onScroll={(e) => setIndex(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}>
        {media.map((m, i) => (
          <div className="mv-slide" key={i}>
            {m.kind === 'video' ? (
              <ViewerVideo m={m} active={i === index} startTime={i === start ? startTime : 0} />
            ) : (
              <ZoomImage src={m.url} active={i === index} />
            )}
          </div>
        ))}
      </div>
      <button className="mv-close hd-back" onClick={onClose} aria-label="Close">
        <FeedIcon name="close" size={26} />
      </button>
      {media.length > 1 && (
        <span className="ff-count mv-count" aria-live="polite">
          {index + 1} / {media.length}
        </span>
      )}
    </div>,
    document.body,
  );
}

function ViewerVideo({ m, active, startTime }) {
  const ref = useRef(null);
  const sound = useSound();
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    if (active) {
      v.play().catch(() => {
        v.muted = true;
        v.play().catch(() => {});
      });
    } else v.pause();
  }, [active]);
  return (
    <video
      ref={ref}
      src={m.url}
      poster={m.posterUrl ?? undefined}
      playsInline
      loop
      controls
      muted={!sound}
      preload="auto"
      onLoadedMetadata={(e) => {
        if (startTime > 0) e.currentTarget.currentTime = startTime;
      }}
    />
  );
}

// Pinch / double-tap zoom with pointer events (two fingers on a phone; a
// double click on a computer). Panning is limited to the zoomed picture.
function ZoomImage({ src, active }) {
  const [t, setT] = useState({ s: 1, x: 0, y: 0 });
  const pts = useRef(new Map());
  const pinch = useRef(null);
  const lastTap = useRef(0);
  const box = useRef(null);

  useEffect(() => {
    if (!active) setT({ s: 1, x: 0, y: 0 });
  }, [active]);

  const clampPan = (s, x, y) => {
    const el = box.current;
    if (!el || s <= 1) return { s: Math.max(1, s), x: 0, y: 0 };
    const maxX = ((s - 1) * el.clientWidth) / 2;
    const maxY = ((s - 1) * el.clientHeight) / 2;
    return {
      s,
      x: Math.max(-maxX, Math.min(maxX, x)),
      y: Math.max(-maxY, Math.min(maxY, y)),
    };
  };

  function down(e) {
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.current.size === 2) {
      const [a, b] = [...pts.current.values()];
      pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), s: t.s };
    } else if (pts.current.size === 1) {
      const now = Date.now();
      if (now - lastTap.current < 280) {
        setT((p) => (p.s > 1 ? { s: 1, x: 0, y: 0 } : clampPan(2.5, 0, 0)));
        lastTap.current = 0;
      } else lastTap.current = now;
      pinch.current = null;
    }
    if (t.s > 1 || pts.current.size === 2) e.currentTarget.setPointerCapture?.(e.pointerId);
  }
  function move(e) {
    const prev = pts.current.get(e.pointerId);
    if (!prev) return;
    const cur = { x: e.clientX, y: e.clientY };
    pts.current.set(e.pointerId, cur);
    if (pts.current.size === 2 && pinch.current) {
      const [a, b] = [...pts.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const s = Math.min(5, Math.max(1, (pinch.current.s * d) / pinch.current.d));
      setT((p) => clampPan(s, p.x, p.y));
    } else if (pts.current.size === 1 && t.s > 1) {
      setT((p) => clampPan(p.s, p.x + cur.x - prev.x, p.y + cur.y - prev.y));
    }
  }
  function up(e) {
    pts.current.delete(e.pointerId);
    if (pts.current.size < 2) pinch.current = null;
  }

  return (
    <div
      ref={box}
      className={`mv-zoom ${t.s > 1 ? 'zoomed' : ''}`}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onWheel={(e) => {
        if (!e.ctrlKey) return; // trackpad pinch
        e.preventDefault();
        setT((p) => clampPan(Math.min(5, Math.max(1, p.s * (1 - e.deltaY / 200))), p.x, p.y));
      }}
    >
      <img src={src} alt="" draggable="false" style={{ transform: `translate(${t.x}px, ${t.y}px) scale(${t.s})` }} />
    </div>
  );
}
