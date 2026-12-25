// Where people get Scribble, and the invite texts that point them there.
// index.html and support/index.html have the App Store link written in too.
export const APP_STORE_URL = 'https://apps.apple.com/app/id6841849408';
export const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.scribblegolfclub.app';
export const WEB_APP_URL = 'https://scribblegolfclub.com/app/';

// Setup -> "Invite someone to Scribble".
export const appInviteText = () =>
  `Join me on Scribble Golf Club: we score our rounds and settle up our side games in the app.\niPhone: ${APP_STORE_URL}\nAndroid or computer: ${WEB_APP_URL}`;

// League / tournament invite. The link opens the website, which joins by
// itself; in the iPhone app people type the code.
export const leagueInviteText = (name, code, link) =>
  `Join "${name}" on Scribble Golf Club: ${link}\nOr get the iPhone app (${APP_STORE_URL}) and enter code ${code}.`;
