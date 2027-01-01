import { describe, it, expect } from 'vitest';
import { agoText, cumulative, fillDays, fillWeeks, retentionPct, statsCsv, stickiness, deleteWarning, minutesText, perSession, userRounds, weekOf, weekOverWeek, inAppNow } from './metrics.js';

describe('owner dashboard metrics', () => {
  it('finds the Monday of a week', () => {
    expect(weekOf('2026-11-22')).toBe('2026-11-16'); // Sunday -> Monday before
    expect(weekOf('2026-11-16')).toBe('2026-11-16');
    expect(weekOf('2026-11-18')).toBe('2026-11-16');
  });

  it('fills missing weeks and days with zeros', () => {
    expect(fillWeeks([{ week: '2026-11-09', n: 3 }], '2026-11-16', 3)).toEqual([
      { x: '2026-11-02', y: 0 },
      { x: '2026-11-09', y: 3 },
      { x: '2026-11-16', y: 0 },
    ]);
    expect(fillDays([{ day: '2026-11-21', n: 5 }], '2026-11-22', 2)).toEqual([
      { x: '2026-11-21', y: 5 },
      { x: '2026-11-22', y: 0 },
    ]);
  });

  it('running totals, stickiness, week over week, retention', () => {
    expect(cumulative([{ x: 'a', y: 2 }, { x: 'b', y: 3 }], 10).map((p) => p.y)).toEqual([12, 15]);
    expect(stickiness(5, 20)).toBe(25);
    expect(stickiness(5, 0)).toBe(null);
    expect(weekOverWeek([{ y: 10 }, { y: 15 }])).toBe(50);
    expect(weekOverWeek([{ y: 0 }, { y: 4 }])).toBe(null);
    const cohort = { size: 8, back: [4, 2] };
    expect(retentionPct(cohort, 0)).toBe(50);
    expect(retentionPct(cohort, 1)).toBe(25);
    expect(retentionPct(cohort, 2)).toBe(null); // not reached yet
  });

  it('exports CSV with headline numbers and weekly rows', () => {
    const csv = statsCsv({
      generated_at: '2026-11-22T10:00:00Z',
      users: 120,
      users_7d: 9,
      users_30d: 40,
      dau: 15,
      wau: 50,
      mau: 80,
      totals: { leagues: 3, tournaments: 2, posts: 7 },
      signups_weekly: [{ week: '2026-11-16', n: 9 }],
      active_weekly: [{ week: '2026-11-16', n: 50 }],
      activity_weekly: [{ week: '2026-11-16', casual_rounds: 4, league_cards: 30, posts: 2, likes: 10, comments: 3, messages: 12 }],
    });
    expect(csv).toContain('Total users,120');
    expect(csv).toContain('Stickiness (DAU/MAU %),19');
    expect(csv.split('\n').at(-1)).toBe('2026-11-16,9,50,4,30,2,10,3,12');
  });
});

import { filterUsers, sortUsers, usersCsv } from './metrics.js';

describe('users table', () => {
  const users = [
    { name: 'Omar Daymia', username: 'omar', email: 'o@x.com', joined: '2026-10-01T10:00:00Z', last_seen: '2026-11-22', active_days_30: 20, leagues: 3 },
    { name: 'Jonny Hallak', username: 'jonny', email: 'j@y.com', joined: '2026-11-10T10:00:00Z', last_seen: null, active_days_30: 0, leagues: 1 },
    { name: '', username: '', email: 'new@z.com', joined: '2026-11-21T10:00:00Z', last_seen: '2026-11-21', active_days_30: 1, leagues: 0 },
  ];
  it('searches name, username and email', () => {
    expect(filterUsers(users, 'jon').map((u) => u.email)).toEqual(['j@y.com']);
    expect(filterUsers(users, 'Z.COM').map((u) => u.email)).toEqual(['new@z.com']);
    expect(filterUsers(users, '  ')).toHaveLength(3);
  });
  it('sorts any column with blanks last', () => {
    expect(sortUsers(users, 'active_days_30').map((u) => u.active_days_30)).toEqual([20, 1, 0]);
    expect(sortUsers(users, 'last_seen', 'asc').map((u) => u.last_seen)).toEqual(['2026-11-21', '2026-11-22', null]);
    expect(sortUsers(users, 'name', 'asc').map((u) => u.name)).toEqual(['Jonny Hallak', 'Omar Daymia', '']);
  });
  it('exports a users CSV', () => {
    const csv = usersCsv(users).split('\n');
    expect(csv[0]).toBe('Name,Username,Email,Joined,Last opened,Active days (30),Leagues/tournaments,Minutes in app (30),App,Free for life');
    expect(csv[1]).toBe('Omar Daymia,omar,o@x.com,2026-10-01,2026-11-22,20,3,,,');
    expect(usersCsv([{ ...users[0], minutes_30: 95 }]).split('\n')[1]).toMatch(/,3,95,,$/);
    expect(usersCsv([{ ...users[0], app: 'iPhone 1.0.7' }]).split('\n')[1]).toMatch(/,3,,iPhone 1.0.7,$/);
    expect(usersCsv([{ ...users[1], free_since: '2026-12-04', free_note: 'Club pro' }]).split('\n')[1]).toMatch(/,1,,,Club pro$/);
  });
});

describe('time in app and user rounds', () => {
  it('words minutes', () => {
    expect(minutesText(0)).toBe('0 min');
    expect(minutesText(45)).toBe('45 min');
    expect(minutesText(95)).toBe('1 h 35 min');
    expect(minutesText(600)).toBe('10 h');
    expect(minutesText(null)).toBe('0 min');
  });

  it('words how long ago', () => {
    const now = Date.parse('2026-12-06T12:00:00Z');
    expect(agoText('2026-12-06T11:59:30Z', now)).toBe('just now');
    expect(agoText('2026-12-06T11:40:00Z', now)).toBe('20 min ago');
    expect(agoText('2026-12-06T09:00:00Z', now)).toBe('3 h ago');
    expect(agoText('2026-12-05T11:00:00Z', now)).toBe('1 day ago');
    expect(agoText('2026-12-01T11:00:00Z', now)).toBe('5 days ago');
    expect(agoText(null, now)).toBe('');
  });

  it('merges casual and league rounds, newest first', () => {
    const rows = userRounds({
      casual: [{ id: 'r1', course: 'Steele Canyon', date: '2026-12-01T20:00:00Z', players: 4, holes: 18, final: true }],
      league: [
        { event_id: 'e1', kind: 'tournament', league: 'Member Guest', round: 'Round 1', course: 'Torrey Pines', date: '2026-12-05', holes: 9, final: false },
        { event_id: 'e0', kind: 'league', league: 'Mens', round: 'Week 1', course: 'Balboa', date: '2026-11-20', holes: 18, final: true },
      ],
    });
    expect(rows.map((r) => r.key)).toEqual(['l:e1', 'c:r1', 'l:e0']);
    expect(rows[0]).toMatchObject({ type: 'Tournament', name: 'Member Guest · Round 1', holes: 9, final: false });
    expect(rows[1]).toMatchObject({ type: 'Casual', name: '4 players', date: '2026-12-01' });
    expect(rows[0]).toMatchObject({ id: 'e1', competition: 'Member Guest' });
    expect(rows[1].id).toBe('r1');
    expect(userRounds(null)).toEqual([]);
    expect(deleteWarning(rows[1], 'round')).toMatch(/casual round at Steele Canyon .*for everyone/s);
    expect(deleteWarning(rows[0], 'round')).toMatch(/"Member Guest · Round 1".*rest of the tournament stays/s);
    expect(deleteWarning(rows[0], 'competition')).toMatch(/whole tournament "Member Guest".*can't be undone/s);
  });

  it('averages minutes per session', () => {
    expect(perSession(60, 5)).toBe(12);
    expect(perSession(10, 0)).toBe(null);
  });
});

describe('green dot', () => {
  it('shows only for someone seen in the last 2 minutes', () => {
    const now = Date.parse('2027-01-01T20:00:00Z');
    expect(inAppNow('2027-01-01T19:59:00Z', now)).toBe(true);
    expect(inAppNow('2027-01-01T19:57:59Z', now)).toBe(false);
    expect(inAppNow(null, now)).toBe(false);
    expect(inAppNow(undefined, now)).toBe(false);
  });
});
