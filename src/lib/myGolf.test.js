import { describe, it, expect } from 'vitest';
import { competitionLists, dateParts, dayLabel, firstName, gameDay, greeting, leagueLines, nextRound, sortActive, tournamentLine, upNext } from './myGolf.js';

const TODAY = '2026-12-19';
const s = (extra = {}) => ({ kind: 'tournament', unit: 'individual', scoring: 'stroke', net: true, season: 'points', rounds: 1, ...extra });
const comp = (id, rounds, extra = {}, role = 'playing') => ({ id, name: id, s: s(extra), rounds, myRole: role });

describe('greeting', () => {
  it('follows the time of day', () => {
    expect(greeting(6)).toBe('Good morning');
    expect(greeting(13)).toBe('Good afternoon');
    expect(greeting(20)).toBe('Good evening');
  });
  it('first name, or golfer', () => {
    expect(firstName('  Omar Daymia ')).toBe('Omar');
    expect(firstName('')).toBe('golfer');
  });
});

describe('active competitions', () => {
  it('next round skips final and past days', () => {
    const l = comp('a', [
      { status: 'final', date: '2026-12-20' },
      { status: 'scheduled', date: '2026-12-10' },
      { status: 'scheduled', date: '2026-12-28' },
      { status: 'scheduled', date: '2026-12-22' },
    ]);
    expect(nextRound(l, TODAY).date).toBe('2026-12-22');
  });
  it('today first, then soonest, then undated in given order', () => {
    const list = [
      comp('none', []),
      comp('later', [{ status: 'scheduled', date: '2027-01-05' }]),
      comp('today', [{ status: 'scheduled', date: TODAY }]),
      comp('soon', [{ status: 'scheduled', date: '2026-12-26' }]),
      comp('underway', [{ status: 'scheduled', date: '2026-12-12' }]),
    ];
    expect(sortActive(list, TODAY).map((l) => l.id)).toEqual(['today', 'soon', 'later', 'none', 'underway']);
  });
  it('splits and counts tournaments and leagues; completed latest first', () => {
    const leagues = [
      comp('Done 1', [{ status: 'final', date: '2025-05-01' }]),
      comp('Done 2', [{ status: 'final', date: '2026-06-01' }]),
      comp('On', [{ status: 'scheduled', date: '2026-12-26' }]),
      comp('League', [{ status: 'scheduled', date: '2027-01-02' }], { kind: 'league' }),
      comp('Old league', [{ status: 'final', date: '2025-01-02' }], { kind: 'league' }),
    ];
    const c = competitionLists(leagues, TODAY);
    expect(c.tournaments.active.map((l) => l.id)).toEqual(['On']);
    expect(c.tournaments.completed.map((l) => l.id)).toEqual(['Done 2', 'Done 1']);
    expect(c.leagues.active.map((l) => l.id)).toEqual(['League']);
    expect(c.leagues.completed.map((l) => l.id)).toEqual(['Old league']);
    expect(competitionLists(null, TODAY)).toBeNull();
  });
});

describe('wording', () => {
  it('tournament line', () => {
    expect(tournamentLine(s({ unit: 'teams', teamSize: 2, teamScore: 'scramble' }))).toBe('2-player scramble · Net stroke play');
    expect(tournamentLine(s({ unit: 'ryder', scoring: 'match' }))).toBe('Ryder Cup · Net match play');
    expect(tournamentLine(s({ scoring: 'stableford', net: false }))).toBe('Individual · Gross Stableford');
  });
  it('league lines', () => {
    expect(leagueLines(s({ kind: 'league', scoring: 'stableford' }))).toEqual(['Individual net Stableford', 'Season points']);
  });
  it('dates', () => {
    expect(dateParts('2026-12-26')).toEqual({ month: 'DEC', day: '26' });
    expect(dayLabel(TODAY, TODAY)).toBe('Today');
    expect(dayLabel('2026-12-20', TODAY)).toBe('Tomorrow');
    expect(dayLabel('2026-12-26', TODAY)).toBe('Sat, Dec 26');
    expect(dayLabel('2027-01-02', TODAY)).toBe('Sat, Jan 2, 2027');
    expect(dayLabel(null, TODAY)).toBeNull();
  });
});

describe('up next', () => {
  const ev = (id, date, course) => ({ id, date, name: 'Round 1', course: { name: course } });
  it('the nearest grouped round this week', () => {
    const upcoming = [
      { leagueId: 'L1', leagueName: 'Christmas Tourney', event: ev('e1', '2026-12-26', 'Oak Glen'), memberId: 'm' },
      { leagueId: 'L2', leagueName: 'Later', event: ev('e2', '2026-12-27', 'X'), memberId: 'm' },
    ];
    expect(upNext({ upcoming, today: TODAY })).toEqual({ date: '2026-12-26', title: 'Christmas Tourney', sub: 'Oak Glen · Round 1', leagueId: 'L1', eventId: 'e1' });
  });
  it('past the week: the next round of one I play in, not one I watch', () => {
    const leagues = [
      { ...comp('Watched', [{ id: 'w', status: 'scheduled', date: '2027-01-01' }], {}, 'watching') },
      { ...comp('Mine', [{ id: 'r2', status: 'scheduled', date: '2027-01-09', course: 'Maderas', name: 'Week 2' }, { id: 'r1', status: 'final', date: '2027-01-02' }]) },
    ];
    expect(upNext({ leagues, today: TODAY })).toMatchObject({ title: 'Mine', date: '2027-01-09', sub: 'Maderas · Week 2', eventId: 'r2' });
  });
  it('nothing coming: null', () => {
    expect(upNext({ upcoming: [], leagues: [], today: TODAY })).toBeNull();
  });
});

describe('game day', () => {
  it('first playable card is the big one; finished ones wait apart', () => {
    const cards = [
      { key: 'a', started: true, finished: false },
      { key: 'b', started: false, finished: false },
      { key: 'c', started: true, finished: true },
    ];
    const g = gameDay(cards);
    expect(g.top.key).toBe('a');
    expect(g.others.map((c) => c.key)).toEqual(['b']);
    expect(g.done.map((c) => c.key)).toEqual(['c']);
  });
  it('only finished rounds: the everyday home', () => {
    expect(gameDay([{ key: 'c', finished: true }]).top).toBeNull();
  });
});
