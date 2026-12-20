import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import flagCover from '../../assets/cover/flag-cover.png';
import { COVER_STYLES, DEFAULT_CROP, MAX_ZOOM, cleanCrop, coverOf, dragCrop, zoomCrop } from '../../lib/feedLayout.js';
import { discardCover, mediaUrl, saveCover, uploadCover } from '../../lib/social.js';
import { FeedIcon } from './FeedIcons.jsx';
import { useStatusBar } from './useStatusBar.js';

// The picture behind a profile's top bar: a photo (placed by its saved
// focal point and zoom), a Scribble background, or the default flag cover.
export function CoverArt({ cover, src }) {
  if (cover.kind === 'photo') {
    const c = cleanCrop(cover.crop);
    return (
      <span className="pf-cover-art photo" aria-hidden="true">
        <img
          src={src ?? mediaUrl(cover.path)}
          alt=""
          draggable="false"
          style={{
            objectPosition: `${c.x}% ${c.y}%`,
            transform: `scale(${c.zoom})`,
            transformOrigin: `${c.x}% ${c.y}%`,
          }}
        />
      </span>
    );
  }
  return (
    <span className={`pf-cover-art style-${cover.style}`} aria-hidden="true">
      {cover.style === 'flag' && <img src={flagCover} alt="" draggable="false" />}
    </span>
  );
}

// The camera button's sheet: upload, take a photo, a Scribble background,
// reposition, restore the default. Opens the editor to preview first.
export function CoverSheet({ profile, onClose, onEdit, onRestore }) {
  const library = useRef(null);
  const camera = useRef(null);
  const cover = coverOf(profile);
  const pick = (file) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) return alert('Pick a photo for your cover.');
    onEdit({ mode: 'photo', file, crop: DEFAULT_CROP });
  };
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet post-menu pf-sheet" role="dialog" aria-modal="true" aria-label="Cover photo" onClick={(e) => e.stopPropagation()}>
        <input ref={library} type="file" accept="image/*" hidden onChange={(e) => pick(e.target.files[0])} />
        <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => pick(e.target.files[0])} />
        <button onClick={() => library.current.click()}>
          <FeedIcon name="image" size={22} /> Upload from photo library
        </button>
        <button onClick={() => camera.current.click()}>
          <FeedIcon name="camera" size={22} /> Take a photo
        </button>
        <button
          onClick={() =>
            onEdit({
              mode: 'style',
              style: cover.kind === 'style' ? cover.style : 'flag',
            })
          }
        >
          <FeedIcon name="palette" size={22} /> Choose a Scribble background
        </button>
        {cover.kind === 'photo' && (
          <button onClick={() => onEdit({ mode: 'move', crop: cover.crop })}>
            <FeedIcon name="move" size={22} /> Reposition current photo
          </button>
        )}
        {!(cover.kind === 'style' && cover.style === 'flag') && (
          <button onClick={onRestore}>
            <FeedIcon name="undo" size={22} /> Restore default cover
          </button>
        )}
        <button onClick={onClose}>Cancel</button>
      </div>
    </div>
  );
}

// Preview before saving. A photo: drag to move, pinch (or the slider) to
// zoom. A background: tap one. Cancel keeps the old cover; a failed save
// keeps it too (and removes the half-saved photo).
export function CoverEditor({ meId, profile, edit, onClose, onSaved }) {
  const [crop, setCrop] = useState(() => cleanCrop(edit.crop));
  const [style, setStyle] = useState(edit.style ?? 'flag');
  const [src, setSrc] = useState(edit.mode === 'move' ? mediaUrl(profile.coverPath) : null);
  const [ratio, setRatio] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const box = useRef(null);
  const pts = useRef(new Map());
  const pinch = useRef(null);
  useStatusBar(true);

  useEffect(() => {
    if (edit.mode !== 'photo') return undefined;
    const url = URL.createObjectURL(edit.file);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [edit]);

  const photo = edit.mode !== 'style';
  const size = () => [box.current?.clientWidth ?? 0, box.current?.clientHeight ?? 0];

  function down(e) {
    if (!photo) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.current.size === 2) {
      const [a, b] = [...pts.current.values()];
      pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), crop };
    }
  }
  function move(e) {
    const prev = pts.current.get(e.pointerId);
    if (!prev) return;
    const cur = { x: e.clientX, y: e.clientY };
    pts.current.set(e.pointerId, cur);
    if (pts.current.size === 2 && pinch.current) {
      const [a, b] = [...pts.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      setCrop(zoomCrop(pinch.current.crop, d / pinch.current.d));
    } else if (pts.current.size === 1) {
      const [w, h] = size();
      setCrop((c) => dragCrop(c, cur.x - prev.x, cur.y - prev.y, w, h, ratio));
    }
  }
  function up(e) {
    pts.current.delete(e.pointerId);
    if (pts.current.size < 2) pinch.current = null;
  }

  async function save() {
    setBusy(true);
    setError('');
    let uploaded = null;
    try {
      let saved;
      if (edit.mode === 'photo') {
        uploaded = (await uploadCover(meId, edit.file)).path;
        saved = await saveCover(meId, { path: uploaded, crop }, profile.coverPath);
      } else if (edit.mode === 'move') {
        saved = await saveCover(meId, { path: profile.coverPath, crop });
      } else {
        saved = await saveCover(meId, { style }, profile.coverPath);
      }
      onSaved(saved);
    } catch (e) {
      if (uploaded) discardCover(meId, uploaded);
      setError(e.message);
      setBusy(false);
    }
  }

  const preview = photo ? { kind: 'photo', path: profile.coverPath, crop } : { kind: 'style', style };

  return createPortal(
    <div className="cv-edit" role="dialog" aria-modal="true" aria-label="Edit cover">
      <div className="cv-bar">
        <button className="cv-text-btn hd-back" onClick={onClose} disabled={busy}>
          Cancel
        </button>
        <h2>{photo ? 'Move and zoom' : 'Scribble backgrounds'}</h2>
        <button className="cv-text-btn cv-save" onClick={save} disabled={busy || (photo && !src)}>
          {busy ? 'Saving…' : 'Save'}
        </button>
      </div>
      <div className="cv-stage">
        <div
          ref={box}
          className={`cv-frame ${photo ? 'movable' : ''}`}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          onWheel={(e) => photo && setCrop((c) => zoomCrop(c, 1 - e.deltaY / 400))}
        >
          {photo && src ? <CoverArt cover={preview} src={src} /> : !photo && <CoverArt cover={preview} />}
          {photo && src && (
            <img className="cv-probe" src={src} alt="" onLoad={(e) => setRatio(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)} />
          )}
          <span className="pf-cover-shade" aria-hidden="true" />
          <span className="cv-photo-ghost" aria-hidden="true" />
        </div>
        {photo ? (
          <>
            <p className="cv-hint">Drag to move · Pinch to zoom</p>
            <label className="cv-zoom">
              <span>Zoom</span>
              <input
                type="range"
                min="1"
                max={MAX_ZOOM}
                step="0.01"
                value={crop.zoom}
                onChange={(e) => setCrop((c) => ({ ...c, zoom: Number(e.target.value) }))}
              />
            </label>
          </>
        ) : (
          <div className="cv-styles" role="radiogroup" aria-label="Backgrounds">
            {COVER_STYLES.map(([k, label]) => (
              <button key={k} role="radio" aria-checked={style === k} className={style === k ? 'on' : ''} onClick={() => setStyle(k)}>
                <span className="cv-swatch">
                  <CoverArt cover={{ kind: 'style', style: k }} />
                </span>
                {label}
              </button>
            ))}
          </div>
        )}
        {error && (
          <p className="cv-error" role="alert">
            {error}
          </p>
        )}
      </div>
    </div>,
    document.body,
  );
}
