// Creating a tournament when the connection drops partway: trying again must
// finish the same one, never make a second.
import { beforeEach, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ leagues: [], events: [], calls: [], fail: null }));

// Just enough of the Supabase client for this: each query runs when awaited.
vi.mock('./supabase.js', () => {
  const query = (table) => {
    const q = { table, op: 'select', filters: [] };
    const run = () => {
      const name = `${q.op} ${table}`;
      db.calls.push(name);
      if (db.fail === name) return { error: { message: 'Failed to fetch' } };
      const rows = table === 'leagues' ? db.leagues : db.events;
      if (table === 'league_members') return { data: null };
      if (name === 'select leagues') return { data: rows.filter((r) => r.settings.setupId === q.filters[0][1]) };
      if (name === 'update leagues') Object.assign(rows.find((r) => r.id === q.filters[0][1]), q.value);
      if (name === 'upsert league_events') db.events = [...rows.filter((r) => !q.value.some((v) => v.id === r.id)), ...q.value];
      if (name === 'delete league_events') db.events = rows.filter((r) => q.keep.includes(r.id));
      if (name === 'delete leagues') db.leagues = rows.filter((r) => r.id !== q.filters[0][1]);
      return { data: [{ id: 'gone' }] };
    };
    const api = {
      select: () => api,
      eq: (k, v) => (q.filters.push([k, v]), api),
      not: (_k, _op, v) => ((q.keep = v), api),
      then: (ok, no) => Promise.resolve(run()).then(ok, no),
    };
    for (const op of ['update', 'upsert', 'delete']) api[op] = (value) => ((q.op = op), (q.value = value), api);
    return api;
  };
  return {
    supabase: {
      from: query,
      auth: { getSession: async () => ({ data: { session: { user: { id: 'me' } } } }) },
      rpc: async (fn, p) => {
        db.calls.push(fn);
        if (db.fail === fn) return { error: { message: 'Failed to fetch' } };
        db.leagues.push({ id: 'L1', name: p.p_name, settings: p.p_settings });
        return { data: 'L1' };
      },
    },
  };
});

const { createTournament, discardTournament } = await import('./leagueApi.js');
const args = (patch = {}) => ({
  name: 'Member-Guest',
  settings: { setupId: 's1', rounds: 2 },
  profile: { name: 'Sam', index: 8 },
  rounds: [
    { id: 'r1', name: 'Round 1', date: '2027-05-07', course: {}, matchFormat: 'fourball', matchPoints: 2 },
    { id: 'r2', name: 'Round 2', date: '2027-05-07', course: {}, matchFormat: 'singles', matchPoints: 1 },
  ],
  ...patch,
});

beforeEach(() => Object.assign(db, { leagues: [], events: [], calls: [], fail: null }));

it('makes the tournament, then every round in one go, in order', async () => {
  expect(await createTournament(args())).toBe('L1');
  expect(db.calls).toEqual(['select leagues', 'create_league', 'upsert league_events']);
  expect(db.events.map((e) => [e.name, e.match_format])).toEqual([['Round 1', 'fourball@2'], ['Round 2', 'singles']]);
  expect(db.events[0].created_at < db.events[1].created_at).toBe(true);
});

it('signal drops before the rounds: trying again finishes the same tournament', async () => {
  db.fail = 'upsert league_events';
  await expect(createTournament(args())).rejects.toThrow('No connection');
  db.fail = null;
  expect(await createTournament(args({ name: 'Renamed', rounds: args().rounds.slice(0, 1) }))).toBe('L1');
  expect(db.leagues).toHaveLength(1);
  expect(db.leagues[0].name).toBe('Renamed');
  expect(db.events.map((e) => e.id)).toEqual(['r1']);
});

it('it all got there but the answer didn’t: trying again doubles nothing', async () => {
  await createTournament(args());
  await createTournament(args());
  expect(db.leagues).toHaveLength(1);
  expect(db.events).toHaveLength(2);
});

it('leaving instead removes what was made', async () => {
  db.fail = 'upsert league_events';
  await createTournament(args()).catch(() => {});
  await discardTournament('s1');
  expect(db.leagues).toEqual([]);
});
