import { describe, expect, it } from 'vitest';
import { APP_STORE_URL, WEB_APP_URL, appInviteText, leagueInviteText } from './appLinks.js';

describe('invite texts', () => {
  it('gives iPhone and Android friends their own link', () => {
    expect(appInviteText()).toContain(APP_STORE_URL);
    expect(appInviteText()).toContain(WEB_APP_URL);
  });
  it('keeps the league link and code, and adds the App Store', () => {
    const link = 'https://scribblegolfclub.com/app/?join=ABC123';
    const text = leagueInviteText('Tuesday Night', 'ABC123', link);
    expect(text).toContain(`${link}\n`);
    expect(text).toContain('enter code ABC123');
    expect(text).toContain(APP_STORE_URL);
  });
});
