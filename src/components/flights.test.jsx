// Tournament flights on the leaderboard: a tab per flight, positions inside
// the flight, and each flight's own payouts.
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { PARS, HCPS } from '../lib/games/test-helpers.js';
import { computeLeague } from '../lib/league/season.js';
import { leagueSettings } from '../lib/league/format.js';
import { draftSettings, newDraft } from '../lib/league/tournamentSetup.js';
import TournamentBoard from './TournamentBoard.jsx';

const course = { holes: PARS.map((par, i) => ({ par, hcp: HCPS[i] })), tee: { rating: 72, slope: 113 } };
const card = (over = {}) => PARS.map((par, i) => over[i + 1] ?? par);
const members = [
  { id: 'a', name: 'Alex', index: 2 },
  { id: 'b', name: 'Mike', index: 5 },
  { id: 'c', name: 'Dave', index: 20 },
  { id: 'd', name: 'Sam', index: 25 },
];
const events = [{ id: 'r1', name: 'Round 1', date: '2026-06-01', status: 'final', course, matchups: [] }];
// gross: Alex +2, Mike E, Dave -1, Sam +3
const scores = { r1: { a: card({ 1: 5, 2: 5 }), b: card(), c: card({ 1: 3 }), d: card({ 1: 5, 2: 5, 3: 5 }) } };
const settings = leagueSettings({ kind: 'tournament', net: false, flights: { count: 2 }, payouts: { on: true, entry: 10, places: [100] } });

const render = (meId) => {
  const computed = computeLeague({ settings, members, events, scores });
  const data = { league: { id: 'L', settings }, members, events, scores };
  return renderToStaticMarkup(<TournamentBoard computed={{ ...computed, settings }} data={data} reload={() => {}} meId={meId} />).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
};

describe('flights on the tournament leaderboard', () => {
  it('opens on your flight, ranked inside it, with the overall place', () => {
    const html = render('d');
    expect(html).toMatch(/Flight A Flight B Overall/);
    expect(html).toMatch(/2 players · Index 20.0 to 25.0/);
    // Dave wins Flight B (1st overall), Sam 2nd in B (4th overall)
    expect(html).toMatch(/1 Dave .*1st overall/);
    expect(html).toMatch(/2 Sam .*4th overall/);
    expect(html).not.toMatch(/Alex/);
  });

  it('each flight pays from its own purse', () => {
    const html = render('a');
    expect(html).toMatch(/Payouts by flight \$40 in purses/);
  });

  it('new tournament keeps flights only where they fit', () => {
    const d = newDraft('2026-06-01');
    d.settings = { ...d.settings, flights: { count: 3 } };
    expect(draftSettings(d).flights).toEqual({ count: 3, moved: {} });
    d.team = 'teams2';
    expect(draftSettings(d).flights).toBeUndefined();
    d.team = 'individual';
    d.settings.flights = { count: 0 };
    expect(draftSettings(d).flights).toBeUndefined();
  });
});
