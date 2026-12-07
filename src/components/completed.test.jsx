// Home → Your competitions: only what's on now or coming up is listed and
// counted; finished ones are one "Completed …" row that opens the Completed page.
import { describe, it, expect, vi, beforeAll } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
vi.mock('../lib/leagueApi.js', () => ({ joinLeague: vi.fn(), listMyLeagues: () => Promise.resolve([]) }));
import { LeagueDropdowns } from './LeaguesSection.jsx';

beforeAll(() => {
  globalThis.localStorage = { getItem: () => '1', setItem: () => {}, removeItem: () => {} }; // dropdowns open
});

const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const t = (name, rounds, planned = 1) => ({ id: name, name, s: { kind: 'tournament', rounds: planned, unit: 'individual', scoring: 'stroke', net: true, season: 'points' }, rounds });
const l = (name, rounds) => ({ id: name, name, s: { kind: 'league', unit: 'individual', scoring: 'stroke', net: true, season: 'points' }, rounds });

describe('Your competitions on Home', () => {
  it('counts and lists only current ones, with a Completed row for the rest', () => {
    const leagues = [
      t('Club Champs', [{ status: 'final', date: '2025-06-01' }]),
      t('Turkey Shoot', [{ status: 'scheduled', date: '2099-11-27' }]),
      l('Old League', [{ status: 'final', date: '2025-05-01' }]),
      l('Saturday League', [{ status: 'scheduled', date: '2099-12-13' }]),
    ];
    const html = text(renderToStaticMarkup(<LeagueDropdowns leagues={leagues} onOpen={() => {}} onCreate={() => {}} onPast={() => {}} />));
    expect(html).toContain('Tournaments 1');
    expect(html).toContain('Leagues 1');
    expect(html).toContain('Turkey Shoot');
    expect(html).not.toContain('Club Champs');
    expect(html).not.toContain('Old League');
    expect(html).toContain('Completed tournaments 1');
    expect(html).toContain('Completed leagues 1');
  });
  it('no Completed row when nothing is finished', () => {
    const html = text(renderToStaticMarkup(<LeagueDropdowns leagues={[l('New', [])]} onOpen={() => {}} onCreate={() => {}} onPast={() => {}} />));
    expect(html).not.toContain('Completed');
  });
});
