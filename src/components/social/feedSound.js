import { useSyncExternalStore } from 'react';

// Sound is one setting for every video (like Instagram): videos start muted,
// turning sound on keeps it on for this and every following video until it's
// turned off. Remembered for the session (sessionStorage), so a reload or an
// app update in the middle of scrolling keeps it.
const KEY = 'scribble:feed-sound';
let soundOn = (() => {
  try {
    return sessionStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
})();
const listeners = new Set();
export function setSound(on) {
  soundOn = on;
  try {
    sessionStorage.setItem(KEY, on ? '1' : '0');
  } catch {
    // storage blocked: remembered until the page closes
  }
  listeners.forEach((l) => l());
}
export const toggleSound = () => setSound(!soundOn);
const subscribe = (l) => (listeners.add(l), () => listeners.delete(l));
export const useSound = () => useSyncExternalStore(subscribe, () => soundOn);
