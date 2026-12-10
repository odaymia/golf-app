// The Playoffs tab: who's in before it starts, the bracket with byes, live
// match lines, the champion and playoff payouts.
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { PARS, HCPS } from '../lib/games/test-helpers.js';
import { computeLeague } from '../lib/league/season.js';
import { leagueSettings } from '../lib/league/format.js';
import Playoffs from './Playoffs.jsx';

const course = { holes: PARS.map((par, i) => ({ par, hcp: HCPS[i] })), tee: { rating: 72, slope: 113 } };
const card = (extra = 0) => PARS.map((par, i) => (i === 0 ? par + extra : par));
const names = { a: 'Alex', b: 'Mike', c: 'Dave', d: 'Sam', e: 'Lee', f: 'Kim' };
const members = Object.entries(names).map(([id, name]) => ({ id, name, index: 0 }));
const season = { id: 's1', name: 'Week 1', date: '2027-01-01', status: 'final', course, matchups: [], groups: [], tier: 'regular' };
const seasonScores = { s1: Object.fromEntries(members.map((m, i) => [m.id, card(i)])) };

const render = (raw, events = [season], scores = seasonScores, isAdmin = true) => {
  const settings = leagueSettings({ fieldSize: 6, playoffs: raw });
  const computed = { settings, ...computeLeague({ settings, members, events, scores }) };
  const data = { league: { id: 'L', settings }, members, events, scores };
  return renderToStaticMarkup(<Playoffs data={data} computed={computed} me={{ id: 'a' }} isAdmin={isAdmin} reload={() => {}} onOpenEvent={() => {}} />)
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ');
};

describe('Playoffs tab', () => {
  it('before the start: the field if the season ended now, byes, Start playoffs', () => {
    const html = render({ on: true, qualifiers: 6, payouts: { on: true, purse: 600, places: [50, 30, 10, 10] } });
    expect(html).toMatch(/Top 6 · match play bracket · seeds 1–2 get byes/);
    expect(html).toMatch(/1 Alex Bye 2 Mike Bye 3 Dave 4 Sam/);
    expect(html).toMatch(/Start playoffs/);
    expect(html).toMatch(/Playoff payouts \$600 purse/);
  });

  it('a started bracket: byes, live match, champion and payouts once decided', () => {
    const seeds = ['a', 'b', 'c', 'd', 'e', 'f'];
    let html = render({ on: true, seeds });
    expect(html).toMatch(/Quarterfinals/);
    expect(html).toMatch(/Quarterfinals 1 Alex Bye 4 Sam 5 Lee Not set up yet/);
    expect(html).toMatch(/Set up Quarterfinals/);

    // Final: Alex vs Mike, Mike wins 1 up.
    const fin = { id: 'f1', name: 'Final', date: '2027-02-01', status: 'final', course, groups: [], tier: 'regular', matchups: [{ sides: [['a'], ['b']], slot: 0 }] };
    html = render({ on: true, seeds: ['a', 'b'], rounds: ['f1'], payouts: { on: true, purse: 100, places: [60, 40] } }, [season, fin], { ...seasonScores, f1: { a: card(1), b: card(0) } });
    expect(html).toMatch(/Champion Mike/);
    expect(html).toMatch(/Mike wins 1 up/);
    expect(html).toMatch(/1st Mike \$60/);
    expect(html).toMatch(/2nd Alex \$40/);
  });
});
