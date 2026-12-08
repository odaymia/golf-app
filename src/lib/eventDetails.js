// What the Details sheet on a tournament / league card in a club chat says
// (components/crews/CrewCards.jsx; data from event_details() in
// supabase/event_details.sql). Pure, tested.
import { describeLeague, leagueSettings, shortFormat } from './league/format.js';
import { normalizePayouts, purseCents } from './league/payouts.js';
import { roundFormatText } from './league/ryder.js';
import { normalizeTeeSheet } from './league/pairings.js';
import { STABLEFORD_PRESETS } from './games/stableford.js';
import { formatMoney } from './games/money.js';
import { shortDate } from './display.js';
import { normalizeSignup, signupCount, signupState } from './signup.js';

// '08:00' -> '8:00 AM'
export function clockText(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm ?? '');
  if (!m) return '';
  const h = Number(m[1]);
  return `${((h + 11) % 12) + 1}:${m[2]} ${h < 12 ? 'AM' : 'PM'}`;
}

export function teeTimeText(sheet) {
  if (!sheet) return null;
  const s = normalizeTeeSheet(sheet);
  return s.mode === 'shotgun' ? `Shotgun start at ${clockText(s.start)}` : `Tee times from ${clockText(s.start)}, every ${s.interval} min`;
}

// "Blue tees · par 72 · 72.4 / 131"
export function courseText(course) {
  if (!course) return '';
  const tee = course.tee ?? {};
  return [
    tee.name && `${tee.name} tees`,
    course.par > 0 && `par ${course.par}`,
    tee.rating > 0 && tee.slope > 0 && `${Number(tee.rating).toFixed(1)} / ${tee.slope}`,
    course.holes > 0 && course.holes !== 18 && `${course.holes} holes`,
  ]
    .filter(Boolean)
    .join(' · ');
}

// "$20 entry" / "$500 purse" and "Top 3 paid: 50% / 30% / 20%"; null when off.
export function payoutText(raw, players = 0) {
  const p = normalizePayouts(raw);
  if (!p.on) return null;
  const fixed = p.purse !== '' && Number(p.purse) > 0;
  const total = purseCents(p, players);
  const sum = p.places.reduce((a, b) => a + b, 0) || 1;
  const pct = p.places.map((x) => `${Math.round((x / sum) * 100)}%`);
  return {
    entry: fixed ? 'No entry fee' : `${formatMoney(Math.round(Number(p.entry) * 100))} each`,
    purse: fixed ? `${formatMoney(total)} purse` : players > 0 ? `${formatMoney(total)} so far (${players} in)` : 'Grows with each player',
    places: p.places.length === 1 ? 'Winner takes all' : `Top ${p.places.length} paid: ${pct.join(' / ')}`,
  };
}

function handicapText(s) {
  if (!s.net) return 'Gross: no handicap strokes';
  const h = s.handicap ?? {};
  return [
    `Net: ${h.allowance ?? 100}% of each player’s handicap`,
    h.maxHandicap != null && `max ${h.maxHandicap}`,
    s.scoring === 'match' && h.offLow !== false && 'strokes off the low player',
  ]
    .filter(Boolean)
    .join(', ');
}

function stablefordText(s) {
  if (s.scoring !== 'stableford') return null;
  const sc = s.stableford ?? {};
  const name = sc.preset === 'custom' ? 'Custom' : STABLEFORD_PRESETS[sc.preset ?? 'standard']?.label ?? 'Standard';
  const pts = sc.points ?? STABLEFORD_PRESETS.standard.points;
  return `${name} points: birdie ${pts.birdie}, par ${pts.par}, bogey ${pts.bogey}`;
}

// info: event_details() (or signup_info() when the new SQL isn't in yet:
// then only what that has). Returns { title, kind, sections: [{ title, rows: [[label, value]] }] }.
export function eventDetails(info, now = Date.now()) {
  const raw = info?.settings ?? {};
  const s = leagueSettings(raw);
  const tournament = s.kind === 'tournament';
  const players = info?.players ?? 0;
  const signup = normalizeSignup(raw.signup);
  const state = signupState(raw.signup, players, now);
  const sections = [];

  sections.push({
    title: 'Format',
    rows: [
      ['Who', describeLeague(s).split(' · ')[0]],
      ['Scoring', shortFormat(s)],
      ['Handicaps', handicapText(s)],
      ['Points', stablefordText(s)],
      tournament && ['Rounds', s.rounds > 1 ? `${s.rounds} rounds` : 'One day'],
      raw.flights?.count > 1 && ['Flights', `${raw.flights.count} flights by handicap`],
    ].filter((r) => r && r[1]),
  });

  const pay = payoutText(raw.payouts, players);
  if (pay)
    sections.push({
      title: 'Entry and payouts',
      rows: [
        ['Entry fee', pay.entry],
        ['Pot', pay.purse],
        ['Pays', pay.places],
      ],
    });

  for (const [i, r] of (info?.rounds ?? []).entries()) {
    const multi = info.rounds.length > 1;
    sections.push({
      title: multi ? r.name || `Round ${i + 1}` : 'The round',
      rows: [
        ['Day', r.date ? shortDate(r.date) : 'Not set yet'],
        ['Course', r.course?.name],
        ['Tees', courseText(r.course)],
        r.format && ['Format', roundFormatText(r.format, r.course?.holes || 18)],
        ['Tee times', teeTimeText(r.teeSheet) ?? 'Not set yet'],
        r.status === 'final' && ['Status', 'Final'],
      ].filter((x) => x && x[1]),
    });
  }
  if (!info?.rounds && info?.firstRound)
    sections.push({
      title: 'First round',
      rows: [
        ['Day', shortDate(info.firstRound.date)],
        ['Course', info.firstRound.course],
      ].filter((x) => x[1]),
    });

  sections.push({
    title: 'Sign-up',
    rows: [
      ['Field', signupCount(players, state.spotsLeft)],
      signup.limit && ['Spots', `${signup.limit} in all`],
      signup.closesAt && ['Closes', new Date(signup.closesAt).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })],
      !state.open && ['Open?', 'No'],
    ].filter(Boolean),
  });

  return { title: info?.name ?? '', kind: tournament ? 'Tournament' : 'League', sections };
}
