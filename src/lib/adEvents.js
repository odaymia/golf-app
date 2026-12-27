// Ad measurement for Scribble's own Facebook/Instagram ads (docs/meta-ads.md;
// native code in ios/App/App/MetaAds.swift). iPhone app only: the website and
// Android send nothing. Meta's SDK logs installs and opens by itself; this
// file says when someone finished signing up or played a scored round, once
// each. Nothing about the person or the round goes along, only which kind of
// round it was. Always fails soft. Tested in adEvents.test.js.
import { Capacitor, registerPlugin } from '@capacitor/core';

const MetaAds = registerPlugin('MetaAds');
const SENT = 'scribble:ad-events'; // what this phone already reported (stays on the phone)
const KEEP = 200;
const sending = new Set();

const supported = () => Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios';

function readSent() {
  try {
    const list = JSON.parse(localStorage.getItem(SENT));
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

// Runs send() once per key on this phone; tried again later if it didn't go.
async function once(key, send) {
  if (!supported() || sending.has(key) || readSent().includes(key)) return;
  sending.add(key);
  try {
    const { sent } = await send();
    if (sent) localStorage.setItem(SENT, JSON.stringify([...readSent(), key].slice(-KEEP)));
    else sending.delete(key);
  } catch {
    sending.delete(key);
  }
}

// Apple's one-time "Allow Scribble to track…" question. Resolves once it's
// answered (or right away when there's nothing to ask).
export async function askAdTracking() {
  if (!supported()) return;
  await MetaAds.askTracking().catch(() => {});
}

// A new member saved their first profile.
export function registrationCompleted(userId) {
  return once(`signup:${userId}`, () => MetaAds.completedRegistration());
}

const DAY = 86400_000;
// Being played now, not an old round opened again. when: a time in ms (casual)
// or the round's day 'YYYY-MM-DD' (league, tournament; a day either side, for
// rounds that move or run past midnight). No day set: until it's final.
export function playedNow({ when, final = false }, now = Date.now()) {
  if (typeof when === 'number') return now - when < 1.5 * DAY;
  if (!when) return !final;
  const [y, m, d] = when.split('-').map(Number);
  const t = new Date(now);
  return Math.abs(Date.UTC(y, m - 1, d) - Date.UTC(t.getFullYear(), t.getMonth(), t.getDate())) <= DAY;
}

// I'm in this round and my card has a score: counts once per round.
// kind: 'casual' | 'league' | 'tournament'; card: my gross scores.
export function roundPlayed({ kind, id, userId, card, when, final }, now = Date.now()) {
  if (!id || !userId || !card?.some((g) => g != null) || !playedNow({ when, final }, now)) return undefined;
  return once(`round:${userId}:${id}`, () => MetaAds.playedRound({ kind }));
}
