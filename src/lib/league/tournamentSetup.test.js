import { describe, expect, it } from 'vitest';
import { blankCourse } from '../roundSetup.js';
import { defaultSplit, foursomesForMatches, splitMatchups, splitText } from './ryder.js';
import { leagueSettings, normalizeSettings } from './format.js';
import {
  courseChange,
  draftEvents,
  draftSettings,
  eventFormat,
  formatChange,
  newDraft,
  opensOnSetup,
  plannedRounds,
  REVIEW_STEP,
  roundTabs,
  setRound,
  stepProblems,
  teamChoices,
  teamType,
  uuid,
} from './tournamentSetup.js';

const course = (id, n = 18) => {
  const c = { ...blankCourse(), id, name: `${id} Golf Club` };
  return { ...c, holes: c.holes.slice(0, n).map((h, i) => ({ ...h, hcp: i + 1 })) };
};
const pick = (id, n) => ({ course: course(id, n), teeIdx: 0, notes: [] });
const draft = (settings = {}) => {
  const d = newDraft('2027-05-07');
  return { ...d, name: 'Member-Guest', settings: normalizeSettings({ ...d.settings, ...settings }) };
};

describe('rounds follow the one before until changed', () => {
  it('days run on from the first, and a later round can be the same day', () => {
    let d = draft({ rounds: 3 });
    expect(plannedRounds(d).map((r) => r.date)).toEqual(['2027-05-07', '2027-05-08', '2027-05-09']);
    d = setRound(d, 0, { date: '2027-06-01' });
    d = setRound(d, 1, { date: '2027-06-01' });
    expect(plannedRounds(d).map((r) => r.date)).toEqual(['2027-06-01', '2027-06-01', '2027-06-02']);
  });

  it('one course fills in every round; changing one leaves the rest', () => {
    let d = setRound(draft({ rounds: 3 }), 0, { pick: pick('north') });
    expect(plannedRounds(d).map((r) => [r.pick.course.id, r.sameAs])).toEqual([['north', null], ['north', 0], ['north', 0]]);
    d = setRound(d, 1, { pick: pick('south') });
    expect(plannedRounds(d).map((r) => r.pick.course.id)).toEqual(['north', 'south', 'south']);
    // Cleared to choose another: no course until one is picked, and the next
    // round goes back to following the first.
    d = setRound(d, 1, { pick: null });
    expect(plannedRounds(d).map((r) => r.pick?.course.id)).toEqual(['north', undefined, 'north']);
  });

  it('taking rounds away and back keeps what was entered', () => {
    let d = setRound(draft({ rounds: 3 }), 2, { name: 'The final', pick: pick('south') });
    d = { ...d, settings: { ...d.settings, rounds: 1 } };
    expect(plannedRounds(d)).toHaveLength(1);
    d = { ...d, settings: { ...d.settings, rounds: 3 } };
    expect(plannedRounds(d)[2]).toMatchObject({ name: 'The final', pick: { course: { id: 'south' } } });
  });

  it('formats default to four-ball with singles on the last day', () => {
    expect(plannedRounds(draft({ rounds: 3 })).map((r) => r.format)).toEqual(['fourball', 'fourball', 'singles']);
    expect(plannedRounds(draft({ rounds: 1 })).map((r) => r.format)).toEqual(['fourball']);
  });
});

describe('team types fit the format', () => {
  it('stroke play and Stableford: singles and teams; match play: Ryder Cup', () => {
    expect(teamChoices('stroke')).toEqual(['individual', 'teams2', 'teams4', 'teams8']);
    expect(teamChoices('stableford')).toEqual(['individual', 'teams2', 'teams4', 'teams8']);
    expect(teamChoices('match')).toEqual(['ryder']);
  });

  it('match play and back keeps the team type picked before', () => {
    const d = { ...draft(), team: 'teams4' };
    const match = { ...d, settings: { ...d.settings, scoring: 'match' } };
    expect(teamType(match)).toBe('ryder');
    expect(teamType({ ...match, settings: { ...match.settings, scoring: 'stroke' } })).toBe('teams4');
  });

  it.each([
    ['stroke', 'individual', { unit: 'individual', scoring: 'stroke' }],
    ['stableford', 'teams2', { unit: 'teams', teamSize: 2, scoring: 'stableford' }],
    ['stroke', 'teams4', { unit: 'teams', teamSize: 4, scoring: 'stroke' }],
    ['stroke', 'teams8', { unit: 'teams', teamSize: 8, scoring: 'stroke' }],
    ['match', 'individual', { unit: 'ryder', scoring: 'match' }],
  ])('%s + %s saves valid settings', (scoring, team, want) => {
    const d = draft();
    const s = draftSettings({ ...d, team, settings: { ...d.settings, scoring, fieldSize: 24, rounds: 2, payouts: { on: true } } });
    expect(s).toMatchObject({ ...want, kind: 'tournament', fieldSize: 24, rounds: 2, setupId: d.setupId });
    expect(leagueSettings(s)).toEqual(s); // survives being loaded again
    expect('payouts' in s).toBe(scoring !== 'match');
  });
});

describe('what each step needs', () => {
  it('a course and a day for every round, in order', () => {
    let d = draft({ rounds: 2 });
    expect(stepProblems(d, 2)).toEqual(['Round 1: pick a course.', 'Round 2: pick a course.']);
    d = setRound(d, 0, { pick: pick('north') });
    expect(stepProblems(d, 2)).toEqual([]);
    expect(stepProblems(setRound(d, 1, { date: '2027-05-01' }), 2)[0]).toMatch(/before the round above/);
    expect(stepProblems(setRound(d, 1, { date: '' }), 2)).toEqual(['Round 2: pick a day.']);
    const badTee = pick('odd');
    badTee.course.tees = [{ name: 'Red', rating: 30, slope: 113 }];
    expect(stepProblems(setRound(d, 1, { pick: badTee }), 2)).toEqual(['Round 2: Course rating looks off (55–85).']);
  });

  it('Ryder Cup teams need two names, only when it is a Ryder Cup', () => {
    const d = draft({ sides: ['Reds', ' Reds '] });
    expect(stepProblems(d, 4)).toEqual([]);
    expect(stepProblems({ ...d, settings: { ...d.settings, scoring: 'match' } }, 4)).toHaveLength(1);
  });

  it('enough players for at least two teams', () => {
    const d = { ...draft({ fieldSize: 8 }), team: 'teams8' };
    expect(stepProblems(d, 4)[0]).toMatch(/only one team of 8/);
    expect(stepProblems({ ...d, team: 'teams4' }, 4)).toEqual([]);
    expect(stepProblems({ ...d, settings: { ...d.settings, fieldSize: 16 } }, 4)).toEqual([]);
  });

  it('a name before it is created', () => {
    expect(stepProblems({ ...draft(), name: ' ' }, REVIEW_STEP)).toEqual(['Give the tournament a name.']);
    expect(stepProblems(draft(), REVIEW_STEP)).toEqual([]);
  });
});

describe('the rounds it creates', () => {
  it('stroke play: name, day, course and tee only', () => {
    let d = setRound(draft({ rounds: 2 }), 0, { pick: pick('north'), name: 'Friday' });
    d = setRound(d, 1, { name: '  ' });
    const events = draftEvents(d);
    expect(events).toMatchObject([
      { name: 'Friday', date: '2027-05-07', course: { key: 'north', tee: { name: 'White', rating: 72, slope: 113 } } },
      { name: 'Round 2', date: '2027-05-08', course: { key: 'north' } },
    ]);
    expect(events.every((e) => !('matchFormat' in e) && /^[0-9a-f-]{36}$/.test(e.id))).toBe(true);
    expect(draftEvents(d).map((e) => e.id)).toEqual(events.map((e) => e.id)); // same ids on a retry
  });

  it('match play: each round its own format and points', () => {
    let d = setRound(draft({ rounds: 3, unit: 'ryder' }), 0, { pick: pick('north'), format: 'scramble', points: 2 });
    d = setRound(d, 1, { format: 'split', points: 3 });
    expect(draftEvents(d).map((e) => [e.matchFormat, e.matchPoints])).toEqual([
      ['scramble', 2],
      [splitText(defaultSplit(18)), 1],
      ['singles', 1],
    ]);
  });

  it('a split plan follows the course’s number of holes', () => {
    let d = setRound(draft({ rounds: 1, unit: 'ryder' }), 0, { pick: pick('nine', 9), format: 'split', split: defaultSplit(18) });
    expect(plannedRounds(d)[0].split).toEqual(defaultSplit(9));
    expect(stepProblems(d, 3)).toEqual([]);
  });
});

const event = (patch = {}) => ({ id: 'e1', name: 'Round 1', date: '2027-05-07', status: 'scheduled', matchups: [], groups: [], course: { holes: course('north').holes }, matchFormat: null, matchPoints: 1, ...patch });

describe('a tab for each round', () => {
  const stroke = leagueSettings({ kind: 'tournament', rounds: 3 });
  const ryder = leagueSettings({ kind: 'tournament', unit: 'ryder', rounds: 1 });

  it('rounds in order, then the planned ones still missing', () => {
    const events = [event({ id: 'b', name: 'Sunday', date: '2027-05-08' }), event({ id: 'a', name: 'Saturday', groups: [['x']] })];
    expect(roundTabs(stroke, events).map((t) => [t.name, t.ready, !!t.event])).toEqual([
      ['Saturday', true, true],
      ['Sunday', false, true],
      ['Round 3', false, false],
    ]);
  });

  it('a Ryder Cup round is ready once it has matches, not just groups', () => {
    expect(roundTabs(ryder, [event({ groups: [['x']] })])[0].ready).toBe(false);
    expect(roundTabs(ryder, [event({ matchups: [{}] })])[0].ready).toBe(true);
  });

  it('opens on Set up until play starts', () => {
    const data = { events: [event()], scores: {} };
    expect(opensOnSetup({ ...stroke, rounds: 1 }, data)).toBe(true);
    expect(opensOnSetup({ ...stroke, rounds: 1 }, { ...data, scores: { e1: { m1: [4] } } })).toBe(false);
    expect(opensOnSetup({ ...stroke, rounds: 1 }, { ...data, events: [event({ groups: [['x']] })] })).toBe(false);
    expect(opensOnSetup(ryder, { ...data, scores: { e1: { m1: [4] } } })).toBe(true);
    expect(opensOnSetup(leagueSettings({}), data)).toBe(false); // leagues as before
  });
});

describe('changing a Ryder Cup round after it is created', () => {
  const fourball = event({ matchFormat: 'fourball', matchups: [{ sides: [['a', 'b'], ['c', 'd']], format: 'fourball' }] });

  it('2 vs 2 formats swap and keep the matches', () => {
    const { patch } = formatChange(fourball, { format: 'scramble', points: 2 });
    expect(patch).toMatchObject({ matchFormat: 'scramble', matchPoints: 2, matchups: [{ sides: [['a', 'b'], ['c', 'd']], format: 'scramble' }] });
    expect(formatChange(fourball, { format: 'fourball', points: 2 }).patch).toEqual({ matchFormat: 'fourball', matchPoints: 2 });
  });

  it('won’t turn 2 vs 2 matches into singles or a split round', () => {
    expect(formatChange(fourball, { format: 'singles' }).problem).toMatch(/2 vs 2/);
    expect(formatChange(fourball, { format: 'split', split: defaultSplit(18) }).problem).toMatch(/Remove/);
    expect(formatChange(event({ matchFormat: 'fourball' }), { format: 'singles' }).patch).toEqual({ matchFormat: 'singles', matchPoints: 1 });
  });

  it('new stretches, same pairs', () => {
    const segs = defaultSplit(18);
    const matchups = splitMatchups(['a', 'b'], ['c', 'd'], segs, 1);
    const split = event({ matchFormat: splitText(segs), matchups, groups: foursomesForMatches(matchups) });
    expect(eventFormat(split)).toMatchObject({ format: 'split' });
    const next = [{ from: 1, to: 9, format: 'scramble' }, { from: 10, to: 18, format: 'fourball' }];
    const { patch } = formatChange(split, { format: 'split', split: next });
    expect(patch.matchups.map((m) => [m.holes, m.sides])).toEqual([
      [[1, 9], [['a', 'b'], ['c', 'd']]],
      [[10, 18], [['a', 'b'], ['c', 'd']]],
    ]);
    expect(formatChange(split, { format: 'scramble' }).problem).toMatch(/Remove/);
    // A 9-hole course instead: the plan starts over on 9 holes.
    const moved = courseChange(split, pick('nine', 9));
    expect(moved.course.holes).toHaveLength(9);
    expect(moved.matchFormat).toBe(splitText(defaultSplit(9)));
    expect(Object.keys(courseChange(split, pick('south')))).toEqual(['course']);
  });
});

it('uuid is a real uuid', () => {
  expect(uuid()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});

describe('scoredPlayers', () => {
  it('counts only cards with a hole scored', async () => {
    const { scoredPlayers } = await import('./tournamentSetup.js');
    const scores = { e: { a: Array(18).fill(null), b: [4, ...Array(17).fill(null)], c: [] } };
    expect(scoredPlayers(scores, 'e')).toEqual(['b']);
    expect(scoredPlayers(scores, 'x')).toEqual([]);
  });
});
