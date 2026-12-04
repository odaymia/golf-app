import { describe, expect, it } from 'vitest';
import { fromRow, parItems, roundItems, toParText } from './playerStats.js';

describe('player stats', () => {
  const s = fromRow({ rounds: 4, avg: '84.5', to_par: 12.5, best: 79, holes: 81, par3: 3.6, par4: 4.71, par5: '5.5' });
  it('shows averages for rounds and for each par', () => {
    expect(roundItems(s).map((x) => x.value)).toEqual(['84.5', '79', '4']);
    expect(parItems(s)).toEqual([
      { label: 'Par 3s', value: '3.60' },
      { label: 'Par 4s', value: '4.71' },
      { label: 'Par 5s', value: '5.50' },
    ]);
    expect(toParText(s)).toBe('Averages 12.5 over par');
  });
  it('leaves a dash where there is nothing yet', () => {
    const e = fromRow({ rounds: 0, avg: null, to_par: null, best: null, holes: 6, par3: 3, par4: 4.5, par5: null });
    expect(roundItems(e).map((x) => x.value)).toEqual(['–', '–', '0']);
    expect(parItems(e)[2].value).toBe('–');
    expect(toParText(e)).toBe(null);
    expect(toParText({ toPar: -1.2 })).toBe('Averages 1.2 under par');
    expect(toParText({ toPar: 0 })).toBe('Averages even par');
    expect(fromRow(null)).toBe(null);
  });
});
