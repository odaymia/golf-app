// "This is…": a commissioner sees past seasons' name-only players under
// Not playing, each with a button to link them to someone who joined.
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { NotPlaying } from './LeagueHome.jsx';

const people = [
  { id: 'me', name: 'Omar', userId: 'u1', role: 'commissioner', plays: true },
  { id: 'w', name: 'Wisam', userId: 'u2', role: 'member', plays: true },
  { id: 'old', name: 'Jose Marchena', userId: null, role: 'member', plays: false, inviteEmail: '' },
  { id: 'inv', name: 'Invited', userId: null, role: 'member', plays: false, inviteEmail: 'a@b.c' },
];
const data = { league: { id: 'l' }, members: people.filter((p) => p.plays), people, events: [], scores: {} };

describe('past players under Not playing', () => {
  it('lists name-only spots with This is… for the commissioner', () => {
    const html = renderToStaticMarkup(<NotPlaying data={data} me={people[0]} isAdmin reload={() => {}} />);
    expect(html).toContain('From past seasons, no account yet (1)');
    expect(html).toContain('Jose Marchena');
    expect(html).not.toContain('Invited');
    expect(html).toContain('This is…');
    expect(html).toContain('Link to their account');
  });
  it('shows the names without the button to everyone else', () => {
    const html = renderToStaticMarkup(<NotPlaying data={data} me={people[1]} isAdmin={false} reload={() => {}} />);
    expect(html).toContain('Jose Marchena');
    expect(html).not.toContain('This is…');
    expect(html).not.toContain('Link to their account');
  });
});
