import { describe, expect, it } from 'vitest';
import { alertGroups, alertsToShow, alertTo, replyTarget } from './alerts.js';

const members = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, userId: `u${id}`, name: id.toUpperCase() }));
const event = { groups: [['a', 'b'], ['c', 'd']], matchups: [] };

describe('who an alert can go to', () => {
  it('the round’s groups, mine marked', () => {
    expect(alertGroups(event, members, 'a')).toEqual([
      { key: 'g0', label: 'Group 1', ids: ['a', 'b'], names: 'A, B', mine: true },
      { key: 'g1', label: 'Group 2', ids: ['c', 'd'], names: 'C, D', mine: false },
    ]);
  });
  it('matches make the groups when none are set; an empty group keeps the numbering', () => {
    expect(alertGroups({ groups: [], matchups: [{ sides: [['a'], ['b']] }, { sides: [['c'], ['d']] }] }, members, 'a').map((g) => g.ids)).toEqual([['a', 'b', 'c', 'd']]);
    expect(alertGroups({ groups: [[], ['c']] }, members, 'a').map((g) => g.label)).toEqual(['Group 2']);
    expect(alertGroups({}, members, 'a')).toEqual([]);
  });
  it('several groups go out as one list', () => {
    expect(alertTo(alertGroups(event, members, 'e'))).toEqual({ members: ['a', 'b', 'c', 'd'], label: 'Group 1, Group 2' });
  });
  it('a reply goes to the sender’s group, or just them', () => {
    const groups = alertGroups(event, members, 'a');
    expect(replyTarget({ userId: 'uc' }, groups, members).label).toBe('Group 2');
    expect(replyTarget({ userId: 'ue' }, groups, members)).toMatchObject({ label: 'E', ids: ['e'] });
    expect(replyTarget({ userId: 'gone' }, groups, members)).toBe(null);
  });
});

it('pops up only what’s for me, not mine, not dismissed, not old', () => {
  const now = Date.parse('2027-05-01T18:00:00Z');
  const a = (id, userId, to, createdAt = '2027-05-01T17:50:00Z') => ({ id, userId, to, createdAt });
  const list = [a('all', 'uc', null), a('me', 'uc', ['a'], '2027-05-01T17:55:00Z'), a('other', 'uc', ['d']), a('mine', 'ua', null), a('seen', 'uc', null), a('old', 'uc', null, '2027-05-01T11:00:00Z')];
  expect(alertsToShow(list, members[0], ['seen'], now).map((x) => x.id)).toEqual(['me', 'all']);
});
