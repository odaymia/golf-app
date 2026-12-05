// The organizer's Online sign-up card.
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import SignupCard from './SignupCard.jsx';

const data = (signup, extra = {}) => ({
  league: { id: 'L', name: 'Club Champs', code: 'ABC123', settings: { kind: 'tournament', fieldSize: 24, signup } },
  members: [{ id: 'a', role: 'member', plays: true }, { id: 'b', role: 'member', plays: true }],
  scores: {},
  ...extra,
});
const text = (el) => renderToStaticMarkup(el).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('online sign-up card', () => {
  it('organizer: off until switched on', () => {
    const html = text(<SignupCard data={data(undefined)} isAdmin reload={() => {}} />);
    expect(html).toMatch(/Online sign-up Off/);
  });
  it('open: count, spots left and the link', () => {
    const html = renderToStaticMarkup(<SignupCard data={data({ on: true, limit: 10 })} isAdmin reload={() => {}} />);
    expect(html).toMatch(/2 players in · 8 spots left/);
    expect(html).toMatch(/scribblegolfclub.com\/app\/\?signup=ABC123/);
  });
  it('players see it only while it is on, and can give their spot back', () => {
    expect(renderToStaticMarkup(<SignupCard data={data({ on: false })} me={{ id: 'a', role: 'member', plays: true }} reload={() => {}} />)).toBe('');
    const html = text(<SignupCard data={data({ on: true })} me={{ id: 'a', role: 'member', plays: true }} reload={() => {}} />);
    expect(html).toMatch(/Open/);
    expect(html).toMatch(/Give my spot back/);
    const scored = text(<SignupCard data={data({ on: true }, { scores: { r1: { a: [4] } } })} me={{ id: 'a', role: 'member', plays: true }} reload={() => {}} />);
    expect(scored).not.toMatch(/Give my spot back/);
  });
  it('full', () => {
    expect(text(<SignupCard data={data({ on: true, limit: 2 })} isAdmin reload={() => {}} />)).toMatch(/Full: nobody else can sign up/);
  });
});
