// Pure helpers for posting photos and videos fast: when to shrink a video,
// resumable (TUS) upload pieces, retry waits, overall progress and running a
// few uploads at once. No network, DOM or React here (tested in upload.test.js).

// Feed videos are shrunk to this: 720p-ish (long side 1280 px) H.264 at about
// 3 Mbps. Sharp on a phone screen; a minute is ~23 MB instead of the 100+ MB
// an iPhone records in 4K.
export const VIDEO_LONG_SIDE = 1280;
export const VIDEO_BITRATE = 3_000_000; // bits per second
export const AUDIO_BITRATE = 128_000;

// Biggest video that can be picked when it'll be shrunk first (a few minutes
// of iPhone 4K). After shrinking it must still fit the 50 MB storage limit.
export const MAX_VIDEO_PICK_BYTES = 1024 * 1024 * 1024;

// Should this video be shrunk, and to what size? `width`/`height` are as
// shown (after the phone's rotation), `duration` in seconds, `size` in bytes.
// Shrinks only when it saves a good chunk: bigger than 720p, or recorded at a
// much higher bitrate than ours. Never makes it bigger.
export function videoPlan({ width, height, duration, size }, { longSide = VIDEO_LONG_SIDE, bitrate = VIDEO_BITRATE } = {}) {
  if (!(width > 0) || !(height > 0)) return { shrink: false };
  const scale = Math.min(1, longSide / Math.max(width, height));
  // Even numbers: H.264 encoders need them.
  const even = (n) => Math.max(2, 2 * Math.round(n / 2));
  const out = { width: even(width * scale), height: even(height * scale), bitrate };
  const sourceBitrate = duration > 0 && size > 0 ? (size * 8) / duration : Infinity;
  const tooBig = scale < 1;
  const tooHeavy = sourceBitrate > (bitrate + AUDIO_BITRATE) * 1.4;
  if (!tooBig && !tooHeavy) return { shrink: false };
  return { shrink: true, ...out };
}

// Rough size of the shrunk video, in bytes.
export function shrunkBytes(duration, bitrate = VIDEO_BITRATE) {
  return Math.round(((bitrate + AUDIO_BITRATE) * Math.max(0, duration || 0)) / 8);
}

// Supabase's resumable uploads take pieces of exactly 6 MB (the last can be
// smaller).
export const TUS_CHUNK = 6 * 1024 * 1024;

// Files at least this big go up in resumable pieces, so weak signal only
// re-sends the piece that failed. Smaller ones go up in one request.
export const RESUMABLE_FROM = TUS_CHUNK;

// [start, end) byte ranges for a file of `size` bytes.
export function chunkRanges(size, chunk = TUS_CHUNK) {
  const out = [];
  for (let start = 0; start < size; start += chunk) out.push([start, Math.min(size, start + chunk)]);
  return out;
}

function base64(text) {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

// TUS Upload-Metadata header: "key base64value,key base64value".
export function tusMetadata(meta) {
  return Object.entries(meta)
    .filter(([, v]) => v != null && v !== '')
    .map(([k, v]) => `${k} ${base64(String(v))}`)
    .join(',');
}

// Wait before retry number `attempt` (1, 2, …): 1 s, 2 s, 4 s, 8 s, then 10 s.
export function retryDelay(attempt) {
  return Math.min(10_000, 1000 * 2 ** Math.max(0, attempt - 1));
}

// Errors worth trying again: no signal / timeouts (status 0), rate limits
// and server hiccups. A refusal (400, 401, 403, 409, 413…) won't get better.
export function retryable(status) {
  return status === 0 || status === 408 || status === 429 || status >= 500;
}

// How much of a post is done, 0-1. items: [{ weight, fraction }]. Weights let a
// big video count for more than a photo.
export function overallProgress(items) {
  const total = items.reduce((s, it) => s + (it.weight || 0), 0);
  if (!total) return items.length ? items.reduce((s, it) => s + clamp01(it.fraction), 0) / items.length : 0;
  return items.reduce((s, it) => s + (it.weight || 0) * clamp01(it.fraction), 0) / total;
}

function clamp01(x) {
  return Math.max(0, Math.min(1, Number(x) || 0));
}

// How much a file counts toward the progress bar: shrunk photos are small,
// videos go by their size.
export function progressWeight(file) {
  const isVideo = file.type?.startsWith('video/');
  return isVideo ? Math.max(file.size || 0, 1_000_000) : 300_000;
}

// One file's progress, 0-1: a video being shrunk spends the first 40% on that.
export function fileFraction({ shrinking, shrink = 0, upload = 0 }) {
  return shrinking ? 0.4 * clamp01(shrink) + 0.6 * clamp01(upload) : clamp01(upload);
}

// Run `fn(item, index)` for every item, at most `limit` at a time, results in
// order. Stops starting new ones after the first failure and rejects with it.
export async function runLimited(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  let failed = null;
  async function worker() {
    while (next < items.length && !failed) {
      const i = next++;
      try {
        results[i] = await fn(items[i], i);
      } catch (e) {
        failed = failed ?? { e };
      }
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, worker));
  if (failed) throw failed.e;
  return results;
}

// "Uploading 42%" etc. for the Share button.
export function progressLabel({ fraction, stage }) {
  const pct = `${Math.floor(clamp01(fraction) * 100)}%`;
  if (stage === 'saving') return 'Posting…';
  if (stage === 'shrinking') return `Shrinking video… ${pct}`;
  return `Uploading… ${pct}`;
}

// A picked video's preview, a moment in: Android shows a grey play sign
// instead of the first picture until a video has moved.
export const videoPreview = (url) => `${url}#t=0.1`;
