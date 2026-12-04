import { describe, expect, it } from 'vitest';
import { leagueSettings } from './format.js';
import { normalizeSideColors, sideColorVars, TEAM_COLORS } from './teamColors.js';

const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

describe('team colors', () => {
  it('every color is readable under white text and as text on paper', () => {
    for (const c of Object.values(TEAM_COLORS)) {
      expect(contrast(c.hex, '#ffffff'), c.label).toBeGreaterThanOrEqual(4.5);
      expect(contrast(c.hex, '#f7f8f4'), c.label).toBeGreaterThanOrEqual(4.5);
    }
  });
  it('older tournaments stay blue and red', () => {
    expect(leagueSettings({ unit: 'ryder' }).sideColors).toEqual(['blue', 'red']);
  });
  it('keeps picked colors and never gives both sides the same one', () => {
    expect(normalizeSideColors(['green', 'purple'])).toEqual(['green', 'purple']);
    expect(normalizeSideColors(['red', 'blue'])).toEqual(['red', 'blue']);
    expect(normalizeSideColors(['red', 'red'])).toEqual(['red', 'blue']);
    expect(normalizeSideColors(['nope', 'blue'])).toEqual(['red', 'blue']);
    expect(normalizeSideColors(['green', 'toString'])).toEqual(['green', 'red']);
    expect(normalizeSideColors(null)).toEqual(['blue', 'red']);
  });
  it('only Ryder Cups override the app’s side colors', () => {
    expect(sideColorVars({ unit: 'teams', sideColors: ['green', 'gold'] })).toEqual({});
    expect(sideColorVars({ unit: 'ryder', sideColors: ['green', 'gold'] })['--side-a']).toBe(TEAM_COLORS.green.hex);
  });
});
