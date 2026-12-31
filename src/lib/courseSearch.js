// OpenGolfAPI client. The only module that calls the course database.
// Search and course detail need no API key (per-device daily limit), so no
// key ships in the app: anything in a public PWA is readable by anyone.
// (Our own copy in Supabase, supabase/courses.sql, is not used: the open
// data has no tee ratings or slopes.) Every course picked is also saved to
// the shared backup (courseBackup.js); when OpenGolfAPI is down, search and
// course loading fall back to it.
import { courseFromApi } from './courseImport.js';
import { keyWords, matchScore, rankClose } from './fuzzy.js';
import { REPLACED_COURSES } from './builtinCourses.js';
import { backupCourse, loadBackup, searchBackup } from './courseBackup.js';

const BASE = 'https://api.opengolfapi.org/api/v1';
// When the course database is down its requests hang ~20 s; give up sooner.
const TIMEOUT_MS = 8000;

export const DOWN_MESSAGE = 'The course database isn’t responding right now. Pick a course saved on this phone, or add it as a new course.';

async function get(path, signal) {
  const ctrl = new AbortController();
  const onAbort = () => ctrl.abort();
  signal?.addEventListener('abort', onAbort);
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    ctrl.abort();
  }, TIMEOUT_MS);
  let res;
  try {
    res = await fetch(`${BASE}${path}`, { signal: ctrl.signal });
  } catch (e) {
    if (timedOut) throw new Error(DOWN_MESSAGE);
    if (e.name === 'AbortError') throw e;
    throw new Error('No connection. Pick a course saved on this phone, or add it as a new course.');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
  if (res.status === 429) throw new Error('Course search is busy right now. Try again in a bit.');
  if (res.status >= 500) throw new Error(DOWN_MESSAGE);
  if (!res.ok) throw new Error(`Course search failed (${res.status}).`);
  return res.json();
}

// Courses saved on this phone that match what's typed (works offline and
// when the course database is down). saved: [{ id, name, ... }].
export function matchSaved(query, saved) {
  const q = query.trim();
  if (q.length < 2) return [];
  const want = keyWords(q);
  return saved
    .map((c) => {
      const name = (c.name ?? '').toLowerCase();
      const hit = want.length ? (want.every((w) => name.includes(w)) ? 0 : matchScore(q, c.name)) : name.includes(q.toLowerCase()) ? 0 : null;
      return { c, hit };
    })
    .filter((x) => x.hit != null)
    .sort((a, b) => a.hit - b.hit)
    .map((x) => x.c);
}

const toResult = (c) => ({
  id: c.id,
  name: c.course_name,
  place: [c.city, c.state].filter(Boolean).join(', '),
  holes: c.holes,
  par: c.par,
  lat: typeof c.lat === 'number' ? c.lat : null,
  lng: typeof c.lng === 'number' ? c.lng : null,
  type: c.type ?? '',
});

async function rawSearch(q, limit, signal) {
  const data = await get(`/courses/search?q=${encodeURIComponent(q)}&limit=${limit}`, signal);
  return (data.courses ?? []).filter((c) => !REPLACED_COURSES.has(c.id)).map(toResult);
}

// [{ id, name, place, holes, par, lat, lng, type, similar? }]
// The course database only matches the exact letters typed, so when that
// finds few courses we also search each word on its own and add names that
// are close ("steel canyon" -> Steele Canyon), marked `similar`.
export async function searchCourses(query, { signal } = {}) {
  const q = query.trim();
  if (q.length < 3) return [];
  try {
    return await searchApi(q, signal);
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    // OpenGolfAPI down: courses members have played, from the shared backup.
    const saved = (await searchBackup(q).catch(() => [])).filter((c) => !REPLACED_COURSES.has(c.id));
    if (!saved.length) throw e;
    const ranked = matchSaved(q, saved);
    return (ranked.length ? ranked : saved).slice(0, 15);
  }
}

async function searchApi(q, signal) {
  const exact = await rawSearch(q, 15, signal);
  if (exact.length >= 5) return exact;
  const parts = [...new Set(keyWords(q).filter((w) => w.length >= 3))].sort((a, b) => b.length - a.length).slice(0, 3);
  if (!parts.length || (parts.length === 1 && parts[0] === q.toLowerCase())) return exact;
  const pools = await Promise.all(parts.map((w) => rawSearch(w, 100, signal).catch(() => [])));
  const seen = new Set(exact.map((c) => c.id));
  const pool = pools.flat().filter((c) => !seen.has(c.id) && (seen.add(c.id), true));
  const close = rankClose(q, pool).map((c) => ({ ...c, similar: true }));
  return [...exact, ...close].slice(0, 15);
}

// { course, warnings } ready for the setup screen.
export async function fetchCourse(id, { signal } = {}) {
  let detail;
  try {
    detail = await get(`/courses/${encodeURIComponent(id)}`, signal);
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    detail = await loadBackup(id).catch(() => null);
    if (!detail) throw e;
    return courseFromApi(detail);
  }
  backupCourse(id, detail); // keep the shared backup fresh (never blocks)
  return courseFromApi(detail);
}
