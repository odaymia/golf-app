import { describe, expect, it } from 'vitest';
import { ALL_SCORES, nextRow, quickScores } from './scorePad.js';

describe('score pad', () => {
  const keys = ['a', 'b', 'c', 'd'];
  const needs = (...open) => (k) => open.includes(k);
  it('moves down to the next row without a score, then back to the top', () => {
    expect(nextRow(keys, 'a', needs('a', 'b', 'c'))).toBe('b');
    expect(nextRow(keys, 'b', needs('d'))).toBe('d');
    expect(nextRow(keys, 'd', needs('a', 'd'))).toBe('a');
  });
  it('fixing one score on a finished hole stays on that player', () => {
    expect(nextRow(keys, 'b', needs())).toBe('b');
    expect(nextRow(keys, 'b', needs('b'))).toBe('b');
  });
  it('the quick buttons never limit what can be entered', () => {
    expect(ALL_SCORES).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]);
    for (const par of [3, 4, 5, 6]) expect(quickScores(par).every((n) => ALL_SCORES.includes(n))).toBe(true);
  });
  it('the quick buttons follow the hole’s par', () => {
    expect(quickScores(3)).toEqual([1, 2, 3, 4, 5]);
    expect(quickScores(4)).toEqual([2, 3, 4, 5, 6]);
    expect(quickScores(5)).toEqual([3, 4, 5, 6, 7]);
    expect(quickScores(undefined)).toEqual([2, 3, 4, 5, 6]);
  });
});
