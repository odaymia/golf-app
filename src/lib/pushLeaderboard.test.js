import { describe, it, expect } from 'vitest';
import { generateKeyPairSync, createVerify } from 'node:crypto';
import { cardState, apnsPayload, apnsJwt, boardHash } from '../../supabase/functions/push-leaderboard/index.ts';

const rows = [
  { pos: '1', name: 'Mike T.', score: '-3', thru: '12', ids: ['m1'] },
  { pos: '2', name: 'Dave K.', score: '-1', thru: '11', ids: ['m2'] },
  { pos: 'T3', name: 'Sam O.', score: 'E', thru: '10', ids: ['m3'] },
  { pos: 'T3', name: 'Joe L.', score: 'E', thru: 'F', ids: ['m4'] },
  { pos: '5', name: 'Omar D.', score: '+2', thru: '12', ids: ['me'] },
];

describe('push-leaderboard cards', () => {
  it("each phone gets the top 4 with its own row swapped in last", () => {
    const mine = cardState(rows, 'me', 'Live');
    expect(mine.rows.map((r) => r.name)).toEqual(['Mike T.', 'Dave K.', 'Sam O.', 'Omar D.']);
    expect(mine.rows[3].me).toBe(true);
    expect([mine.myPos, mine.myScore, mine.myThru]).toEqual(['5', '+2', '12']);
    const leader = cardState(rows, 'm1', 'Live');
    expect(leader.rows.map((r) => r.me)).toEqual([true, false, false, false]);
    expect(leader.myPos).toBe('1');
    // the Swift side decodes exactly these keys (no ids)
    expect(Object.keys(leader.rows[0]).sort()).toEqual(['me', 'name', 'pos', 'score', 'thru']);
  });
  it('keeps the money column; your match beats your team (Ryder Cup)', () => {
    const casual = cardState([{ pos: '1', name: 'A', score: 'E', thru: '3', ids: ['p1'], extra: '+$5' }], 'p1', 'Live');
    expect(casual.rows[0]).toEqual({ pos: '1', name: 'A', score: 'E', thru: '3', me: true, extra: '+$5' });
    const ryder = cardState(
      [
        { pos: '', name: 'USA', score: '2', thru: '', ids: ['me', 'x'], kind: 'team' },
        { pos: '', name: 'Europe', score: '1', thru: '', ids: ['y'], kind: 'team' },
        { pos: '', name: 'A v B', score: 'AS', thru: '4', ids: ['x', 'y'], kind: 'match' },
        { pos: '', name: 'C v D', score: 'AS', thru: '4', ids: ['c', 'd'], kind: 'match' },
        { pos: '', name: 'Me v E', score: 'Me 1UP', thru: '4', ids: ['me', 'e'], kind: 'match' },
      ],
      'me',
      'Live',
    );
    expect(ryder.rows.map((r) => r.name)).toEqual(['USA', 'Europe', 'A v B', 'Me v E']);
    expect([ryder.myPos, ryder.myScore]).toEqual(['⛳', 'Me 1UP']);
    expect('kind' in ryder.rows[0]).toBe(false);
  });
  it('a watcher not on the board just sees the top 4', () => {
    const s = cardState(rows, null, 'Live');
    expect(s.rows).toHaveLength(4);
    expect('myPos' in s).toBe(false);
  });
  it('APNs body: update while live, end with a 30-minute dismissal when final', () => {
    const live = apnsPayload({ rows: [], status: 'Live' }, false, 1000);
    expect(live).toEqual({ aps: { timestamp: 1000, event: 'update', 'content-state': { rows: [], status: 'Live' } } });
    const final = apnsPayload({ rows: [], status: 'Final' }, true, 1000);
    expect(final.aps.event).toBe('end');
    expect(final.aps['dismissal-date']).toBe(2800);
  });
  it('signs an ES256 token Apple can verify with the push key', async () => {
    const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    const pem = privateKey.export({ type: 'pkcs8', format: 'pem' });
    const token = await apnsJwt(pem, 'ABC123DEFG', 'TEAM123456', 1700000000);
    const [h, b, s] = token.split('.');
    expect(JSON.parse(Buffer.from(h, 'base64url'))).toEqual({ alg: 'ES256', kid: 'ABC123DEFG' });
    expect(JSON.parse(Buffer.from(b, 'base64url'))).toEqual({ iss: 'TEAM123456', iat: 1700000000 });
    const verify = createVerify('SHA256').update(`${h}.${b}`);
    expect(verify.verify({ key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(s, 'base64url'))).toBe(true);
  });
  it('the same board hashes the same (repeats are skipped)', async () => {
    expect(await boardHash({ rows })).toBe(await boardHash({ rows }));
    expect(await boardHash({ rows })).not.toBe(await boardHash({ rows: rows.slice(1) }));
  });
});
