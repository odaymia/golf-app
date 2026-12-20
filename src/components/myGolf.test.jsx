// Golf tab: the home (everyday) and the My golf screens, drawn from data.
import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
vi.mock('../lib/leagueApi.js', () => ({
  joinLeague: vi.fn(),
  listMyLeagues: () => Promise.resolve([]),
  homeLeagueStatus: () => Promise.resolve({}),
  loadLeague: vi.fn(),
  respondLeagueInvite: vi.fn(),
  respondRound: vi.fn(),
}));
import Home from './Home.jsx';
import { CasualRounds, Leagues, Tournaments } from './golf/MyGolf.jsx';
import { leagueSettings } from '../lib/league/format.js';
import { todayString } from '../lib/competitions.js';

const text = (el) => renderToStaticMarkup(el).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const today = todayString();
const later = (days) => {
  const d = new Date(`${today}T12:00:00`);
  d.setDate(d.getDate() + days);
  return d.toLocaleDateString('en-CA');
};
const L = (id, name, settings, rounds, extra = {}) => ({ id, name, settings, s: leagueSettings(settings), rounds, myRole: 'playing', seasons: [], ...extra });
const leagues = [
  L('t1', 'Chubbs Invitational', { kind: 'tournament', unit: 'teams', teamSize: 2, teamScore: 'scramble', scoring: 'stroke', net: true, rounds: 1 }, [
    { id: 'e1', name: 'Round 1', status: 'scheduled', date: later(3), course: 'Oak Glen' },
  ]),
  L('t2', 'Club Champs', { kind: 'tournament', unit: 'individual', scoring: 'stroke', net: false, rounds: 1 }, [{ id: 'e2', status: 'final', date: '2025-06-01', course: 'Maderas' }]),
  L('l1', 'CGA TOUR', { kind: 'league', unit: 'individual', scoring: 'stableford', net: true, season: 'points' }, [{ id: 'e3', status: 'scheduled', date: later(20), course: 'Cottonwood' }], {
    seasons: [
      { id: 's2', name: '2027', number: 2, endedAt: null },
      { id: 's1', name: '2026', number: 1, endedAt: '2026-11-30' },
    ],
  }),
];
const noop = () => {};
const profile = { name: 'Omar Daymia' };

describe('Golf home (everyday)', () => {
  it('greets by first name, Start a round, the nearest round up next, My golf counts', () => {
    const html = text(
      <Home profile={profile} userId="me" leagues={leagues} rounds={[]} clubs={{ clubs: [], invites: [] }} onNew={noop} onOpen={noop} onOpenLeague={noop} onOpenEvent={noop} onOpenClub={noop} onMyGolf={noop} />,
    );
    expect(html).toMatch(/Good (morning|afternoon|evening), Omar/);
    expect(html).toContain('Join with code');
    expect(html).toContain('Start a round');
    expect(html).toContain('Up next');
    expect(html).toContain('Chubbs Invitational');
    expect(html).toMatch(/Tournaments 1 active/);
    expect(html).toMatch(/Leagues 1 active/);
    expect(html).toContain('Casual rounds');
    expect(html).not.toContain('Your golf');
  });
});

describe('My golf screens', () => {
  it('Tournaments: active and completed tabs, date, course and format', () => {
    const html = text(<Tournaments profile={profile} userId="me" leagues={leagues} onBack={noop} onOpenLeague={noop} onOpenEvent={noop} onCreate={noop} />);
    expect(html).toContain('Active (1)');
    expect(html).toContain('Completed (1)');
    expect(html).toContain('Chubbs Invitational');
    expect(html).toContain('Oak Glen');
    expect(html).toContain('2-player scramble · Net stroke play');
    expect(html).not.toContain('Club Champs');
    expect(html).toContain('Create a tournament');
  });
  it('every My golf screen has a Back the Android Back button can press', () => {
    const html = renderToStaticMarkup(<Tournaments profile={profile} userId="me" leagues={leagues} onBack={noop} onOpenLeague={noop} onOpenEvent={noop} onCreate={noop} />);
    expect(html).toMatch(/class="hd-back"[^>]*aria-label="Back to Golf"/);
  });
  it('Leagues: a card per league with its season and Standings / Schedule / Players', () => {
    const html = text(
      <Leagues profile={profile} userId="me" leagues={leagues} onBack={noop} onOpenLeague={noop} onOpenPart={noop} onOpenSeasons={noop} onOpenEvent={noop} onCreate={noop} />,
    );
    expect(html).toContain('2027 season');
    expect(html).toContain('CGA TOUR');
    expect(html).toContain('Individual net Stableford');
    expect(html).toContain('Season points');
    expect(html).toMatch(/Standings.*Schedule.*Players/);
    expect(html).toContain('Create a league');
  });
  it('Casual rounds: empty says so, with Start a round', () => {
    const html = text(<CasualRounds profile={profile} userId="me" rounds={[]} onBack={noop} onOpen={noop} onNew={noop} onOpenLeague={noop} />);
    expect(html).toContain('No rounds going right now');
    expect(html).toContain('Start a round');
  });
});
