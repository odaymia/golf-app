import { describe, expect, it } from 'vitest';
import { averageText, brokeItems, careerCounts, fromRow, parItems, recentItems, recordItems, roundItems, specialItems } from './playerStats.js';

describe('player stats', () => {
  const s = fromRow({ rounds: 4, avg: '84.5', to_par: 12.5, best: 79, holes: 81, par3: 3.6, par4: 4.71, par5: '5.5' });
  it('shows averages for rounds and for each par', () => {
    expect(roundItems(s).map((x) => x.value)).toEqual(['84.5', '79', '4']);
    expect(parItems(s)).toEqual([
      { label: 'Par 3s', value: '3.60' },
      { label: 'Par 4s', value: '4.71' },
      { label: 'Par 5s', value: '5.50' },
    ]);
    expect(averageText(s)).toBe('12.5 over par');
  });
  it('leaves a dash where there is nothing yet', () => {
    const e = fromRow({ rounds: 0, avg: null, to_par: null, best: null, holes: 6, par3: 3, par4: 4.5, par5: null });
    expect(roundItems(e).map((x) => x.value)).toEqual(['–', '–', '0']);
    expect(parItems(e)[2].value).toBe('–');
    expect(averageText(e)).toBe(null);
    expect(averageText({ toPar: -1.2 })).toBe('1.2 under par');
    expect(averageText({ toPar: 0 })).toBe('Even par');
    expect(fromRow(null)).toBe(null);
  });
  it('lists the latest rounds, saying when one was cut short', () => {
    const r = fromRow({ recent: [{ course: 'Balboa', day: '2026-03-01', holes: 18, score: 88, to_par: 16, full: true }, { course: 'Balboa', day: '2026-02-01', holes: 12, score: 47, to_par: -1, full: false }] });
    expect(recentItems(r)).toEqual([
      { title: 'Balboa', sub: 'Mar 1, 2026', score: 88, toPar: '+16' },
      { title: 'Balboa', sub: 'Feb 1, 2026 · 12 holes', score: 47, toPar: '−1' },
    ]);
  });
  it('words the accolades, leaving out records they don’t have', () => {
    const at = { course: 'Balboa', day: '2026-03-01' };
    const c = {
      aces: 1, albatrosses: 0, eagles: 2, birdies: 9,
      best_round: { n: 72, to_par: 0, ...at }, best_nine: { n: 34, to_par: -2, ...at }, most_birdies: { n: 4, ...at }, most_pars: { n: 11, ...at },
      par_streak: { n: 7, ...at }, birdie_streak: { n: 1, ...at },
      special: [{ kind: 'ace', hole: 7, par: 3, ...at }], broke: [{ n: 80, score: 72, ...at }],
    };
    expect(careerCounts(c).map((x) => x.value)).toEqual([1, 0, 2, 9]);
    expect(recordItems(c).map((x) => [x.label, x.value])).toEqual([
      ['Best round', '72 (E)'],
      ['Best nine', '34 (−2)'],
      ['Most birdies in a round', '4'],
      ['Most pars in a round', '11'],
      ['Pars or better in a row', '7'],
    ]);
    expect(specialItems(c)).toEqual([{ label: 'Hole in one', value: 'Hole 7, par 3', sub: 'Balboa · Mar 1, 2026' }]);
    expect(brokeItems(c)[0].label).toBe('Broke 80');
    expect(recordItems({ best_round: null })).toEqual([]);
    expect(fromRow({ rounds: 1 }).career).toBe(null);
  });
});
