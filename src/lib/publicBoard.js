// The only public-leaderboard network code: load a shared board by its code
// (no sign-in needed), and turn sharing on or off for an organizer.
import { supabase } from './supabase.js';
import { fromPublic, newPublicCode } from './liveBoard.js';
import { updateLeague } from './leagueApi.js';

// null = no such board (sharing was turned off, or a wrong link).
export async function loadPublicBoard(code) {
  const { data, error } = await supabase.rpc('public_board', { p_code: code });
  if (error) {
    const e = new Error(/public_board/.test(error.message) ? 'The live leaderboard isn’t set up yet.' : error.message);
    e.offline = !navigator.onLine || /fetch/i.test(error.message);
    throw e;
  }
  return fromPublic(data);
}

// Organizer: turn the public link on (returns the code) or off.
export async function setPublicBoard(league, on) {
  const settings = { ...league.settings };
  if (on) settings.publicCode = settings.publicCode || newPublicCode();
  else delete settings.publicCode;
  await updateLeague(league.id, { settings });
  return settings.publicCode ?? null;
}
