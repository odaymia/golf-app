// Online sign-up: the organizer opens it and shares one link; players tap
// Sign me up (supabase/signup.sql). Pure.
//
// settings.signup = { on, limit, closesAt }
//   limit     most players in the field (null = no limit)
//   closesAt  ISO time sign-up closes (end of the chosen day, local), or null
export const signupLink = (code) => `https://scribblegolfclub.com/app/?signup=${encodeURIComponent(code)}`;

export function normalizeSignup(s) {
  const limit = Math.round(Number(s?.limit));
  return {
    on: !!s?.on,
    limit: limit > 0 ? Math.min(limit, 999) : null,
    closesAt: typeof s?.closesAt === 'string' && !Number.isNaN(Date.parse(s.closesAt)) ? s.closesAt : null,
  };
}

// The end of a picked day ('2026-06-01') on this phone's clock, as ISO.
export function closesAtFor(day) {
  if (!day) return null;
  const d = new Date(`${day}T23:59:59`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}
// ...and back to the day for the date box.
export function closesDay(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// { open, reason: null | 'off' | 'closed' | 'full', spotsLeft: n | null }
export function signupState(signup, players, now = Date.now()) {
  const s = normalizeSignup(signup);
  const spotsLeft = s.limit == null ? null : Math.max(0, s.limit - players);
  const reason = !s.on ? 'off' : s.closesAt && now > Date.parse(s.closesAt) ? 'closed' : spotsLeft === 0 ? 'full' : null;
  return { open: !reason, reason, spotsLeft };
}

// "12 signed up · 28 spots left" / "12 signed up"
export function signupCount(players, spotsLeft) {
  const who = `${players} ${players === 1 ? 'player' : 'players'} in`;
  if (spotsLeft == null) return who;
  return `${who} · ${spotsLeft === 0 ? 'full' : `${spotsLeft} spot${spotsLeft === 1 ? '' : 's'} left`}`;
}

export const SIGNUP_CLOSED = {
  off: 'Sign-up isn’t open for this one. Ask the organizer.',
  closed: 'Sign-up has closed. Ask the organizer if there’s still room.',
  full: 'It’s full. Ask the organizer to add a spot.',
};

// Field size to start the limit from: the tournament's planned players.
export const defaultLimit = (settings) => (settings?.kind === 'tournament' && settings.fieldSize > 0 ? settings.fieldSize : null);
