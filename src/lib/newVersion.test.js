import { describe, expect, it, vi } from 'vitest';
import { closeNewVersion, isNewer, newVersion } from './newVersion.js';

const memory = () => {
  const data = {};
  return { getItem: (k) => data[k] ?? null, setItem: (k, v) => (data[k] = String(v)) };
};
const HOUR = 3600_000;
const T = 1_800_000_000_000;

describe('new version card', () => {
  it('compares versions by number', () => {
    expect(isNewer('1.1.2', '1.1.1')).toBe(true);
    expect(isNewer('1.10.0', '1.9.9')).toBe(true);
    expect(isNewer('1.2', '1.1.9')).toBe(true);
    expect(isNewer('1.1', '1.1.0')).toBe(false);
    expect(isNewer('1.1.1', '1.1.1')).toBe(false);
    expect(isNewer('1.1.0', '1.1.1')).toBe(false); // a test build ahead of the App Store
    expect(isNewer('soon', '1.1.1')).toBe(false);
    expect(isNewer(undefined, '1.1.1')).toBe(false);
  });

  it('asks Apple at most twice a day', async () => {
    const store = memory();
    const ask = vi.fn(async () => '1.1.2');
    const at = (now) => newVersion({ current: '1.1.1', store, now, ask });
    expect(await at(T)).toBe('1.1.2');
    expect(await at(T + 11 * HOUR)).toBe('1.1.2');
    expect(ask).toHaveBeenCalledTimes(1);
    await at(T + 13 * HOUR);
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it('stays closed for that version, and comes back for the next one', async () => {
    const store = memory();
    let out = '1.1.2';
    const at = (now) => newVersion({ current: '1.1.1', store, now, ask: async () => out });
    expect(await at(T)).toBe('1.1.2');
    closeNewVersion('1.1.2', store);
    expect(await at(T + HOUR)).toBe(null);
    out = '1.1.3';
    expect(await at(T + 13 * HOUR)).toBe('1.1.3');
  });

  it('goes away once they update', async () => {
    const store = memory();
    const ask = async () => '1.1.2';
    expect(await newVersion({ current: '1.1.1', store, now: T, ask })).toBe('1.1.2');
    expect(await newVersion({ current: '1.1.2', store, now: T + 1, ask })).toBe(null);
  });

  it('says nothing with no signal, a strange answer or blocked storage', async () => {
    const no = async () => {
      throw new Error('offline');
    };
    expect(await newVersion({ current: '1.1.1', store: memory(), now: T, ask: no })).toBe(null);
    expect(await newVersion({ current: '1.1.1', store: memory(), now: T, ask: async () => null })).toBe(null);
    const blocked = { getItem: () => { throw new Error('blocked'); }, setItem: () => {} };
    expect(await newVersion({ current: '1.1.1', store: blocked, now: T, ask: async () => '9.0' })).toBe(null);
  });
});
