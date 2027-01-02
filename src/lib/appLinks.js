// Where people get Scribble, and the invite texts that point them there.
// index.html and support/index.html have both store links written in too.
// Google Play is US only for now, so the web app stays in the invite.
export const APP_STORE_URL = 'https://apps.apple.com/app/id6841849408';
export const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.scribblegolfclub.app';
export const WEB_APP_URL = 'https://scribblegolfclub.com/app/';

// Setup -> "Invite someone to Scribble".
export const appInviteText = () =>
  `Join me on Scribble Golf Club: we score our rounds and settle up our side games in the app.\niPhone: ${APP_STORE_URL}\nAndroid: ${PLAY_STORE_URL}\nComputer: ${WEB_APP_URL}`;

// League / tournament invite. The link opens the website, which joins by
// itself; in the phone apps people type the code.
export const leagueInviteText = (name, code, link) =>
  `Join "${name}" on Scribble Golf Club: ${link}\nOr get the app and enter code ${code}.\niPhone: ${APP_STORE_URL}\nAndroid: ${PLAY_STORE_URL}`;

// The store for the phone someone is on (App Store anywhere else).
export const storeUrl = (ua = globalThis.navigator?.userAgent ?? '') => (/Android/i.test(ua) ? PLAY_STORE_URL : APP_STORE_URL);
