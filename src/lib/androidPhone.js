// What the Android app needs that the iPhone app and the browser don't
// (native side: android/…/MainActivity.java). Does nothing anywhere else.
//   - The phone's Back button / back swipe does what the Back button on the
//     screen does; on Golf (nothing to go back to) the app steps aside.
//   - navigator.share: Android's in-app browser has none, so the phone's own
//     share sheet is opened natively and every Share button works unchanged.
//   - Android shrinks the page when the keyboard opens, which would put the
//     bottom menu and buttons on top of it: html.typing hides them.
//   - Picked photos and videos are copied into the app right away: Android
//     only lends the app the file, and can take it back before it's sent.
import { Capacitor, registerPlugin } from '@capacitor/core';

const Phone = registerPlugin('AndroidPhone');

const OVERLAYS = '.sheet-backdrop, .confirm-backdrop, .chat-sheet, .card-over, .tour, .guides, .mv, .cv-edit';
// .tour-back: the tour's Back, or its Skip on the first card (closes it).
const BACK = '.hd-back, .fl-back, .tour-back, .topbar > button:first-child, button[aria-label="Back"]';

const shown = (el) => el.getClientRects().length > 0;

// What Back should press, or null when there's nothing to go back to.
// Sheets and pop-ups close by a tap on the dimmed part behind them; the full
// screens (chat, a player's card) have a Back button of their own.
export function backTarget(doc) {
  const overlay = [...doc.querySelectorAll(OVERLAYS)].filter(shown).at(-1);
  if (overlay?.matches('.sheet-backdrop, .confirm-backdrop')) return overlay;
  const button = [...(overlay ?? doc).querySelectorAll(BACK)].find(shown);
  if (button || overlay) return button ?? null;
  // Feed and Profile go back to Golf, the first tab.
  const tab = doc.querySelector('.bottom-nav .bn-tab');
  return tab && !tab.matches('.on') ? tab : null;
}

// Answers true when the app handled it (a disabled Back button counts: it's
// busy saving), false to let Android put the app in the background.
export function pressBack(doc = document) {
  const el = backTarget(doc);
  if (el) el.click();
  else if ([...doc.querySelectorAll(OVERLAYS)].some(shown)) return true;
  return !!el;
}

export const shareText = ({ text = '', url = '' } = {}) => [text, url].filter(Boolean).join('\n');

// The keyboard is up when the page is much shorter than it has been at this
// width (the width changes when the phone is turned or the app is resized).
export function keyboardWatcher() {
  let width = 0;
  let tallest = 0;
  return (w, h) => {
    if (w !== width) tallest = 0;
    width = w;
    tallest = Math.max(tallest, h);
    return tallest - h > 150;
  };
}

// Copies of the picked files, held by the app. One too big to hold (a long
// video), or that can't be read, stays the phone's own file.
const HOLD_MAX_BYTES = 100 * 1024 * 1024;
export async function holdFiles(files) {
  const held = [];
  for (const f of files) {
    try {
      held.push(f.size > HOLD_MAX_BYTES ? f : new File([await f.arrayBuffer()], f.name, { type: f.type, lastModified: f.lastModified }));
    } catch {
      held.push(f);
    }
  }
  return held;
}

// Every file button in the app: stop its change event, copy the files, then
// let the event through with the copies.
export function holdPickedFiles(doc = document) {
  const ours = new WeakSet();
  doc.addEventListener(
    'change',
    async (e) => {
      const input = e.target;
      if (ours.has(e) || input?.type !== 'file' || !input.files?.length) return;
      e.stopImmediatePropagation();
      const list = new DataTransfer();
      for (const f of await holdFiles([...input.files])) list.items.add(f);
      input.files = list.files;
      const again = new Event('change', { bubbles: true });
      ours.add(again);
      input.dispatchEvent(again);
    },
    true,
  );
}

export function installAndroidPhone() {
  if (Capacitor.getPlatform() !== 'android') return;
  window.scribbleBack = () => pressBack();
  const keyboardUp = keyboardWatcher();
  const onSize = () => {
    const up = keyboardUp(window.innerWidth, window.innerHeight);
    const opened = up && !document.documentElement.classList.contains('typing');
    document.documentElement.classList.toggle('typing', up);
    // A message thread keeps its newest messages above the keyboard.
    if (opened && document.querySelector('.thread-compose')) window.scrollTo(0, document.documentElement.scrollHeight);
  };
  window.addEventListener('resize', onSize);
  onSize();
  holdPickedFiles();
  if (typeof navigator.share !== 'function')
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: (data) => Phone.share({ title: data?.title ?? '', text: shareText(data) }),
    });
}
