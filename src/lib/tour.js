// The first-time tour: a short deck of cards showing what's in the app
// (components/Tour.jsx draws it). It opens once on this phone, right after a
// new member saves their first-time profile; existing members never get it
// pushed on them. Settings → Take the tour replays it. Tested in tour.test.js.

const DUE = 'scribble:tour-due';
const SEEN = 'scribble:tour-seen';
export const TOUR_EVENT = 'scribble:tour';

// The cards, in order. `art` picks the little drawing above the words.
export const TOUR_STEPS = [
  {
    key: 'welcome',
    art: 'tabs',
    kicker: 'Welcome',
    title: 'A quick look around',
    body: 'Scribble keeps score, runs the side games and settles up, so you can just play. Four tabs at the bottom hold everything: Golf, Clubs, Feed and Profile.',
  },
  {
    key: 'round',
    art: 'score',
    kicker: 'Golf tab',
    title: 'Start a round in a minute',
    body: 'Tap Start a round, pick the course, add your group and choose games. Then score one hole at a time with one tap per player.',
    points: ['Everyone in the group sees the scores on their own phone', 'Works with no signal and catches up later'],
  },
  {
    key: 'money',
    art: 'settle',
    kicker: 'Golf tab',
    title: 'Side games, settled for you',
    body: 'Nassau, skins, Wolf, Vegas, match play, Stableford and more, with the rules in plain English. The Money tab shows who’s up as you go.',
    points: ['At the end, the fewest payments to settle up', 'Keep a running tab with friends you play often'],
  },
  {
    key: 'leagues',
    art: 'board',
    kicker: 'Golf tab',
    title: 'Leagues and tournaments',
    body: 'Run a season or a one-day event: pairings, tee times, live leaderboards and payouts. Players score their own group from their phones.',
    points: ['Got an invite code? Tap Join with code at the top of Golf', 'Find them under My golf: Tournaments and Leagues', 'On game day, Tee off is right on Golf'],
  },
  {
    key: 'clubs',
    art: 'chat',
    kicker: 'Clubs tab',
    title: 'Your clubs',
    body: 'A private group for the friends you play with, with one group chat. Post a round plan and see who’s in, run a poll, or send a tournament so everyone can sign up.',
  },
  {
    key: 'feed',
    art: 'post',
    kicker: 'Feed tab',
    title: 'Share the good shots',
    body: 'Post photos and videos from the course, tag where you played, and follow your friends.',
    points: ['Search golfers and courses', 'The bell is your notifications', 'The paper plane is your messages'],
  },
  {
    key: 'profile',
    art: 'stats',
    kicker: 'Profile tab',
    title: 'Your golf, all in one place',
    body: 'Your posts, your stats from every round, and accolades like birdies, eagles and your best round.',
    points: ['Settings (the menu on your profile): privacy, notifications, handicap index'],
  },
  {
    key: 'done',
    art: 'done',
    kicker: 'You’re set',
    title: 'Go play',
    body: 'Start with a round on the Golf tab. You can see this tour again any time from Settings → Take the tour.',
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
