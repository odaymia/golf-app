// An annual tournament whose year is over: the organizer sees Finish <year>;
// once done, everyone sees the champion and the organizer Run it again.
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { PARS, HCPS } from '../lib/games/test-helpers.js';
import LeagueHome from './LeagueHome.jsx';

const course = { name: 'Steele Canyon', holes: PARS.map((par, i) => ({ par, hcp: HCPS[i] })), tee: { rating: 72, slope: 113 } };
const members = [
  { id: 'a', name: 'Ann', team: 'Blue', role: 'commissioner', plays: true, userId: 'u1', active: true },
  { id: 'b', name: 'Bob', team: 'White', role: 'member', plays: true, userId: null, active: false },
];
const settings = { kind: 'tournament', annual: true, unit: 'ryder', scoring: 'match', net: false, sides: ['Blue', 'White'], rounds: 1 };
const data = (extra = {}) => ({
  league: { id: 'L', name: 'The Cup', code: 'ABCDEF', settings: { ...settings, ...extra } },
  members,
  people: members,
  events: [{ id: 'e1', name: 'Round 1', date: '2026-05-05', course, matchups: [{ sides: [['a'], ['b']] }], status: 'final', groups: [] }],
  scores: { e1: { a: PARS.map((p) => p - 1), b: PARS } },
  seasons: [{ id: 's1', number: 1, name: '2026', startedAt: '2026-05-01', endedAt: null }],
  season: { id: 's1', number: 1, name: '2026', startedAt: '2026-05-01', endedAt: null },
});
const render = (d) =>
  renderToStaticMarkup(<LeagueHome data={d} me={members[0]} reload={() => {}} onOpenEvent={() => {}} onEditFormat={() => {}} onBack={() => {}} onSeasons={() => {}} onRunAgain={() => {}} />);

describe('finishing an annual tournament’s year', () => {
  it('offers Finish 2026 first, not Run it again', () => {
    const html = render(data());
    expect(html).toContain('Finish 2026');
    expect(html).not.toContain('Run it again');
  });
  it('once done: the champion, Run it again and Reopen', () => {
    const html = render(data({ yearDone: { season: 's1', at: '2026-12-15T10:00:00Z' } }));
    expect(html).toContain('2026 is done');
    expect(html).toContain('Blue won');
    expect(html).toContain('Run it again for 2027');
    expect(html).toContain('Reopen 2026');
    expect(html).not.toContain('Finish 2026');
  });
});
