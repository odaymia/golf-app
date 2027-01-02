// The League rules page: what the league's settings already say (format,
// scoring, payouts: always worked out from the settings, so never out of
// date), then the organizer's own rules, then what applies to anything else.
// Pure, tested. No handicap index is ever worked out here (GHIN rules).
//
// settings.rules = { answers: { questionKey: optionKey }, items: [{ id, q,
//   section, text }], fallback: bool, updatedAt }
//   q: the question a rule was drafted from, null = typed by the organizer.
import { ballsCounted, SCORING, SEASONS, tableForTier, teamScoreHelp } from './format.js';
import { STABLEFORD_RESULTS, BONUS_RESULTS, normalizeScoring } from '../games/stableford.js';
import { leagueFeeCents } from './fees.js';
import { computePayoutsCents, normalizePayouts, ordinal, purseCents } from './payouts.js';
import { describePlayoffs, playoffsAllowed, TIEBREAKS } from './playoffs.js';
import { dollarsToCents, formatMoney } from '../games/money.js';

export const MAX_RULE_LENGTH = 600;
export const MAX_RULES = 60;

export const RULE_SECTIONS = {
  course: 'On the course',
  scores: 'Gimmes and big numbers',
  pace: 'Tees, pace and gear',
  day: 'Round day',
  own: 'More league rules',
};

export const FALLBACK_RULE = 'Anything not covered here goes by the local rules of the course we’re playing, then the USGA Rules of Golf.';

// The questions, a page per section. options: [key, button, the rule it writes].
export const RULE_QUESTIONS = [
  {
    key: 'white', section: 'course', ask: 'A ball goes past the white stakes (out of bounds)',
    options: [
      ['red', 'Drop, 1 stroke', 'White stakes are treated as red stakes. Add one penalty stroke and drop near where the ball crossed the line, no closer to the hole. You can’t hit from beyond the white stakes, even if you find your ball.'],
      ['two', 'Drop, 2 strokes', 'Out of bounds (white stakes): add two penalty strokes and drop in the fairway even with where the ball went out. No going back to hit again.'],
      ['book', 'Hit again', 'Out of bounds (white stakes): add one penalty stroke and hit again from the same spot. If it’s close, hit a provisional ball first.'],
    ],
  },
  {
    key: 'lost', section: 'course', ask: 'A ball is lost',
    options: [
      ['one', 'Drop, 1 stroke', 'Lost ball: look for up to three minutes, then add one penalty stroke and drop near where it was last seen.'],
      ['two', 'Drop, 2 strokes', 'Lost ball: look for up to three minutes, then add two penalty strokes and drop in the fairway even with where it was lost.'],
      ['book', 'Hit again', 'Lost ball: look for up to three minutes, then add one penalty stroke and hit again from the same spot. If it might be lost, hit a provisional ball first.'],
    ],
  },
  {
    key: 'lie', section: 'course', ask: 'Can you move your ball to a better lie?',
    options: [
      ['no', 'Never', 'Play the ball as it lies. No moving it to a better spot.'],
      ['fairway', 'In the fairway', 'In your own fairway you may lift, clean and place the ball within one club length, no closer to the hole. Everywhere else, play it as it lies.'],
      ['all', 'Fairway and rough', 'In the fairway and rough you may lift, clean and place the ball within one club length, no closer to the hole. Not in bunkers or penalty areas.'],
    ],
  },
  {
    key: 'divot', section: 'course', ask: 'Ball in a divot or a footprint in the sand',
    options: [
      ['play', 'Play it', 'A ball in a divot or a footprint is played as it lies.'],
      ['free', 'Free move', 'A ball in a fairway divot or a footprint in a bunker may be moved without penalty to the nearest good spot, no closer to the hole. In a bunker it stays in the bunker.'],
    ],
  },
  {
    key: 'gimmes', section: 'scores', ask: 'Gimmes',
    options: [
      ['none', 'No gimmes', 'No gimmes. Putt everything out.'],
      ['leather', 'Inside the leather', 'Putts inside the leather (the length from the hole to the bottom of a putter’s grip) are good. Count the stroke and pick up.'],
      ['two', 'Inside 2 feet', 'Putts inside two feet are good. Count the stroke and pick up.'],
      ['given', 'Only if given', 'A putt is only good if your opponent gives it to you. Count the stroke and pick up.'],
    ],
  },
  {
    key: 'mulligans', section: 'scores', ask: 'Mulligans',
    options: [
      ['none', 'None', 'No mulligans.'],
      ['first', 'One on the first tee', 'One mulligan on the first tee only. If you hit it, you play it.'],
      ['nine', 'One each nine', 'One mulligan each nine, off the tee only. If you hit it, you play it.'],
    ],
  },
  {
    key: 'max', section: 'scores', ask: 'Most you can take on a hole', note: 'Scribble doesn’t stop a higher score, so enter the most allowed.',
    options: [
      ['none', 'No limit', 'There’s no maximum score on a hole. Finish every hole.'],
      ['double', 'Double par', 'The most you can take on a hole is double par (6 on a par 3, 8 on a par 4, 10 on a par 5). Pick up when you get there.'],
      ['triple', 'Triple bogey', 'The most you can take on a hole is triple bogey. Pick up when you get there.'],
    ],
  },
  {
    key: 'tees', section: 'pace', ask: 'Which tees?',
    options: [
      ['same', 'Everyone the same', 'Everyone plays the tees set for the round.'],
      ['own', 'Your choice, all season', 'Pick your tees before your first round and play them all season.'],
      ['ask', 'Ask the organizer', 'Everyone plays the tees set for the round unless the organizer OKs different ones before you tee off.'],
    ],
  },
  {
    key: 'pace', section: 'pace', ask: 'Pace of play',
    options: [
      ['ready', 'Ready golf', 'Play ready golf: if you’re ready and it’s safe, hit.'],
      ['keepup', 'Ready golf, keep up', 'Play ready golf: if you’re ready and it’s safe, hit. Keep up with the group in front. If you fall a hole behind, pick up and catch up.'],
    ],
  },
  {
    key: 'rangefinder', section: 'pace', ask: 'Rangefinders and GPS',
    options: [
      ['distance', 'Distance only', 'Rangefinders and GPS are fine for distance. Turn slope off.'],
      ['slope', 'Slope is fine too', 'Rangefinders and GPS are fine, slope included.'],
      ['no', 'Not allowed', 'No rangefinders or GPS.'],
    ],
  },
  {
    key: 'late', section: 'day', ask: 'Someone misses their tee time',
    options: [
      ['out', 'Out for the day', 'Be ready at your tee time. If you miss it, you’re out for the day.'],
      ['join', 'Join on the next hole', 'Be ready at your tee time. If you’re late, join your group at the start of the next hole and take double par on any hole you missed.'],
    ],
  },
  {
    key: 'missed', section: 'day', ask: 'Someone can’t make a round',
    options: [
      ['none', 'No makeups', 'Rounds can’t be made up. If you miss one, it’s missed.'],
      ['week', 'Make it up in a week', 'You can make up a missed round within seven days, on the same course and tees, with someone from the league keeping score.'],
      ['before', 'Play it early', 'If you can’t make a round, you can play it early, on the same course and tees, with someone from the league keeping score. Tell the organizer first.'],
    ],
  },
  {
    key: 'rain', section: 'day', ask: 'Bad weather stops a round',
    options: [
      ['redo', 'Play it another day', 'If weather stops a round before every group finishes, it doesn’t count. The organizer picks a new day.'],
      ['call', 'Organizer decides', 'If weather stops a round, the organizer decides whether it’s finished later, played again or doesn’t count.'],
    ],
  },
  {
    key: 'dispute', section: 'day', ask: 'A disagreement about a rule',
    options: [
      ['group', 'The group decides', 'Settle it in your group before you tee off on the next hole. If you can’t agree, the organizer decides and that’s final.'],
      ['organizer', 'The organizer decides', 'The organizer decides, and that’s final.'],
    ],
  },
];

const option = (q, key) => q.options.find(([k]) => k === key);
// The rule an answer writes, or null.
export const draftText = (qKey, answer) => {
  const q = RULE_QUESTIONS.find((x) => x.key === qKey);
  return (q && option(q, answer)?.[2]) ?? null;
};
// The question pages, in order: [{ section, short, title, questions }].
const PAGES = [['course', 'Course'], ['scores', 'Scores'], ['pace', 'Pace'], ['day', 'Round day']];
export const QUESTION_PAGES = PAGES.map(([section, short]) => ({ section, short, title: RULE_SECTIONS[section], questions: RULE_QUESTIONS.filter((q) => q.section === section) }));

const cleanText = (t) => String(t ?? '').trim().slice(0, MAX_RULE_LENGTH);

// Saved rules -> complete rules (unknown answers and blank rules dropped).
export function normalizeRules(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const answers = Object.fromEntries(Object.entries(r.answers ?? {}).filter(([q, a]) => draftText(q, a)));
  const items = (Array.isArray(r.items) ? r.items : [])
    .map((x, i) => ({ id: String(x?.id ?? i), q: x?.q ?? null, section: RULE_SECTIONS[x?.section] ? x.section : 'own', text: cleanText(x?.text) }))
    .filter((x) => x.text)
    .slice(0, MAX_RULES);
  return { answers, items, fallback: r.fallback !== false, updatedAt: r.updatedAt ?? null };
}

// Answers -> rules. Only questions whose answer changed are written again:
// wording the organizer edited, rules they removed and rules they typed stay.
export function draftRules(rules, answers) {
  const items = [];
  for (const q of RULE_QUESTIONS) {
    const text = draftText(q.key, answers[q.key]);
    if (answers[q.key] === rules.answers[q.key]) items.push(...rules.items.filter((x) => x.q === q.key));
    else if (text) items.push({ id: q.key, q: q.key, section: q.section, text });
  }
  return { ...rules, answers: { ...answers }, items: [...items, ...rules.items.filter((x) => !RULE_QUESTIONS.some((q) => q.key === x.q))] };
}

// The organizer's rules by section, for reading: [{ key, title, items }].
export const rulesBySection = (rules) =>
  Object.entries(RULE_SECTIONS)
    .map(([key, title]) => ({ key, title, items: rules.items.filter((x) => x.section === key) }))
    .filter((x) => x.items.length);

// --- What the settings say ---------------------------------------------------

function payoutLine(label, raw) {
  const cfg = normalizePayouts(raw);
  if (!cfg.on) return null;
  const fixed = cfg.purse !== '' && Number(cfg.purse) > 0;
  const pcts = cfg.places.filter((p) => p > 0); // a 0% place isn't a place
  const sum = pcts.reduce((a, b) => a + b, 0) || 1;
  const amounts = fixed ? computePayoutsCents({ purseCents: purseCents(cfg, 0), places: pcts }, pcts.map((_, i) => ({ key: String(i), position: i + 1 }))).amounts : null;
  const places = pcts.map((p, i) => `${ordinal(i + 1)} ${amounts ? formatMoney(amounts[i]) : `${Math.round((p / sum) * 1000) / 10}%`}`).join(', ');
  const from = fixed ? `${formatMoney(purseCents(cfg, 0))} purse` : `${formatMoney(Math.max(0, dollarsToCents(cfg.entry)))} each goes in`;
  return [label, pcts.length === 1 ? `${from}. Winner takes all.` : `${from}. ${places}.`];
}

const signed = (n) => (n > 0 ? `+${n}` : String(n));

// Everything the settings decide: [{ title, rows: [[label, text]], table? }],
// table: { head, rows }.
export function leagueFacts(s) {
  const out = [];
  const match = s.scoring === 'match';
  const ryder = s.unit === 'ryder';
  const sf = normalizeScoring(s.stableford);
  out.push({
    title: 'Format and scoring',
    rows: [
      ['Who plays', ryder ? `Two teams: ${s.sides[0]} vs ${s.sides[1]}` : s.unit === 'teams' ? `Teams of ${s.teamSize}` : 'Singles, everyone for themselves'],
      ['Each round', s.scoring === 'stableford' ? 'Stableford. You earn points on every hole, and the most points wins.' : `${SCORING[s.scoring].label}. ${SCORING[s.scoring].help}`],
      s.unit === 'teams' && !match && ['Team score', teamScoreHelp(ballsCounted(s.teamScore, s.teamSize) === s.teamSize ? 'aggregate' : s.teamScore, s.teamSize)],
      s.unit === 'teams' && match && ['Team score', 'Best ball: each team’s best score counts on every hole.'],
      [
        'Handicaps',
        s.net
          ? [`Net. Strokes come from ${s.handicap.allowance}% of each player’s handicap`, s.handicap.maxHandicap != null && `up to ${s.handicap.maxHandicap}`, match && s.handicap.offLow && 'off the low player in each match'].filter(Boolean).join(', ') + '.'
          : 'Gross. Everyone plays off their real score.',
      ],
    ].filter(Boolean),
  });
  if (s.scoring === 'stableford')
    out.push({
      title: 'Stableford points',
      rows: [],
      table: {
        head: [s.net ? 'Net score on a hole' : 'Score on a hole', 'Points'],
        rows: [...STABLEFORD_RESULTS.map(([k, label]) => [label, String(sf.points[k])]), ...(sf.bonusOn ? BONUS_RESULTS.filter(([k]) => sf.bonus[k]).map(([k, label]) => [`${label} bonus`, signed(sf.bonus[k])]) : [])],
      },
    });
  const rec = s.record;
  const major = tableForTier(s, 'major');
  out.push({
    title: 'Winning the season',
    rows: [
      s.season === 'points' && [SEASONS.points.label, 'You earn points for where you finish each round. Most points at the end wins. Ties split the points.'],
      s.season === 'cumulative' && [SEASONS.cumulative.label, s.scoring === 'stableford' ? 'All your Stableford points added up. Most points wins.' : 'Lowest average score wins.'],
      s.season === 'record' && [SEASONS.record.label, `A win is worth ${rec.win}, a tie ${rec.tie} and a loss ${rec.loss}. Most points wins.`],
      ryder && [SEASONS.ryder.label, 'Every match won earns points for your team, and a tied match splits them. Most points wins.'],
      (s.season === 'points' || s.season === 'cumulative') && ['Weeks that count', s.bestOf ? `Each player’s best ${s.bestOf}` : 'Every week'],
    ].filter(Boolean),
    ...(s.season === 'points' ? { table: { head: ['Finish', 'Points', 'Major'], rows: s.pointsTable.map((p, i) => [ordinal(i + 1), String(p), String(major[i])]) } } : {}),
  });
  const po = s.playoffs;
  if (playoffsAllowed(s) && po.on)
    out.push({
      title: 'Playoffs',
      rows: [
        ['Format', `${describePlayoffs(po)}.`],
        ['Ties', `${TIEBREAKS[po.tiebreak].label}.`],
      ],
    });
  const fee = leagueFeeCents(s);
  const back = s.missedRefund;
  const money = [
    fee > 0 && ['Season fee', `${formatMoney(fee)} per player, paid to the organizer.`],
    !match && payoutLine('Season payouts', s.payouts),
    !match && payoutLine(s.season === 'points' ? 'Every regular round' : 'Every round', s.roundPayouts?.regular),
    !match && s.season === 'points' && (payoutLine('Every major', s.roundPayouts?.major) ?? (normalizePayouts(s.roundPayouts?.regular).on && ['Majors', 'Pay like regular rounds.'])),
    playoffsAllowed(s) && po.on && payoutLine('Playoffs', po.payouts),
    back && ['Missed rounds', `${formatMoney(dollarsToCents(back.regular ?? 0))} back for each round missed${s.season === 'points' && back.major != null ? `, ${formatMoney(dollarsToCents(back.major))} for a major` : ''}.`],
  ].filter(Boolean);
  if (money.length) out.push({ title: 'Fee and payouts', rows: money });
  return out;
}
