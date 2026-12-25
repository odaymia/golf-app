// Prepare photos and videos on the phone before upload. Browser-only.
import { VIDEO_BITRATE, videoPlan } from './upload.js';

function canvasToBlob(canvas, quality) {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not process that photo.'))), 'image/jpeg', quality),
  );
}

async function loadBitmap(file) {
  if ('createImageBitmap' in window) {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {
      // fall through to <img>
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } catch {
    throw new Error('Couldn’t read that photo. Pick it again.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Photos: shrink so the long side is at most `max` px, as JPEG. A 12 MB
// phone photo becomes ~300 KB and still looks sharp on a phone screen.
export async function prepareImage(file, max = 1440, quality = 0.82) {
  const bmp = await loadBitmap(file);
  const w = bmp.width;
  const h = bmp.height;
  const scale = Math.min(1, max / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close?.();
  return { blob: await canvasToBlob(canvas, quality), width: canvas.width, height: canvas.height };
}

// A club logo: at most 512 px, as PNG so a see-through background stays.
export async function prepareLogo(file, max = 512) {
  const bmp = await loadBitmap(file);
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bmp.width * scale));
  canvas.height = Math.max(1, Math.round(bmp.height * scale));
  canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close?.();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not process that picture.'))), 'image/png'),
  );
}

// A video's size, length and a frame for the grid cover, read by the browser.
async function readVideo(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.src = url;
    await new Promise((resolve, reject) => {
      video.onloadeddata = resolve;
      video.onerror = () => reject(new Error('That video format isn’t supported here.'));
    });
    video.currentTime = Math.min(0.5, (video.duration || 1) / 2);
    await new Promise((resolve) => {
      video.onseeked = resolve;
      setTimeout(resolve, 1500);
    });
    const max = 960;
    const scale = Math.min(1, max / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(video.videoWidth * scale) || 640;
    canvas.height = Math.round(video.videoHeight * scale) || 640;
    canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
    const poster = await canvasToBlob(canvas, 0.8);
    return { poster, width: video.videoWidth, height: video.videoHeight, duration: video.duration };
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Can this browser re-encode video (WebCodecs)? Safari/iPhone 16.4+, Chrome,
// Edge, Android Chrome; not Firefox on some systems.
export function canShrinkVideo() {
  return typeof window !== 'undefined' && 'VideoEncoder' in window && 'VideoDecoder' in window;
}

// Re-encode to 720p H.264 MP4 (see videoPlan in upload.js) with Mediabunny,
// loaded only when a video is posted. Returns null when it isn't worth it or
// can't be done here (the original is uploaded then). onProgress(0-1).
// convert: also re-encode a video that isn't H.264 (an iPhone's HEVC .mov),
// so every phone can play it (club chats).
export async function shrinkVideo(file, onProgress, { convert = false, signal } = {}) {
  const mb = await import('mediabunny');
  const input = new mb.Input({ source: new mb.BlobSource(file), formats: [mb.MP4, mb.QTFF, mb.WEBM, mb.MATROSKA] });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) return null;
    const duration = await input.computeDuration();
    let plan = videoPlan({ width: track.displayWidth, height: track.displayHeight, duration, size: file.size });
    if (!plan.shrink && convert && track.codec !== 'avc') {
      const even = (n) => Math.max(2, 2 * Math.round(n / 2));
      plan = { shrink: true, width: even(track.displayWidth), height: even(track.displayHeight), bitrate: VIDEO_BITRATE };
    }
    if (!plan.shrink) return null;
    const ok = await mb.canEncodeVideo('avc', { width: plan.width, height: plan.height, bitrate: plan.bitrate });
    if (!ok) return null;
    const output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: 'in-memory' }), target: new mb.BufferTarget() });
    const conversion = await mb.Conversion.init({
      input,
      output,
      video: { width: plan.width, height: plan.height, fit: 'contain', codec: 'avc', bitrate: plan.bitrate },
      audio: { codec: 'aac' },
      showWarnings: false,
    });
    // Never drop the picture or the sound to save space.
    if (!conversion.isValid || conversion.discardedTracks.some((d) => d.track.isVideoTrack() || d.track.isAudioTrack())) return null;
    conversion.onProgress = (p) => onProgress?.(p);
    if (signal?.aborted) throw abortError();
    signal?.addEventListener('abort', () => conversion.cancel(), { once: true });
    try {
      await conversion.execute();
    } catch (e) {
      if (signal?.aborted) throw abortError();
      throw e;
    }
    const blob = new Blob([output.target.buffer], { type: 'video/mp4' });
    return { blob, width: plan.width, height: plan.height, converted: track.codec !== 'avc' };
  } finally {
    input.dispose?.();
  }
}

// Videos: shrink to 720p when that saves a lot and the browser can, else keep
// the file as is; grab a frame as the cover for the grid. onShrink(0-1) while
// shrinking (only called when it does). shrink: false keeps the original
// (swing reviews: the instructor wants every detail).
const abortError = () => Object.assign(new Error('Cancelled.'), { name: 'AbortError' });

// convert / signal: see shrinkVideo (club chats).
export async function prepareVideo(file, { onShrink, shrink = true, convert = false, signal } = {}) {
  let info = null;
  let readError = null;
  try {
    info = await readVideo(file);
  } catch (e) {
    readError = e;
  }
  let shrunk = null;
  if (shrink && canShrinkVideo()) {
    try {
      shrunk = await shrinkVideo(file, onShrink, { convert, signal });
      // A converted (HEVC -> H.264) copy is kept even when a little bigger.
      if (shrunk && shrunk.blob.size >= file.size && !(convert && shrunk.converted)) shrunk = null;
    } catch (e) {
      if (e?.name === 'AbortError') throw e;
      console.warn('Could not shrink video; uploading the original.', e);
      shrunk = null;
    }
  }
  // This browser couldn't play the original (e.g. HEVC), but the shrunk copy is
  // plain H.264: take the cover from that.
  if (!info && shrunk) info = await readVideo(shrunk.blob).catch(() => null);
  if (!info) throw readError ?? new Error('That video format isn’t supported here.');
  return {
    blob: shrunk ? shrunk.blob : file,
    type: shrunk ? 'video/mp4' : file.type || 'video/mp4',
    shrunk: !!shrunk,
    poster: info.poster,
    width: shrunk ? shrunk.width : info.width,
    height: shrunk ? shrunk.height : info.height,
    duration: info.duration,
  };
}

export function extFor(file) {
  if (file.type === 'video/mp4') return 'mp4';
  if (file.type === 'video/quicktime') return 'mov';
  if (file.type === 'video/webm') return 'webm';
  if (file.type.startsWith('video/')) return 'mp4';
  return 'jpg';
}

// Save a video someone sent (signed link): the phone's share sheet (Save
// Video) where it can take a file, else a download, else open the link.
export async function saveVideoFile(url, name = 'scribble-video') {
  try {
    const blob = await (await fetch(url)).blob();
    const file = new File([blob], `${name}.${blob.type.includes('quicktime') ? 'mov' : 'mp4'}`, { type: blob.type || 'video/mp4' });
    if (navigator.canShare?.({ files: [file] })) return await navigator.share({ files: [file] });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  } catch (e) {
    if (e?.name === 'AbortError') return; // closed the share sheet
    window.open(url, '_blank', 'noopener');
  }
}
