import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const native = vi.hoisted(() => ({ platform: 'ios', plugin: {} }));
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => native.platform !== 'web', getPlatform: () => native.platform },
  registerPlugin: () => new Proxy({}, { get: (_, name) => (...args) => native.plugin[name](...args) }),
}));

// A fresh copy of the module = the app was closed and opened again.
const open = async () => {
  vi.resetModules();
  return import('./adEvents.js');
};
const NOW = new Date(2026, 11, 26, 14).getTime();
const round = { kind: 'casual', id: 'r1', userId: 'u1', card: [4, null, null], when: NOW - 3600_000, final: false };

beforeEach(() => {
  native.platform = 'ios';
  native.plugin = {
    askTracking: vi.fn(async () => ({ asked: true })),
    completedRegistration: vi.fn(async () => ({ sent: true })),
    playedRound: vi.fn(async () => ({ sent: true })),
  };
  const saved = new Map();
  vi.stubGlobal('localStorage', { getItem: (k) => saved.get(k) ?? null, setItem: (k, v) => saved.set(k, String(v)) });
});

describe('sign-up', () => {
  it('is reported once, even after the app is reopened', async () => {
    let ads = await open();
    await Promise.all([ads.registrationCompleted('u1'), ads.registrationCompleted('u1')]);
    ads = await open();
    await ads.registrationCompleted('u1');
    expect(native.plugin.completedRegistration).toHaveBeenCalledTimes(1);
    expect(native.plugin.completedRegistration).toHaveBeenCalledWith(); // nothing about the person
  });
});

describe('a scored round', () => {
  it.each(['casual', 'league', 'tournament'])('%s: sends only the kind of round', async (kind) => {
    const ads = await open();
    await ads.roundPlayed({ ...round, kind }, NOW);
    expect(native.plugin.playedRound.mock.calls).toEqual([[{ kind }]]);
  });

  it('counts once however many scores follow, and again for the next round', async () => {
    let ads = await open();
    await Promise.all([ads.roundPlayed(round, NOW), ads.roundPlayed({ ...round, card: [4, 5, null] }, NOW)]);
    ads = await open();
    await ads.roundPlayed({ ...round, card: [4, 5, 3], final: true }, NOW);
    expect(native.plugin.playedRound).toHaveBeenCalledTimes(1);
    await ads.roundPlayed({ ...round, id: 'r2' }, NOW);
    expect(native.plugin.playedRound).toHaveBeenCalledTimes(2);
  });

  it('needs a score on my own card', async () => {
    const ads = await open();
    await ads.roundPlayed({ ...round, card: [null, null] }, NOW);
    await ads.roundPlayed({ ...round, card: undefined }, NOW);
    expect(native.plugin.playedRound).not.toHaveBeenCalled();
  });

  it('ignores old rounds opened again', async () => {
    const { playedNow } = await open();
    expect(playedNow({ when: NOW - 3600_000, final: true }, NOW)).toBe(true);
    expect(playedNow({ when: NOW - 3 * 86400_000 }, NOW)).toBe(false);
    expect(playedNow({ when: '2026-12-26' }, NOW)).toBe(true);
    expect(playedNow({ when: '2026-12-25', final: true }, NOW)).toBe(true);
    expect(playedNow({ when: '2026-12-24' }, NOW)).toBe(false);
    expect(playedNow({ when: '2027-01-02' }, NOW)).toBe(false);
    expect(playedNow({ when: null, final: false }, NOW)).toBe(true);
    expect(playedNow({ when: null, final: true }, NOW)).toBe(false);
  });

  it('is tried again when it did not go, and never throws', async () => {
    const ads = await open();
    native.plugin.playedRound.mockRejectedValueOnce(new Error('no')).mockResolvedValueOnce({ sent: false });
    for (let i = 0; i < 4; i++) await ads.roundPlayed(round, NOW);
    expect(native.plugin.playedRound).toHaveBeenCalledTimes(3);
  });
});

describe('website and Android', () => {
  it.each(['web', 'android'])('%s sends and asks nothing', async (platform) => {
    native.platform = platform;
    const ads = await open();
    await ads.askAdTracking();
    await ads.registrationCompleted('u1');
    await ads.roundPlayed(round, NOW);
    for (const fn of Object.values(native.plugin)) expect(fn).not.toHaveBeenCalled();
  });
});

describe('iPhone project settings', () => {
  const plist = readFileSync('ios/App/App/Info.plist', 'utf8');
  const project = readFileSync('ios/App/App.xcodeproj/project.pbxproj', 'utf8');
  const value = (key) => plist.match(new RegExp(`<key>${key}</key>\\s*(?:<string>(.*?)</string>|<(true|false)/>)`))?.slice(1).find(Boolean);

  it('points at the right Meta app and keeps the token out of the public repo', () => {
    expect(value('FacebookAppID')).toBe('2648339275638545');
    expect(value('FacebookClientToken')).toBe('$(META_CLIENT_TOKEN)');
    expect(value('NSUserTrackingUsageDescription')).toBeTruthy();
  });
  it('logs installs and opens, and not screen titles, links or layouts', () => {
    expect(value('FacebookAutoLogAppEventsEnabled')).toBe('true');
    expect(value('FBSDKAutoLogMetaDataEnabled')).toBe('false');
    expect(value('FBSDKAutoLogProductImprovementEnabled')).toBe('false');
    // Turning this off sends Meta an "opt out" of the very measurement the ads need.
    expect(plist).not.toContain('FBSDKAemAutoSetupEnabled');
  });
  it('has the same version as the app', async () => {
    const { APP_VERSION } = await import('./appVersion.js');
    const versions = [...project.matchAll(/MARKETING_VERSION = (.*?);/g)].map((m) => m[1]);
    expect(versions).toEqual(Array(4).fill(APP_VERSION));
  });
});
