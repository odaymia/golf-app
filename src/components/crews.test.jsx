// Clubs: the Home list and the chat's poll, round plan and tournament cards.
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import CrewsSection from './crews/CrewsSection.jsx';
import { EventCard, PlanCard, PollCard } from './crews/CrewCards.jsx';

const text = (el) => renderToStaticMarkup(el).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const names = { me: 'You', a: 'Mike', b: 'Dave', c: 'Sam' };
const nameOf = (id) => names[id];
const vote = (userId, choice, at = '2026-12-01T10:00:00Z') => ({ userId, choice, at });
const shared = { meId: 'me', nameOf, onChanged: () => {} };

describe('clubs', () => {
  it('Home lists my clubs with the latest message and a dot for new ones', () => {
    const crews = [
      { id: '1', name: 'Saturday Crew', memberCount: 6, unread: true, last: { senderId: 'a', body: 'Who’s in?', createdAt: new Date().toISOString() } },
      { id: '2', name: 'Work Golf', memberCount: 3, unread: false, last: null },
    ];
    const html = renderToStaticMarkup(<CrewsSection meId="me" crews={crews} onOpen={() => {}} onNew={() => {}} />);
    expect(html).toMatch(/Your clubs/);
    expect(html).toMatch(/New club/);
    expect(html).toMatch(/Saturday Crew/);
    expect(html).toMatch(/SC/); // initials when there's no picture
    expect(html).toMatch(/3 members/);
    expect(html.match(/unread-dot/g)).toHaveLength(1);
  });
  it('empty: says what a club is for', () => {
    expect(text(<CrewsSection meId="me" crews={[]} onOpen={() => {}} onNew={() => {}} />)).toMatch(/private group for your golf friends/);
  });

  it('poll: counts, who voted and my pick', () => {
    const m = { id: 'p', kind: 'poll', data: { question: 'Where Saturday?', options: ['Steele Canyon', 'Sycuan'] }, votes: [vote('me', '0'), vote('a', '0'), vote('b', '1')] };
    const html = text(<PollCard m={m} {...shared} />);
    expect(html).toMatch(/Where Saturday\?/);
    expect(html).toMatch(/Steele Canyon 2/);
    expect(html).toMatch(/Mike and you/);
    expect(html).toMatch(/3 voted · tap again to change/);
    expect(renderToStaticMarkup(<PollCard m={m} {...shared} />)).toMatch(/aria-pressed="true"/);
  });

  it('round plan: who’s in, spots and the wait list', () => {
    const m = {
      id: 'r',
      kind: 'plan',
      data: { date: '2099-06-06', time: '08:10', course: 'Steele Canyon', spots: 2, note: 'Carts booked' },
      votes: [vote('a', 'in', '2026-12-01T10:00:00Z'), vote('b', 'in', '2026-12-01T10:05:00Z'), vote('me', 'in', '2026-12-01T10:09:00Z'), vote('c', 'out')],
    };
    const html = text(<PlanCard m={m} {...shared} />);
    expect(html).toMatch(/8:10 AM/);
    expect(html).toMatch(/Steele Canyon/);
    expect(html).toMatch(/2 in · full/);
    expect(html).toMatch(/Mike and Dave/);
    expect(html).toMatch(/Wait list: you/);
    expect(html).toMatch(/Can’t make it: Sam/);
    expect(html).toMatch(/✓ On the wait list/);
  });
  it('a plan for a day that has passed has no buttons', () => {
    const m = { id: 'r', kind: 'plan', data: { date: '2020-01-01', course: 'Sycuan' }, votes: [] };
    const html = text(<PlanCard m={m} {...shared} />);
    expect(html).toMatch(/This day has passed/);
    expect(html).not.toMatch(/I’m in/);
  });

  it('tournament card shows what was sent while it loads', () => {
    const m = { id: 'e', kind: 'event', data: { leagueId: 'L', code: 'ABC', name: 'Club Champs', kind: 'tournament', date: '2099-06-06', course: 'Sycuan' }, votes: [] };
    const html = text(<EventCard m={m} profile={{ name: 'Me' }} onOpenLeague={() => {}} fetchInfo={() => new Promise(() => {})} />);
    expect(html).toMatch(/Tournament/);
    expect(html).toMatch(/Club Champs/);
    expect(html).toMatch(/Sycuan/);
  });
});
