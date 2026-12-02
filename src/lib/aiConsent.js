// Permission to send a round's details to Anthropic (Claude) for the AI
// round recap. Apple requires asking before personal data goes to a
// third-party AI, so RoundRecap asks once and remembers the answer on this
// phone; Settings → AI round recaps takes it back. Tested.
const KEY = 'scribble:ai-recap-ok';

export const AI_RECAP_DISCLOSURE =
  "To write it, Scribble sends this round's player names, scores, game results and money totals to Anthropic (Claude). No emails, photos or account details.";

export function aiRecapAllowed(store = globalThis.localStorage) {
  try {
    return store?.getItem(KEY) === 'yes';
  } catch {
    return false;
  }
}

export function setAiRecapAllowed(ok, store = globalThis.localStorage) {
  try {
    if (ok) store?.setItem(KEY, 'yes');
    else store?.removeItem(KEY);
  } catch {
    // private mode: they'll be asked again next time
  }
}
