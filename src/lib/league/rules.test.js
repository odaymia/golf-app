import { describe, expect, it } from 'vitest';
import { leagueSettings } from './format.js';
import { draftRules, draftText, FALLBACK_RULE, leagueFacts, normalizeRules, QUESTION_PAGES, RULE_QUESTIONS, rulesBySection } from './rules.js';

const blank = normalizeRules();
const facts = (raw) => leagueFacts(leagueSettings(raw));
const text = (raw) => JSON.stringify(facts(raw));

describe('drafting rules from answers', () => {
  it('white stakes as red stakes, and no gimmes', () => {
    const r = draftRules(blank, { white: 'red', gimmes: 'none' });
    expect(r.items.map((x) => x.q)).toEqual(['white', 'gimmes']);
    expect(r.items[0].text).toMatch(/treated as red stakes.*one penalty stroke.*can’t hit from beyond/);
    expect(rulesBySection(r).map((x) => x.title)).toEqual(['On the course', 'Gimmes and big numbers']);
  });

  it('answering again keeps edited wording, removed rules and typed rules', () => {
    let r = draftRules(blank, { white: 'red', gimmes: 'none', lost: 'one' });
    r = { ...r, items: [...r.items.filter((x) => x.q !== 'lost').map((x) => (x.q === 'white' ? { ...x, text: 'Ours' } : x)), { id: 'n1', q: null, section: 'own', text: 'Loser buys lunch' }] };
    r = draftRules(normalizeRules(r), { white: 'red', gimmes: 'leather', lost: 'one' });
    expect(r.items.map((x) => x.text)).toEqual(['Ours', draftText('gimmes', 'leather'), 'Loser buys lunch']);
    r = draftRules(r, { white: undefined, gimmes: 'leather', lost: 'one' });
    expect(r.items.map((x) => x.q)).toEqual(['gimmes', null]);
  });

  it('going over the draft twice changes nothing', () => {
    const a = { white: 'two', pace: 'keepup' };
    const r = draftRules(blank, a);
    expect(draftRules(r, a)).toEqual(r);
  });

  it('every question is on a page with unique keys', () => {
    expect(QUESTION_PAGES.flatMap((p) => p.questions)).toHaveLength(RULE_QUESTIONS.length);
    expect(new Set(RULE_QUESTIONS.map((q) => q.key)).size).toBe(RULE_QUESTIONS.length);
    expect(JSON.stringify(RULE_QUESTIONS)).not.toMatch(/\bbet(s|ting)?\b|wager|handicap index/i);
  });
});

it('saved rules survive a round trip; blanks and nonsense drop out', () => {
  const r = normalizeRules({ answers: { white: 'red', nope: 'x', gimmes: 'zzz' }, items: [{ id: 'a', q: 'white', section: 'course', text: ' Hi ' }, { id: 'b', text: '  ' }, { id: 'c', section: 'bad', text: 'Mine' }] });
  expect(r.answers).toEqual({ white: 'red' });
  expect(r.items).toEqual([{ id: 'a', q: 'white', section: 'course', text: 'Hi' }, { id: 'c', q: null, section: 'own', text: 'Mine' }]);
  expect(r.fallback).toBe(true);
  expect(normalizeRules(r)).toEqual(r);
  expect(normalizeRules({ fallback: false }).fallback).toBe(false);
  expect(FALLBACK_RULE).toMatch(/local rules of the course.*then the USGA/);
  // The format page keeps them.
  expect(leagueSettings({ rules: r }).rules).toEqual(r);
});

describe('facts from the settings', () => {
  it('a plain league: format, season points, no money', () => {
    const f = facts({});
    expect(f.map((x) => x.title)).toEqual(['Format and scoring', 'Winning the season']);
    expect(f[1].table.rows[0]).toEqual(['1st', '500', '750']);
  });

  it('Stableford points and bonuses as the league scores them', () => {
    const f = facts({ scoring: 'stableford', stableford: { preset: 'modified', bonusOn: true }, season: 'cumulative', bestOf: 8 });
    const t = f.find((x) => x.title === 'Stableford points').table.rows;
    expect(t).toContainEqual(['Bogey', '-1']);
    expect(t).toContainEqual(['Natural birdie bonus', '+1']);
    expect(JSON.stringify(f)).toMatch(/best 8/);
    expect(JSON.stringify(f)).not.toMatch(/par 2, birdie 3/);
  });

  it('fee, payouts and playoffs', () => {
    const f = facts({
      fee: '150',
      payouts: { on: true, entry: 20, purse: '500', places: [60, 40, 0] },
      roundPayouts: { regular: { on: true, entry: 20, purse: '', places: [50, 30, 20] } },
      playoffs: { on: true, qualifiers: 8, payouts: { on: true, purse: 100, places: [100] } },
      missedRefund: { regular: 50, major: 100 },
    });
    const rows = Object.fromEntries(f.at(-1).rows);
    expect(rows['Season fee']).toMatch(/^\$150 per player/);
    expect(rows['Season payouts']).toBe('$500 purse. 1st $300, 2nd $200.');
    expect(rows['Every regular round']).toBe('$20 each goes in. 1st 50%, 2nd 30%, 3rd 20%.');
    expect(rows.Majors).toBe('Pay like regular rounds.');
    expect(rows.Playoffs).toBe('$100 purse. Winner takes all.');
    expect(rows['Missed rounds']).toBe('$50 back for each round missed, $100 for a major.');
    expect(f.some((x) => x.title === 'Playoffs')).toBe(true);
  });

  it('match play and two big teams: no payouts by place', () => {
    const pay = { on: true, entry: 20, purse: '', places: [100] };
    expect(text({ scoring: 'match', payouts: pay, roundPayouts: { regular: pay } })).not.toMatch(/payouts|Every round/);
    expect(text({ unit: 'ryder', net: false })).toMatch(/USA vs Europe.*Gross/);
    expect(text({ unit: 'teams', teamScore: 'scramble' })).toMatch(/One ball per team/);
  });
});
