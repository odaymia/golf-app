import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GUIDE_GROUPS, GUIDES, guideBySlug, guideUrl, richParts } from './guides.js';
import { guidePage, guideSlugFromPath } from './guidePages.js';

const files = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(join(dir, f.name)) : /\.jsx?$/.test(f.name) && !/\.test\.|^guide|^tour\./i.test(f.name) ? [join(dir, f.name)] : []));
const strings = (g) => g.sections.flatMap((s) => [...(s.steps ?? []), ...(s.items ?? []).flat(), s.text, s.tip].filter(Boolean));

describe('how-to guides', () => {
  it('are complete, and link only to guides that exist', () => {
    expect(new Set(GUIDES.map((g) => g.slug)).size).toBe(GUIDES.length);
    for (const g of GUIDES) {
      expect(g.title && g.blurb && g.intro).toBeTruthy();
      expect(GUIDE_GROUPS.some((k) => k.key === g.group)).toBe(true);
      for (const s of g.sections) expect([s.steps, s.items, s.text].filter(Boolean)).toHaveLength(1);
      for (const n of g.next) expect(guideBySlug(n) && n !== g.slug).toBeTruthy();
    }
  });

  it('name buttons and tabs the way the app does', () => {
    const app = files('src').map((f) => readFileSync(f, 'utf8')).join('\n').replace(/&rsquo;/g, '’').replace(/&amp;/g, '&');
    const missing = [];
    for (const g of GUIDES)
      for (const s of strings(g)) {
        expect(s.split('**').length % 2).toBe(1); // every ** is closed
        for (const p of richParts(s)) if (p.bold && p.text !== '+' && !app.includes(p.text.replace(/:$/, ''))) missing.push(`${g.slug}: ${p.text}`);
      }
    expect(missing).toEqual([]);
  });

  it('keep to the App Store wording: side games, no prices', () => {
    expect(JSON.stringify(GUIDES)).not.toMatch(/\bbet(s|ting)?\b|wager|gambl|\$\d/i);
  });

  it('have a website page each', () => {
    for (const g of GUIDES) {
      expect(existsSync(`guides/${g.slug}/index.html`)).toBe(true);
      const html = guidePage(g.slug);
      expect(html).toContain(`<link rel="canonical" href="${guideUrl(g.slug)}" />`);
      expect(html).not.toMatch(/\*\*|undefined|\[object/);
      expect(guidePage()).toContain(`href="/guides/${g.slug}/"`);
    }
    expect(guideSlugFromPath('/guides/leagues/index.html')).toBe('leagues');
    expect(guideSlugFromPath('/guides/index.html')).toBe(null);
    expect(guideSlugFromPath('/support/index.html')).toBe(undefined);
    expect(guidePage('nope')).toContain('<h1>How-to guides</h1>');
  });
});
