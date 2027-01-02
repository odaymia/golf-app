import { describe, expect, it } from 'vitest';
import { APP_STORE_URL, PLAY_STORE_URL, WEB_APP_URL, appInviteText, leagueInviteText, storeUrl } from './appLinks.js';

describe('invite texts', () => {
  it('gives iPhone and Android friends their own link', () => {
    expect(appInviteText()).toContain(APP_STORE_URL);
    expect(appInviteText()).toContain(PLAY_STORE_URL);
    expect(appInviteText()).toContain(WEB_APP_URL);
  });
  it('keeps the league link and code, and adds both stores', () => {
    const link = 'https://scribblegolfclub.com/app/?join=ABC123';
    const text = leagueInviteText('Tuesday Night', 'ABC123', link);
    expect(text).toContain(`${link}\n`);
    expect(text).toContain('enter code ABC123');
    expect(text).toContain(APP_STORE_URL);
    expect(text).toContain(PLAY_STORE_URL);
  });
  it('opens the right store for the phone', () => {
    expect(storeUrl('Mozilla/5.0 (Linux; Android 15; Pixel 9)')).toBe(PLAY_STORE_URL);
    expect(storeUrl('Mozilla/5.0 (iPhone; CPU iPhone OS 26_0)')).toBe(APP_STORE_URL);
  });
});
