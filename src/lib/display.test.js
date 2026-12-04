import { describe, expect, it } from 'vitest';
import { cardTotals, ordinal, placeBig, placeText, pointsText, signedMoney, toParText, withStop } from './display.js';

describe('display', () => {
  it('to par with a real minus', () => {
    expect([-3, 0, 2, null].map(toParText)).toEqual(['−3', 'E', '+2', '–']);
  });
  it('signed money keeps cents and always shows the sign', () => {
    expect([1800, -1450, 0].map(signedMoney)).toEqual(['+$18', '−$14.50', '$0']);
  });
  it('ordinals and ties', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 112].map(ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '112th']);
    expect(placeText(3, [1, 2, 3, 3])).toBe('T3');
    expect(placeBig(1, [1, 2, 3, 3])).toBe('1st');
    expect(placeBig(3, [1, 2, 3, 3])).toBe('T3');
    expect(placeBig(null, [])).toBe('–');
  });
  it('points keep their precision', () => {
    expect([1135, 317.5, 48.25, null].map(pointsText)).toEqual(['1,135', '317.5', '48.25', '–']);
  });
  it('titles end with one full stop', () => {
    expect(withStop('Scribble Classic')).toBe('Scribble Classic.');
    expect(withStop('Who won? ')).toBe('Who won?');
  });
  it('card totals skip unplayed holes', () => {
    const holes = [{ par: 4 }, { par: 3 }, { par: 5 }];
    const t = cardTotals(holes, [5, null, 4], [1, 0, 1]);
    expect(t).toMatchObject({ played: 2, par: 9, parAll: 12, gross: 9, net: 7, strokes: 2, grossToPar: 0, netToPar: -2, complete: false });
    expect(cardTotals(holes, [null, null, null])).toMatchObject({ played: 0, grossToPar: null, netToPar: null });
    expect(cardTotals(holes, [4, 3, null], [], 0, 2).complete).toBe(true);
  });
});
