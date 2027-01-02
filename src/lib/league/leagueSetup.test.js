import { describe, expect, it } from 'vitest';
import { leagueSettings, normalizeSettings } from './format.js';
import { changeDraft, draftSettings, draftView, leagueSteps, newLeagueDraft, REVIEW, stepProblems, TEAM_TYPES, teamType } from './leagueSetup.js';

const draft = (...patches) => patches.reduce(changeDraft, { ...newLeagueDraft(), name: 'Tuesday Night' });
// What the one-page builder saved after the same taps.
const oldBuilder = (...patches) => patches.reduce((s, p) => normalizeSettings({ ...s, ...p }), leagueSettings({}));
const keys = (d) => leagueSteps(d).map((x) => x.key);

describe('saves the same settings as the old one-page builder', () => {
  const pay = { on: true, entry: 20, purse: '', places: [60, 40] };
  const cases = {
    'untouched: net stroke play, season points': [],
    'Stableford season total, best 10 weeks': [{ fieldSize: 24 }, { scoring: 'stableford' }, { season: 'cumulative' }, { bestOf: 10 }],
    '2-player scramble, gross': [{ fieldSize: 16 }, { unit: 'teams' }, { teamSize: 2 }, { teamScore: 'scramble' }, { net: false }],
    'teams of 4, best 2, organizer names them': [{ unit: 'teams' }, { teamSize: 4 }, { teamScore: 'best2' }, { teamNames: false }],
    'singles match play, 3 for a win': [{ scoring: 'match' }, { record: { win: 3, tie: 1, loss: 0 } }, { handicap: { mode: 'index', allowance: 90, maxHandicap: 18, offLow: false } }],
    'team match play': [{ unit: 'teams' }, { scoring: 'match' }],
    'two big teams': [{ unit: 'ryder' }, { sides: ['Reds ', ' Blues'] }, { sideColors: ['red', 'green'] }],
    'custom points, majors double': [{ fieldSize: 4 }, { pointsPreset: 'even' }, { pointsPreset: 'custom', pointsTable: [10, 6, 3, 1] }, { majorMultiplier: 2 }],
    'payouts and playoffs': [{ payouts: pay }, { roundPayouts: { regular: pay, major: { ...pay, entry: 40 } } }, { playoffs: { on: true, format: 'elimination', qualifiers: 12, fields: [12, 8, 4] } }],
  };
  for (const [name, patches] of Object.entries(cases))
    it(name, () => {
      const old = oldBuilder(...patches);
      expect(draftSettings(draft(...patches))).toEqual({ ...old, sides: old.sides.map((x) => x.trim()) });
    });

  it('opening a saved league in the format page changes nothing', () => {
    for (const patches of Object.values(cases)) {
      const saved = draftSettings(draft(...patches, { fee: '150' }));
      expect(leagueSettings(saved)).toEqual(saved);
    }
  });
});

describe('steps', () => {
  it('only the ones that apply', () => {
    expect(keys(draft())).toEqual(['players', 'teams', 'scoring', 'season', 'handicaps', 'payouts', 'playoffs']);
    expect(keys(draft({ net: false }))).toEqual(['players', 'teams', 'scoring', 'season', 'payouts', 'playoffs']);
    expect(keys(draft({ scoring: 'match' }))).toEqual(['players', 'teams', 'scoring', 'handicaps', 'playoffs']);
    expect(keys(draft({ unit: 'ryder' }, { net: false }))).toEqual(['players', 'teams', 'scoring']);
  });

  it('team types', () => {
    for (const k of Object.keys(TEAM_TYPES)) expect(teamType(draftView(draft(TEAM_TYPES[k].patch)))).toBe(k);
  });

  it('say what needs fixing', () => {
    expect(stepProblems(draft({ unit: 'ryder' }, { sides: ['Reds', 'Reds '] }), 'teams')).toHaveLength(1);
    expect(stepProblems(draft({ sides: ['', ''] }), 'teams')).toEqual([]);
    expect(stepProblems(draft({ pointsPreset: 'custom', pointsTable: [] }), 'season')).toHaveLength(1);
    expect(stepProblems({ ...draft(), name: '  ' }, REVIEW)).toHaveLength(1);
    for (const k of [...keys(draft()), REVIEW]) expect(stepProblems(draft(), k)).toEqual([]);
  });
});

describe('going back keeps every answer', () => {
  it('a look at another format and back', () => {
    const answers = [{ fieldSize: 12 }, { unit: 'teams', teamSize: 4 }, { teamScore: 'best3' }, { season: 'cumulative' }, { playoffs: { on: true, qualifiers: 4 } }, { fee: '$50' }];
    const before = draftSettings(draft(...answers));
    expect(draftSettings(draft(...answers, { unit: 'ryder' }, { unit: 'teams', teamSize: 4 }, { scoring: 'match' }, { scoring: 'stroke' }))).toEqual(before);
    expect(before).toMatchObject({ teamScore: 'best3', season: 'cumulative', fee: '$50' });
    expect(before.playoffs.on).toBe(true);
  });

  it('fewer players and back keeps typed points', () => {
    const d = draft({ pointsPreset: 'custom', pointsTable: [8, 7, 6, 5, 4, 3, 2, 1] }, { fieldSize: 4 }, { fieldSize: 8 });
    expect(draftSettings(d).pointsTable).toEqual([8, 7, 6, 5, 4, 3, 2, 1]);
  });

  it('custom points start from the table on screen', () => {
    expect(draftSettings(draft({ pointsPreset: 'even' }, { pointsPreset: 'custom' })).pointsTable[0]).toBe(80);
  });
});

it('money on a step that no longer applies isn’t saved', () => {
  const pay = { on: true, entry: 20, purse: '', places: [100] };
  const s = draftSettings(draft({ payouts: pay }, { roundPayouts: { regular: pay, major: pay } }, { fee: '50' }, { scoring: 'match' }));
  expect(s.payouts).toBeUndefined();
  expect(s.fee).toBeUndefined();
  expect(s.roundPayouts.regular.on || s.roundPayouts.major.on).toBe(false);
  expect(draftSettings(draft({ fee: '0' })).fee).toBeUndefined();
});
