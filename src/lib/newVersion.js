// "A new version of Scribble is ready": the iPhone app asks Apple's public App
// Store listing (no key, only our app's id is sent) which version is out, at
// most twice a day. Nothing to set after a release. The website and home-screen
// app update themselves, so only the iPhone app asks. An update everyone must
// have is UpdateApp's job (appVersion.js). Tested in newVersion.test.js.
import { APP_VERSION } from './appVersion.js';

const LOOKUP = 'https://itunes.apple.com/lookup?id=6841849408&country=us';
const LATEST = 'scribble:latest-version'; // { version, at }
const CLOSED = 'scribble:new-version-closed'; // the version they closed the card for
const CHECK_EVERY = 12 * 3600_000;

// '1.10.0' is newer than '1.9.2'; anything that isn't a version never is.
export function isNewer(a, b) {
  const parts = (v) => (/^\d+(\.\d+)*$/.test(v ?? '') ? v.split('.').map(Number) : null);
  const [x, y] = [parts(a), parts(b)];
  if (!x || !y) return false;
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
}

async function askApple(now) {
  // The day is on the address so a phone never keeps an answer for days.
  const res = await fetch(`${LOOKUP}&d=${Math.floor(now / 86400_000)}`);
  if (!res.ok) throw new Error('App Store lookup failed');
  return (await res.json()).results?.[0]?.version ?? null;
}

// The newer version to tell them about, or null.
export async function newVersion({ current = APP_VERSION, store = globalThis.localStorage, now = Date.now(), ask = askApple } = {}) {
  try {
    let saved = JSON.parse(store.getItem(LATEST) ?? 'null');
    const age = now - (saved?.at ?? 0);
    if (!saved || age < 0 || age > CHECK_EVERY) {
      const version = await ask(now).catch(() => null);
      if (version) {
        saved = { version, at: now };
        store.setItem(LATEST, JSON.stringify(saved));
      }
    }
    return saved && isNewer(saved.version, current) && store.getItem(CLOSED) !== saved.version ? saved.version : null;
  } catch {
    return null; // storage blocked: say nothing
  }
}

// Closed: quiet until an even newer version is out.
export function closeNewVersion(version, store = globalThis.localStorage) {
  try {
    store.setItem(CLOSED, version);
  } catch {
    // storage blocked: it may show again
  }
}
