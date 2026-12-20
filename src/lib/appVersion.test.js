import { describe, expect, it } from 'vitest';
import { APP_VERSION, appKind, appLabel, appTag, tooOld } from './appVersion.js';

describe('app version', () => {
  it('names where the app runs', () => {
    expect(appKind({ platform: 'ios' })).toBe('iphone');
    expect(appKind({ platform: 'android' })).toBe('android');
    expect(appKind({ platform: 'web', standalone: true })).toBe('homescreen');
    expect(appKind()).toBe('browser');
  });
  it('labels it for the dashboard', () => {
    expect(appLabel(appTag('iphone'))).toBe(`iPhone ${APP_VERSION}`);
    expect(appLabel(appTag('browser'))).toBe('Browser');
    expect(appLabel(appTag('homescreen'))).toBe('Home screen');
    expect(appLabel('old')).toBe('Old version');
    expect(appLabel('old iphone')).toBe('iPhone, old version');
    expect(appLabel('old web')).toBe('Web page, not refreshed');
    expect(appLabel(null)).toBe('');
  });
  it('knows when the app is too old', () => {
    expect(tooOld({ level: 3 }, 2)).toBe(true);
    expect(tooOld({ level: 2 }, 2)).toBe(false);
    expect(tooOld(null, 2)).toBe(false);
  });
});
