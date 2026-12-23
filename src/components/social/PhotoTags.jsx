import { useLayoutEffect, useRef, useState } from 'react';
import { tagSpot } from '../../lib/feedLayout.js';
import { removeMyPhotoTag } from '../../lib/social.js';

// The names over a photo, where the people are. Tapping one opens their
// profile; tapping yourself offers to take your tag off.
export default function PhotoTags({ post, index, fit = 'contain', size, pad, meId, nav }) {
  const m = post.media[index];
  const el = useRef(null);
  const [box, setBox] = useState(null);
  const [gone, setGone] = useState(false);
  const [error, setError] = useState('');

  useLayoutEffect(() => {
    const measure = () => el.current && setBox([el.current.clientWidth, el.current.clientHeight]);
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  async function tap(e, t) {
    e.stopPropagation();
    if (t.userId !== meId) return nav('user', { userId: t.userId });
    if (!confirm('Take your tag off this photo?')) return;
    try {
      await removeMyPhotoTag(post.id, m.position, meId);
      m.tags = m.tags.filter((x) => x.userId !== meId);
      setGone(true);
    } catch (err) {
      setError(err.message);
    }
  }

  const dims = { width: size?.[0] ?? m.width, height: size?.[1] ?? m.height };
  return (
    <div className="pt-layer" ref={el}>
      {box &&
        m.tags
          .filter((t) => !gone || t.userId !== meId)
          .map((t) => {
            const at = tagSpot(t, dims, box[0], box[1], fit, pad);
            return (
              <button key={t.userId} className="pt-tag" style={at} onClick={(e) => tap(e, t)}>
                {t.name}
              </button>
            );
          })}
      {error && <span className="pt-tag">{error}</span>}
    </div>
  );
}
