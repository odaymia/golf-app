// Which Scribble this is, for the owner dashboard and for "Update Scribble".
// APP_LEVEL goes up by one when a change needs every phone to have it (a new
// scoring format, say). The owner sets the lowest level allowed in
// app_config 'min_app' (supabase/app_version.sql); a lower app shows the
// Update screen, and with enforce on, the database refuses its scores.
// Apps from before this file have no level: they count as 1.
export const APP_VERSION = '1.1.0';
export const APP_LEVEL = 2;

// 'iphone' | 'android' | 'homescreen' (web app added to the home screen) | 'browser'
export function appKind({ platform = 'web', standalone = false } = {}) {
  if (platform === 'ios') return 'iphone';
  if (platform === 'android') return 'android';
  return standalone ? 'homescreen' : 'browser';
}

// What the heartbeat sends: "iphone 1.0.7".
export const appTag = (kind) => `${kind} ${APP_VERSION}`;

// Dashboard wording for a saved tag ('old' = an app from before versions
// were sent: an iPhone app older than 1.0.7, or a web page that hasn't
// reloaded since the update).
export function appLabel(tag) {
  if (!tag) return '';
  if (tag === 'old') return 'Old version';
  if (tag === 'old iphone') return 'iPhone, old version';
  if (tag === 'old android') return 'Android, old version';
  if (tag === 'old web') return 'Web page, not refreshed';
  const [kind, version = ''] = tag.split(' ');
  const name = { iphone: 'iPhone', android: 'Android', homescreen: 'Home screen', browser: 'Browser' }[kind] ?? kind;
  return kind === 'iphone' || kind === 'android' ? `${name} ${version}`.trim() : name;
}

// Is this app below the lowest level the owner allows?
export const tooOld = (min, level = APP_LEVEL) => Number(min?.level ?? 1) > level;
