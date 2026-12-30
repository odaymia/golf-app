// First open: what a new member sees before the app itself (components/
// SignIn.jsx, CreateProfile.jsx, UsernamePrompt.jsx, PushAsk.jsx). Only the
// rules live here; no React or network. Tested in onboarding.test.js.
import { cleanUsername } from './socialFormat.js';

const BEEN_HERE = 'scribble:been-here'; // someone has signed in on this phone
const PUSH_LATER = 'scribble:push-later'; // said Not now to phone alerts
const NAME_LATER = 'scribble:username-later:'; // + user id: said Later to picking a username

const local = () => {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined; // storage blocked
  }
};
const session = () => {
  try {
    return globalThis.sessionStorage;
  } catch {
    return undefined;
  }
};
const get = (store, key) => {
  try {
    return store?.getItem(key) ?? null;
  } catch {
    return null;
  }
};
const put = (store, key) => {
  try {
    store?.setItem(key, 'yes');
  } catch {
    // storage blocked: it may be asked again, which is harmless
  }
};

export const markBeenHere = (store = local()) => put(store, BEEN_HERE);
export const pushLater = (store = local()) => get(store, PUSH_LATER) === 'yes';
export const setPushLater = (store = local()) => put(store, PUSH_LATER);
export const usernameLater = (userId, store = local()) => get(store, NAME_LATER + userId) === 'yes';
export const setUsernameLater = (userId, store = local()) => put(store, NAME_LATER + userId);

// Where the sign-in screens start: 'welcome' for someone new; 'invited' (came
// from an invite or sign-up link, App.jsx keeps the code) and 'back' (signed
// in on this phone before) go straight to the email.
export function firstScreen({ local: l = local(), session: s = session() } = {}) {
  if (get(s, 'golf-app:join') || get(s, 'golf-app:signup')) return 'invited';
  return get(l, BEEN_HERE) === 'yes' ? 'back' : 'welcome';
}

// Usernames to offer for a name, best first: "José Diaz" -> josediaz,
// jose.diaz, josediazgolf, josediaz47. Empty when the name has no letters a
// username can use (they type one themselves).
export function usernameIdeas(name, random = Math.random) {
  const words = String(name ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/\s+/)
    .map((w) => cleanUsername(w).replace(/[._]/g, ''))
    .filter(Boolean);
  const base = words.join('').slice(0, 18);
  if (!base) return [];
  const digits = (n) => String(Math.floor(random() * 9 * 10 ** (n - 1)) + 10 ** (n - 1));
  const ideas = [base, words.length > 1 ? words.join('.') : '', `${base}golf`, `${base}${digits(2)}`, `${base}${digits(4)}`];
  return [...new Set(ideas)].filter((u) => u.length >= 3 && u.length <= 24);
}

export const firstFree = (ideas, taken) => ideas.find((u) => !taken.has(u)) ?? null;

// The emailed sign-in code. Its length is a Supabase setting (Authentication ->
// Sign In / Providers -> Email -> Email OTP Length, 6 to 10), so the app takes
// any of them and never says how long it is. A typed code waits for Continue
// (a 6th digit may not be the last); one pasted or filled in whole goes by itself.
export const CODE_MIN = 6;
export const CODE_MAX = 10;
export const cleanCode = (text) => String(text ?? '').replace(/\D/g, '').slice(0, CODE_MAX);
export const codeCameWhole = (before, after) => after.length - before.length >= CODE_MIN;
