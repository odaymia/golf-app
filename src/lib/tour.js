// The first-time tour: a short deck of cards showing what's in the app
// (components/Tour.jsx draws it). It opens once on this phone, right after a
// new member saves their first-time profile; existing members never get it
// pushed on them. Settings → Take the tour replays it. Tested in tour.test.js.

const DUE = 'scribble:tour-due';
const SEEN = 'scribble:tour-seen';
export const TOUR_EVENT = 'scribble:tour';

export const TOUR_DONE = 'scribble:tour-done'; // detail.go: what they picked on the last card, or null

// The cards, in order. `art` picks the little drawing above the words;
// `guide` links to that how-to guide (lib/guides.js); `choices` are buttons
// that finish the tour and open the real screen (App.jsx): [go, words].
export const TOUR_STEPS = [
  {
    key: 'round',
    art: 'score',
    kicker: 'Rounds',
    title: 'Start a round in a minute',
    body: 'Pick the course, add your group and choose your games. Then it’s one tap per player on every hole.',
    points: ['Everyone sees the scores on their own phone', 'No signal? Keep going, it catches up later'],
    guide: 'casual-rounds',
  },
  {
    key: 'money',
    art: 'settle',
    kicker: 'Side games',
    title: 'Side games, settled for you',
    body: 'Nassau, skins, Wolf, Vegas, Stableford and more. See who’s up as you go, then who pays whom at the end.',
    points: ['Play together a lot? Keep a running tab and settle later'],
    guide: 'side-games',
  },
  {
    key: 'leagues',
    art: 'board',
    kicker: 'Leagues and tournaments',
    title: 'Play in one, or run your own',
    body: 'Tee times, live leaderboards, standings and payouts. On game day, Tee off is right at the top of Golf.',
    points: ['Got a code? Tap Join with code at the top of Golf', 'Running one? Share a link and players sign themselves up'],
    guide: 'join-an-event',
  },
  {
    key: 'done',
    kicker: 'You’re set',
    title: 'What do you want to do first?',
    body: 'Pick one, or have a look around. How-to guides and this tour are always in Settings.',
    choices: [
      ['round', 'Start a round'],
      ['join', 'Join with a code'],
      ['tournament', 'Set up a tournament'],
      ['league', 'Set up a league'],
    ],
  },
];

// Where Next (+1) or Back (-1) goes from card i; null means close the tour
// (Next on the last card, Back on the first).
export function tourStep(i, delta, count = TOUR_STEPS.length) {
  const to = i + delta;
  return to < 0 || to >= count ? null : to;
}

// A finger swipe across the card: -1 (to the left, so Next), 1 (to the right,
// so Back) or 0 (too short, or more up and down than sideways).
export function swipeDirection(dx, dy) {
  if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.5) return 0;
  return dx < 0 ? -1 : 1;
}

const get = (store, key) => {
  try {
    return store?.getItem(key) ?? null;
  } catch {
    return null;
  }
};
const put = (store, key, value) => {
  try {
    if (value == null) store?.removeItem(key);
    else store?.setItem(key, value);
  } catch {
    // storage blocked (private mode): the tour may show again, which is harmless
  }
};

// A new member just made their profile: show the tour once signed in.
export function markTourDue(store = globalThis.localStorage) {
  if (get(store, SEEN) !== 'yes') put(store, DUE, 'yes');
}

// Should the tour open by itself now?
export function tourDue(store = globalThis.localStorage) {
  return get(store, DUE) === 'yes' && get(store, SEEN) !== 'yes';
}

// Finished or skipped: never open it by itself again on this phone.
export function setTourSeen(store = globalThis.localStorage) {
  put(store, DUE, null);
  put(store, SEEN, 'yes');
}

// Open it now (first time, or from Settings → Take the tour).
export function openTour() {
  globalThis.dispatchEvent?.(new Event(TOUR_EVENT));
}

// Closed (finished, skipped, or one of the last card's buttons).
export function tourDone(go = null) {
  globalThis.dispatchEvent?.(new CustomEvent(TOUR_DONE, { detail: { go } }));
}
