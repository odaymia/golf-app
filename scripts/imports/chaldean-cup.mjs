// One-off: the Chaldean Cup (an annual Ryder Cup, Team Blue vs Team White,
// gross match play) from Golf Genius into Scribble as an annual tournament:
// 2023, 2024 and 2025 as finished years, 2026 as the current year with every
// round final (so its organizer sees "Run it again for 2027").
//
//   node scripts/imports/chaldean-cup.mjs <notes-folder> <organizer-email> "<organizer name>" > chaldean-cup.sql
//
// Reads ryder-cup-<year>.md from the notes folder (transcribed from Golf
// Genius; see chaldean-parse.mjs; other spellings of a name in
// aliases.json there), scores every match with the app's own
// engine and stops if any result or year's total differs from the notes.
// The SQL makes the tournament (organizer = the account with that email,
// everyone else a name-only spot that joining with the invite code, or
// "This is…", links to its person). Refuses to run twice. Keep the output out
// of the repo (it has the email in it).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { parseYear, setAliases } from './chaldean-parse.mjs';
import { leagueSettings } from '../../src/lib/league/format.js';
import { computeLeague } from '../../src/lib/league/season.js';
import { seasonSummary } from '../../src/lib/league/seasons.js';

const [notes, email, ORGANIZER] = process.argv.slice(2); // ORGANIZER: their name in the notes
if (!notes || !email || !ORGANIZER) {
  console.error('Usage: node scripts/imports/chaldean-cup.mjs <notes-folder> <organizer-email> "<organizer name>"');
  process.exit(1);
}
const aliases = path.join(notes, 'aliases.json');
if (fs.existsSync(aliases)) setAliases(JSON.parse(fs.readFileSync(aliases, 'utf8')));
const NAME = 'Chaldean Cup';
const BLUE = 'Team Blue';
const WHITE = 'Team White';

// Stable ids: running it again gives the same SQL.
const sid = (...k) => {
  const h = crypto.createHash('sha1').update(`chaldean-cup:${k.join(':')}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-${((parseInt(h[16], 16) & 3) | 8).toString(16)}${h.slice(17, 20)}-${h.slice(20, 32)}`;
};

// Courses (OpenGolfAPI ids, so ratings and photos line up with the course
// pages). Desert Willow's pars and hole handicaps are from the club's own
// scorecards (the open data has wrong pars there); the others are the open
// data's. Tee: the men's Blue (Desert Willow: the set that plays as Blue).
const COURSES = {
  mountainView: {
    key: 'oga-34de22a8-e8b8-4309-9dbf-609dbafe7ce1', name: 'Mountain View At Desert Willow Golf Resort',
    par: [4, 4, 4, 4, 3, 5, 4, 3, 5, 4, 3, 5, 3, 4, 4, 4, 4, 5],
    hcp: [3, 7, 1, 9, 5, 11, 13, 17, 15, 10, 4, 18, 14, 2, 6, 8, 16, 12],
    tee: { name: 'Blue', rating: 71.2, slope: 128 },
  },
  firecliff: {
    key: 'oga-c842fde0-22c6-468b-8a63-85e01c7bb0d0', name: 'Firecliff At Desert Willow Golf Resort',
    par: [5, 4, 3, 4, 4, 4, 5, 3, 4, 4, 4, 4, 5, 3, 4, 4, 3, 5],
    hcp: [11, 9, 15, 1, 5, 13, 7, 17, 3, 2, 6, 8, 12, 16, 18, 10, 4, 14],
    tee: { name: 'Blue', rating: 72.1, slope: 136 },
  },
  bermudaDunes: {
    key: 'oga-9549c84b-e95c-4032-a26e-1fc68d889c9c', name: 'First Nine Second Nine At Bermuda Dunes Country Club',
    par: [5, 4, 4, 3, 4, 4, 3, 5, 4, 4, 4, 3, 5, 4, 4, 4, 3, 5],
    hcp: [15, 1, 3, 7, 11, 9, 13, 17, 5, 4, 6, 18, 14, 10, 8, 2, 12, 16],
    tee: { name: 'Blue', rating: 71.5, slope: 128 },
  },
  nicklaus: {
    key: 'oga-240479b3-b7ae-4981-8402-059af56e3c0b', name: 'Pga West Jack Nicklaus Tournament Course',
    par: [4, 4, 3, 5, 4, 4, 5, 3, 4, 4, 5, 3, 4, 4, 5, 4, 3, 4],
    hcp: [5, 11, 15, 13, 1, 7, 17, 9, 3, 14, 18, 10, 8, 16, 2, 6, 12, 4],
    tee: { name: 'Blue', rating: 72.2, slope: 134 },
  },
  stadium: {
    key: 'oga-a3eb4392-fa9b-465b-b5d3-faa9a0147a12', name: 'The Stadium Course At Pga West',
    par: [4, 4, 4, 3, 5, 3, 4, 5, 4, 4, 5, 4, 3, 4, 4, 5, 3, 4],
    hcp: [9, 15, 3, 17, 7, 5, 11, 13, 1, 6, 8, 18, 10, 12, 4, 16, 14, 2],
    tee: { name: 'Blue', rating: 73.1, slope: 140 },
  },
  classicClub: {
    key: 'oga-5283f5f6-5ded-4ac0-b16e-51e6cf4ead6f', name: 'The Classic Club',
    par: [4, 3, 4, 5, 4, 3, 4, 4, 5, 4, 4, 3, 4, 5, 4, 4, 3, 5],
    hcp: [15, 17, 7, 5, 9, 13, 3, 11, 1, 4, 6, 16, 12, 8, 14, 10, 18, 2],
    tee: { name: 'Blue', rating: 72.9, slope: 135 },
  },
  silverRock: {
    key: 'oga-475f1369-92d1-46b8-be3f-2b005646349b', name: 'Silverrock Resort',
    par: [4, 5, 3, 4, 4, 4, 5, 3, 4, 4, 3, 5, 3, 5, 4, 3, 5, 4],
    hcp: [7, 9, 17, 13, 11, 1, 3, 15, 5, 14, 12, 4, 18, 8, 6, 10, 2, 16],
    tee: { name: 'Blue', rating: 70.6, slope: 129 },
  },
};

// Each year's five rounds: day, course, holes, format, points per match.
const front = [1, 9];
const back = [10, 18];
const all = [1, 18];
const R = (date, course, holes, format, points = 1) => ({ date, course, holes, format, points });
const YEARS = {
  2023: [
    R('2023-03-23', 'mountainView', front, 'fourball'),
    R('2023-03-23', 'mountainView', back, 'fourball'),
    R('2023-03-24', 'bermudaDunes', front, 'shamble'),
    R('2023-03-24', 'bermudaDunes', back, 'shamble'),
    R('2023-03-25', 'nicklaus', all, 'singles', 2),
  ],
  2024: [
    // The notes say Firecliff; the scores only fit Mountain View's pars
    // (Golf Genius colored them that way), so Mountain View it is.
    R('2024-05-15', 'mountainView', front, 'fourball'),
    R('2024-05-15', 'mountainView', back, 'fourball'),
    R('2024-05-16', 'classicClub', front, 'shamble'),
    R('2024-05-16', 'classicClub', back, 'shamble'),
    R('2024-05-17', 'nicklaus', all, 'singles', 2),
  ],
  2025: [
    R('2025-05-07', 'firecliff', front, 'fourball'),
    R('2025-05-07', 'firecliff', back, 'fourball'),
    R('2025-05-08', 'nicklaus', front, 'shamble'),
    R('2025-05-08', 'nicklaus', back, 'shamble'),
    R('2025-05-09', 'stadium', all, 'singles', 2),
  ],
  2026: [
    R('2026-05-05', 'firecliff', front, 'shamble'),
    R('2026-05-05', 'firecliff', back, 'shamble'),
    // "Silverado" in the notes: SilverRock in La Quinta (the scores fit its pars).
    R('2026-05-06', 'silverRock', front, 'shamble'),
    R('2026-05-06', 'silverRock', back, 'shamble'),
    R('2026-05-07', 'classicClub', all, 'singles', 2),
  ],
};
// Final scores the owner confirmed.
const FINALS = {
  2023: { [BLUE]: 16.5, [WHITE]: 23.5 },
  2024: { [BLUE]: 20.5, [WHITE]: 19.5 },
  2025: { [BLUE]: 21, [WHITE]: 27 },
  2026: { [BLUE]: 25.5, [WHITE]: 14.5 },
};
const CURRENT = 2026;

const settings = leagueSettings({
  kind: 'tournament',
  annual: true,
  unit: 'ryder',
  scoring: 'match',
  net: false,
  sides: [BLUE, WHITE],
  sideColors: ['blue', 'black'],
  rounds: 5,
  fieldSize: 20,
});

const problems = [];
const margins = [];
const people = new Map(); // name -> member id
const memberId = (name) => {
  if (!people.has(name)) people.set(name, sid('member', name));
  return people.get(name);
};

const years = {};
for (const [year, plan] of Object.entries(YEARS)) {
  const rounds = parseYear(fs.readFileSync(path.join(notes, `ryder-cup-${year}.md`), 'utf8'), year);
  if (rounds.length !== plan.length) problems.push(`${year}: ${rounds.length} rounds in the notes, ${plan.length} planned`);
  const team = {}; // member id -> side this year
  const names = {};
  const events = [];
  const scores = {};
  const expected = {};
  rounds.forEach((round, i) => {
    const p = plan[i];
    const c = COURSES[p.course];
    const id = sid('event', year, String(i + 1));
    const ev = {
      id,
      name: `Round ${i + 1}`,
      date: p.date,
      course: { key: c.key, name: c.name, holes: c.par.map((par, h) => ({ par, hcp: c.hcp[h] })), tee: c.tee },
      status: 'final',
      matchFormat: p.format,
      matchPoints: p.points,
      matchups: [],
      order: i,
    };
    scores[id] = {};
    for (const m of round.matches) {
      const holes = m.holes ?? p.holes;
      // Team Blue first, like the tournament's sides.
      const sides = [...m.sides].sort((a, b) => (a.side === BLUE ? -1 : b.side === BLUE ? 1 : 0));
      if (sides[0].side !== BLUE || sides[1].side !== WHITE) problems.push(`${year} R${i + 1}: a match isn't Blue vs White: ${m.line}`);
      const ids = sides.map((s) =>
        s.players.map((pl) => {
          const mid = memberId(pl.name);
          names[mid] = pl.name;
          if (team[mid] && team[mid] !== s.side) problems.push(`${year}: ${pl.name} plays for both sides`);
          team[mid] = s.side;
          if (scores[id][mid]) problems.push(`${year} R${i + 1}: ${pl.name} is in two matches`);
          const card = Array(18).fill(null);
          const width = holes[1] - holes[0] + 1;
          if (pl.scores.length > width) problems.push(`${year} R${i + 1}: ${pl.name} has ${pl.scores.length} scores for ${width} holes`);
          pl.scores.forEach((g, k) => (card[holes[0] - 1 + k] = g));
          scores[id][mid] = card;
          return mid;
        }),
      );
      const size = p.format === 'singles' ? 1 : 2;
      if (ids.some((s) => s.length !== size)) problems.push(`${year} R${i + 1}: wrong number of players: ${m.line}`);
      const winner = m.result.winner === BLUE ? 'A' : m.result.winner === WHITE ? 'B' : 'halved';
      const mu = {
        sides: ids,
        format: p.format,
        holes,
        ...(sides.some((s) => s.teamScore) ? { teamScore: true } : {}),
        ...(m.result.conceded ? { conceded: winner } : {}),
      };
      ev.matchups.push(mu);
      expected[`${id}:${ev.matchups.length - 1}`] = { winner, text: m.result.text, line: m.line, conceded: m.result.conceded };
    }
    events.push(ev);
  });
  const members = Object.keys(team).map((mid) => ({ id: mid, name: names[mid], team: team[mid], index: null, userId: names[mid] === ORGANIZER ? '@@OWNER@@' : null }));

  // Score it the app's way and check every match and the final.
  const computed = computeLeague({ settings, members, events, scores });
  for (const ev of events) {
    const result = computed.results[ev.id];
    if (result.matches.length !== ev.matchups.length) problems.push(`${year} ${ev.name}: only ${result.matches.length} of ${ev.matchups.length} matches scored`);
    result.matches.forEach((mt, k) => {
      const want = expected[`${ev.id}:${k}`];
      if (mt.result !== want.winner) {
        problems.push(`${year} ${ev.name} match ${k + 1}: app says ${mt.result}, notes say ${want.winner}\n   ${want.line}`);
        return;
      }
      if (want.conceded || mt.result === 'halved') return;
      const s = mt.status;
      const got = s.closedOut && s.remaining > 0 ? `${Math.abs(s.up)}&${s.remaining}` : `${Math.abs(s.up)} up`;
      const margin = /(\d+)\s*&\s*(\d+)/.exec(want.text) ?? /(\d+)\s*up/i.exec(want.text);
      const wanted = margin[2] ? `${margin[1]}&${margin[2]}` : `${margin[1]} up`;
      // The winner is what counts; a margin in the notes is often Golf
      // Genius's count after 18 (it plays on past the closeout).
      if (got !== wanted) margins.push(`${year} ${ev.name} match ${k + 1}: ${got} by the scores (notes: ${wanted})`);
    });
  }
  const totals = Object.fromEntries(computed.standings.map((r) => [r.key, r.total]));
  for (const side of [BLUE, WHITE]) {
    if (totals[side] !== FINALS[year][side]) problems.push(`${year}: ${side} ${totals[side]}, should be ${FINALS[year][side]}`);
  }
  const summary = seasonSummary({ league: { settings }, members, events, scores }, { settings, ...computed });
  years[year] = { members, events, scores, summary, totals };
}

if (problems.length) {
  console.error(`Not written, ${problems.length} problem(s):\n- ${problems.join('\n- ')}`);
  process.exit(1);
}

// Everyone who ever played: this year's side and whether they're in this
// year's field; the rest stay in the tournament's history only.
const now = Object.fromEntries(years[CURRENT].members.map((m) => [m.id, m.team]));
const members = [...people].map(([name, id]) => ({ id, name, team: now[id] ?? null, plays: !!now[id], owner: name === ORGANIZER }));
if (!members.some((m) => m.owner)) throw new Error(`${ORGANIZER} isn't in the notes`);

const doc = JSON.stringify({
  settings,
  members,
  seasons: Object.entries(years).map(([year, y], i) => ({
    id: sid('season', year),
    number: i + 1,
    name: year,
    current: Number(year) === CURRENT,
    started: `${y.events[0].date} 07:00-07`,
    ended: `${y.events.at(-1).date} 18:00-07`,
    summary: Number(year) === CURRENT ? null : y.summary,
    events: y.events.map((e) => ({
      id: e.id,
      name: e.name,
      date: e.date,
      course: e.course,
      matchups: e.matchups,
      matchFormat: e.matchPoints > 1 ? `${e.matchFormat}@${e.matchPoints}` : e.matchFormat,
      at: `${e.date} 07:00-07`,
      order: e.order,
      scores: y.scores[e.id],
    })),
  })),
});
if (doc.includes('$doc$') || email.includes("'") || ORGANIZER.includes("'")) throw new Error('Unexpected quote in the data');

if (margins.length) console.error(`Margins worked out from the scores, different from the notes:\n- ${margins.join('\n- ')}`);
console.error(
  Object.entries(years)
    .map(([year, y]) => `${year}: ${BLUE} ${y.totals[BLUE]} – ${y.totals[WHITE]} ${WHITE} (${y.events.reduce((n, e) => n + e.matchups.length, 0)} matches, all checked)`)
    .join('\n'),
);

console.log(`-- ${NAME}: 2023-2026 from Golf Genius, as an annual tournament.
-- Paste into Supabase: SQL Editor -> New query -> Run. Needs leagues.sql,
-- watchers.sql, invites.sql, ryder_scoring.sql and league_seasons.sql.
-- Made by scripts/imports/chaldean-cup.mjs. Refuses to run twice.
--   * The organizer is the account with the email below (linked to the
--     "${ORGANIZER}" spot). Everyone else is a name-only spot: joining with
--     the invite code under the same name links them, or use "This is…".
--   * 2023, 2024 and 2025 are finished years; 2026 is the current year with
--     every round final.
do $body$
declare
  v_league uuid := '${sid('league')}';
  v_owner uuid;
  v_doc text := $doc$${doc}$doc$;
  d jsonb;
  m jsonb;
  s jsonb;
  ev jsonb;
  sc record;
  v_code text;
  v_current uuid;
  alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  if exists (select 1 from leagues where id = v_league) then
    raise exception 'The ${NAME} is already imported';
  end if;
  select id into v_owner from auth.users where lower(email) = lower('${email}');
  if v_owner is null then raise exception 'No Scribble account with that email'; end if;
  d := replace(v_doc, '@@OWNER@@', v_owner::text)::jsonb;

  loop
    v_code := '';
    for i in 1..6 loop
      v_code := v_code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from leagues where invite_code = v_code);
  end loop;
  -- An annual tournament: the leagues_first_season trigger makes its first
  -- year, which becomes 2026 below.
  insert into leagues (id, name, invite_code, settings, created_by)
  values (v_league, '${NAME}', v_code, d -> 'settings', v_owner);
  select id into v_current from league_seasons where league_id = v_league and ended_at is null;
  if v_current is null then raise exception 'No current year (run league_seasons.sql first)'; end if;

  for m in select * from jsonb_array_elements(d -> 'members') loop
    insert into league_members (id, league_id, user_id, name, team, role, plays)
    values ((m ->> 'id')::uuid, v_league,
            case when (m ->> 'owner')::boolean then v_owner end,
            m ->> 'name', m ->> 'team',
            case when (m ->> 'owner')::boolean then 'commissioner' else 'member' end,
            (m ->> 'plays')::boolean);
  end loop;

  update league_seasons set number = 1000 where id = v_current; -- out of the way of 1-3
  perform set_config('scribble.seasons', 'on', true);
  for s in select * from jsonb_array_elements(d -> 'seasons') loop
    if (s ->> 'current')::boolean then
      update league_seasons set id = (s ->> 'id')::uuid, number = (s ->> 'number')::int, name = s ->> 'name',
             started_at = (s ->> 'started')::timestamptz
       where id = v_current;
    else
      insert into league_seasons (id, league_id, number, name, settings, summary, started_at, ended_at, ended_by)
      values ((s ->> 'id')::uuid, v_league, (s ->> 'number')::int, s ->> 'name', d -> 'settings', s -> 'summary',
              (s ->> 'started')::timestamptz, (s ->> 'ended')::timestamptz, v_owner);
    end if;
    for ev in select * from jsonb_array_elements(s -> 'events') loop
      insert into league_events (id, league_id, name, event_date, course, matchups, status, match_format, season_id, past, created_at)
      values ((ev ->> 'id')::uuid, v_league, ev ->> 'name', (ev ->> 'date')::date, ev -> 'course', ev -> 'matchups',
              'final', ev ->> 'matchFormat', (s ->> 'id')::uuid, not (s ->> 'current')::boolean,
              (ev ->> 'at')::timestamptz + make_interval(mins => (ev ->> 'order')::int));
      for sc in select key, value from jsonb_each(ev -> 'scores') loop
        insert into event_scores (event_id, member_id, league_id, gross, updated_by)
        values ((ev ->> 'id')::uuid, sc.key::uuid, v_league,
                array(select x::smallint from jsonb_array_elements_text(sc.value) x), v_owner);
      end loop;
    end loop;
  end loop;
  perform set_config('scribble.seasons', '', true);
end
$body$;

select l.name, l.invite_code as "invite code",
       (select count(*) from league_seasons s where s.league_id = l.id) as years,
       (select count(*) from league_events e where e.league_id = l.id) as rounds,
       (select count(*) from league_members m where m.league_id = l.id) as players
  from leagues l where l.id = '${sid('league')}';`);
