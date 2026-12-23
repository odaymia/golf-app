// Pure helpers for the full-screen feed and the profile cover (tested in
// feedLayout.test.js). No React, DOM or network here.

// How a photo or video sits in a full-screen post (boxW × boxH).
//   'cover'   fills the whole post (cropping a little at the edges);
//   'contain' fills the width, with color-matched space above and below.
// Vertical videos always fill (no black bars). Photos fill only when that
// crops at most `maxCrop` of the picture, so people at the edges of a 3:4
// or square photo aren't cut off. Landscape videos keep their whole frame.
export const PHOTO_MAX_CROP = 0.15;
export function mediaFit({ width, height, kind }, boxW, boxH, maxCrop = PHOTO_MAX_CROP) {
  if (!(width > 0) || !(height > 0) || !(boxW > 0) || !(boxH > 0)) return kind === 'video' ? 'cover' : 'contain';
  const media = width / height;
  const box = boxW / boxH;
  if (kind === 'video') return width <= height * 1.05 ? 'cover' : 'contain';
  return cropShare(media, box) <= maxCrop ? 'cover' : 'contain';
}

// Share of the picture (0-1) that object-fit: cover cuts off.
export function cropShare(media, box) {
  if (!(media > 0) || !(box > 0)) return 0;
  return media > box ? 1 - box / media : 1 - media / box;
}

// Height a 'contain' item takes in the box (fits the width, never taller).
export function containHeight({ width, height }, boxW, boxH) {
  if (!(width > 0) || !(height > 0)) return boxH;
  return Math.min(boxH, (boxW * height) / width);
}

// Where a tag (x, y from 0 to 1 across the whole picture) lands in the box it's
// drawn in, in px. pad keeps the name on screen and off what's drawn over it.
export function tagSpot({ x, y }, { width, height }, boxW, boxH, fit = 'contain', pad = {}) {
  const w0 = width > 0 ? width : boxW;
  const h0 = height > 0 ? height : boxH;
  const scale = fit === 'cover' ? Math.max(boxW / w0, boxH / h0) : Math.min(boxW / w0, boxH / h0);
  const keep = (v, lo, hi) => Math.min(Math.max(v, lo), Math.max(lo, hi));
  const side = Math.min(70, boxW / 2);
  return {
    left: Math.round(keep((boxW - w0 * scale) / 2 + x * w0 * scale, side, boxW - side)),
    top: Math.round(keep((boxH - h0 * scale) / 2 + y * h0 * scale, pad.top ?? 6, boxH - (pad.bottom ?? 54))),
  };
}

// Average color of a strip of RGBA pixels, darkened so white text reads on
// it: returns "rgb(r g b)". data: Uint8ClampedArray-like.
export function stripColor(data, darken = 0.55) {
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (let i = 0; i + 3 < data.length; i += 4) {
    if (data[i + 3] < 8) continue;
    r += data[i];
    g += data[i + 1];
    b += data[i + 2];
    n += 1;
  }
  if (!n) return null;
  const k = 1 - darken;
  const c = (v) => Math.round((v / n) * k);
  return `rgb(${c(r)} ${c(g)} ${c(b)})`;
}

// Short "2h" time under the author's name ("now" for under a minute).
export function shortAgo(iso, now = Date.now()) {
  const t = new Date(iso).getTime();
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 60) return 'now';
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d}d`;
  if (d < 35) return `${Math.floor(d / 7)}w`;
  const date = new Date(t);
  const sameYear = date.getFullYear() === new Date(now).getFullYear();
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
}

// Feed filter (the sliders button): which posts show.
export const FEED_FILTERS = [
  ['all', 'Everything'],
  ['video', 'Videos'],
  ['photo', 'Photos'],
];
export function filterPosts(posts, filter) {
  if (!posts || filter === 'all' || !filter) return posts;
  return posts.filter((p) => p.media.some((m) => m.kind === filter));
}

// Posts near the one on screen get their media loaded (videos only for the
// one on screen and the next two); the rest keep a light placeholder.
export function nearby(i, active, ahead = 2) {
  return i >= active - 1 && i <= active + ahead;
}

// Video progress (0-1) from the time and length; 0 when unknown.
export function progressOf(time, duration) {
  if (!(duration > 0) || !(time >= 0)) return 0;
  return Math.min(1, time / duration);
}

// --- Profile cover ---------------------------------------------------------

// Scribble backgrounds a golfer can pick instead of a photo.
export const COVER_STYLES = [
  ['flag', 'Flag'],
  ['forest', 'Forest'],
  ['pine', 'Pine'],
];
export const DEFAULT_CROP = { x: 50, y: 50, zoom: 1 };
export const MAX_ZOOM = 4;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// A saved crop, made safe: focal point 0-100 %, zoom 1-4.
export function cleanCrop(crop) {
  const n = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
  return {
    x: clamp(n(crop?.x, 50), 0, 100),
    y: clamp(n(crop?.y, 50), 0, 100),
    zoom: clamp(n(crop?.zoom, 1), 1, MAX_ZOOM),
  };
}

// Dragging the cover by (dx, dy) px in a box boxW × boxH: moves the focal
// point the other way, by how far the picture overflows the box. imgRatio =
// the photo's width / height.
export function dragCrop(crop, dx, dy, boxW, boxH, imgRatio) {
  const c = cleanCrop(crop);
  if (!(boxW > 0) || !(boxH > 0) || !(imgRatio > 0)) return c;
  // Size of the photo once it covers the box, times the zoom.
  const coverW = Math.max(boxW, boxH * imgRatio) * c.zoom;
  const coverH = Math.max(boxH, boxW / imgRatio) * c.zoom;
  const overX = coverW - boxW;
  const overY = coverH - boxH;
  return {
    ...c,
    x: overX > 0 ? clamp(c.x - (dx / overX) * 100, 0, 100) : 50,
    y: overY > 0 ? clamp(c.y - (dy / overY) * 100, 0, 100) : 50,
  };
}

// Pinch: the zoom times how much the two fingers spread.
export function zoomCrop(crop, factor) {
  const c = cleanCrop(crop);
  return { ...c, zoom: clamp(c.zoom * (factor > 0 ? factor : 1), 1, MAX_ZOOM) };
}

// Which cover to draw: { kind: 'photo', path, crop } | { kind: 'style', style }.
export function coverOf(profile) {
  if (profile?.coverPath)
    return {
      kind: 'photo',
      path: profile.coverPath,
      crop: cleanCrop(profile.coverCrop),
    };
  const style = COVER_STYLES.some(([k]) => k === profile?.coverStyle) ? profile.coverStyle : 'flag';
  return { kind: 'style', style };
}

// --- Handicap badge --------------------------------------------------------

// What the profile shows for a golfer's index. index: number or null (from
// handicap_indexes(), which already leaves out ones that aren't shared).
//   { show: false }                         nothing (visitors, no index)
//   { show: true, value, verified, hidden } the badge; hidden = only the
//                                           owner sees it (sharing is off)
//   { show: true, add: true }               the owner has none yet
// Never 0 or a made-up value when there's no index.
export function handicapBadge({ index, mine, shared = true, verified = false }) {
  const has = typeof index === 'number' && Number.isFinite(index);
  if (!has) return mine ? { show: true, add: true } : { show: false };
  if (!mine && !shared) return { show: false };
  return {
    show: true,
    value: formatIndex(index),
    verified: !!verified,
    hidden: mine && !shared,
  };
}

// 6.9, 12.0, plus handicaps (stored negative) as +2.1.
export function formatIndex(index) {
  const v = Math.round(Number(index) * 10) / 10;
  return v < 0 ? `+${Math.abs(v).toFixed(1)}` : v.toFixed(1);
}

// A typed index: "6.9", "+2.1" (plus = negative), "54". Returns a number or
// an error message.
export function parseIndex(text) {
  const t = String(text ?? '')
    .trim()
    .replace(',', '.');
  if (!t) return { error: 'Type your index, like 12.4.' };
  const plus = t.startsWith('+');
  const n = Number(plus ? t.slice(1) : t);
  if (!Number.isFinite(n) || n < 0) return { error: 'Type a number, like 12.4 (or +2.1 for a plus).' };
  const v = Math.round((plus ? -n : n) * 10) / 10;
  if (v < -10 || v > 54) return { error: 'An index is between +10.0 and 54.0.' };
  return { value: v };
}
