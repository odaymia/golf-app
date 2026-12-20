// Upload one file to Supabase Storage with real progress. Browser-only; used
// by lib/social.js (still the only code that decides what goes in the media
// buckets). supabase-js uploads with fetch, which can't report progress, so
// this talks to the same Storage API with XMLHttpRequest:
// - under 6 MB: one request;
// - 6 MB and up: Supabase's resumable (TUS) upload in 6 MB pieces, each
//   retried on weak signal, so a dropped connection re-sends one piece, not
//   the whole video.
import * as sb from './supabase.js';
import { chunkRanges, retryDelay, retryable, tusMetadata, RESUMABLE_FROM, TUS_CHUNK } from './upload.js';

// Read when uploading, not at load (tests mock supabase.js without these).
const storageUrl = () => `${sb.SUPABASE_URL}/storage/v1`;
const MAX_TRIES = 6;

async function authHeaders() {
  const { data } = await sb.supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('You’re signed out. Sign in again and try again.');
  return { Authorization: `Bearer ${token}`, apikey: sb.SUPABASE_KEY };
}

// One XHR. Resolves { status, headers(name), text }; status 0 = no signal,
// -1 = cancelled (signal aborted).
function send(method, url, headers, body, onUpload, signal) {
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve({ status: -1, header: () => null, text: '' });
    const xhr = new XMLHttpRequest();
    signal?.addEventListener('abort', () => xhr.abort(), { once: true });
    xhr.onabort = () => resolve({ status: -1, header: () => null, text: '' });
    xhr.open(method, url);
    for (const [k, v] of Object.entries(headers)) xhr.setRequestHeader(k, v);
    if (onUpload && xhr.upload) xhr.upload.onprogress = (e) => e.lengthComputable && onUpload(e.loaded);
    xhr.timeout = 120_000;
    const done = () => resolve({ status: xhr.status, header: (n) => xhr.getResponseHeader(n), text: xhr.responseText });
    xhr.onload = done;
    xhr.onerror = () => resolve({ status: 0, header: () => null, text: '' });
    xhr.ontimeout = xhr.onerror;
    xhr.send(body ?? null);
  });
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export class UploadCancelled extends Error {
  constructor() {
    super('Cancelled.');
    this.name = 'AbortError';
  }
}

function failure(res) {
  if (res.status === -1) return new UploadCancelled();
  if (res.status === 0) return new Error('No signal. Check your connection and try again.');
  if (res.status === 413) return new Error('That file is too big to upload.');
  let msg = '';
  try {
    msg = JSON.parse(res.text)?.message ?? '';
  } catch {
    msg = res.text;
  }
  return new Error(msg || `Upload failed (${res.status}).`);
}

// Retry a request on weak signal / server hiccups.
async function withRetries(run) {
  for (let attempt = 1; ; attempt++) {
    const res = await run();
    if (res.status >= 200 && res.status < 300) return res;
    if (!retryable(res.status) || attempt >= MAX_TRIES) throw failure(res);
    await wait(retryDelay(attempt));
  }
}

async function uploadSimple(bucket, path, blob, contentType, onProgress, signal) {
  const url = `${storageUrl()}/object/${bucket}/${path.split('/').map(encodeURIComponent).join('/')}`;
  await withRetries(async () =>
    send(
      'POST',
      url,
      { ...(await authHeaders()), 'Content-Type': contentType, 'cache-control': 'max-age=31536000', 'x-upsert': 'false' },
      blob,
      (sent) => onProgress?.(sent / blob.size),
      signal,
    ),
  );
  onProgress?.(1);
}

async function uploadResumable(bucket, path, blob, contentType, onProgress, signal) {
  const base = `${storageUrl()}/upload/resumable`;
  const created = await withRetries(async () =>
    send('POST', base, {
      ...(await authHeaders()),
      'Tus-Resumable': '1.0.0',
      'Upload-Length': String(blob.size),
      'Upload-Metadata': tusMetadata({ bucketName: bucket, objectName: path, contentType, cacheControl: '31536000' }),
      'x-upsert': 'false',
    }, null, null, signal),
  );
  let location = created.header('Location');
  if (!location) throw new Error('Upload failed (no upload address).');
  if (location.startsWith('/')) location = new URL(location, storageUrl()).href;

  let offset = 0;
  for (let attempt = 1; offset < blob.size; ) {
    const [start, end] = chunkRanges(blob.size - offset, TUS_CHUNK)[0].map((n) => n + offset);
    const res = await send(
      'PATCH',
      location,
      { ...(await authHeaders()), 'Tus-Resumable': '1.0.0', 'Upload-Offset': String(start), 'Content-Type': 'application/offset+octet-stream' },
      blob.slice(start, end),
      (sent) => onProgress?.((start + sent) / blob.size),
      signal,
    );
    if (res.status === 204 || res.status === 200) {
      offset = Number(res.header('Upload-Offset')) || end;
      attempt = 1;
      onProgress?.(offset / blob.size);
      continue;
    }
    // 409 = the server has a different offset (a piece got through after all).
    if (!(res.status === 409 || retryable(res.status)) || attempt >= MAX_TRIES) throw failure(res);
    await wait(retryDelay(attempt++));
    if (signal?.aborted) throw new UploadCancelled();
    // Ask where to carry on from.
    const head = await send('HEAD', location, { ...(await authHeaders()), 'Tus-Resumable': '1.0.0' }, null, null, signal);
    if (head.status >= 200 && head.status < 300) offset = Number(head.header('Upload-Offset')) || offset;
    else if (!retryable(head.status)) throw failure(head);
  }
  onProgress?.(1);
}

// onProgress(fraction 0-1). signal (AbortSignal) cancels: throws UploadCancelled.
export function uploadFile(bucket, path, blob, { contentType, onProgress, signal } = {}) {
  const type = contentType || blob.type || 'application/octet-stream';
  return blob.size >= RESUMABLE_FROM
    ? uploadResumable(bucket, path, blob, type, onProgress, signal)
    : uploadSimple(bucket, path, blob, type, onProgress, signal);
}
