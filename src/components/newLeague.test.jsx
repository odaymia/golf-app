// New league's first page and every other step, and the League rules page.
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { changeDraft, draftView, leagueSteps, newLeagueDraft } from '../lib/league/leagueSetup.js';
import { draftRules, normalizeRules } from '../lib/league/rules.js';
import NewLeague from './league/NewLeague.jsx';
import LeagueRules from './league/LeagueRules.jsx';
import * as screens from './league/steps.jsx';

const text = (el) => renderToStaticMarkup(el).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const SCREEN = { players: 'PlayersStep', teams: 'TeamsStep', scoring: 'ScoringStep', season: 'SeasonStep', handicaps: 'HandicapsStep', payouts: 'PayoutsStep', playoffs: 'PlayoffsStep' };

describe('New league', () => {
  it('opens on how many players, points one-time events to a tournament, and has a Back button for Android', () => {
    const html = renderToStaticMarkup(<NewLeague onCreate={() => {}} onTournament={() => {}} onCancel={() => {}} />);
    expect(html).toMatch(/How many players\?/);
    expect(html).toMatch(/Just one event\?.*Make a tournament/);
    expect(html).toMatch(/Next: teams/);
    expect(html).toMatch(/class="hd-back"/);
  });

  it('every step draws for every kind of league', () => {
    for (const patch of [{}, { scoring: 'stableford' }, { scoring: 'match' }, { unit: 'teams', teamSize: 4 }, { unit: 'ryder' }, { playoffs: { on: true, format: 'elimination' } }]) {
      const d = changeDraft(newLeagueDraft(), patch);
      const steps = leagueSteps(d);
      const props = { d, s: draftView(d), set: () => {}, setTop: () => {}, goTo: () => {}, steps };
      for (const { key } of steps) {
        const Screen = screens[SCREEN[key]];
        expect(text(<Screen {...props} />).length).toBeGreaterThan(20);
      }
      const review = text(<screens.ReviewStep {...props} />);
      for (const { label } of steps) expect(review).toContain(label);
    }
  });
});

describe('League rules', () => {
  const league = { id: 'L', name: 'Tuesday Night', settings: { rules: { ...draftRules(normalizeRules(), { white: 'red' }), updatedAt: '2027-01-02T12:00:00Z' } } };
  const page = (isAdmin, l = league) => text(<LeagueRules league={l} isAdmin={isAdmin} reload={() => {}} onBack={() => {}} />);

  it('players read the rules, the format and what covers everything else', () => {
    expect(page(false)).toMatch(/White stakes are treated as red stakes.*Format and scoring.*local rules of the course/);
    expect(page(false)).not.toMatch(/Edit rules|Answer the questions/);
  });
  it('organizers write or edit them', () => {
    expect(page(true)).toMatch(/Edit rules/);
    expect(page(true, { ...league, settings: {} })).toMatch(/Answer the questions/);
  });
});
