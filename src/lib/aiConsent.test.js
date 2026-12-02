import { describe, expect, it } from 'vitest';
import { aiRecapAllowed, setAiRecapAllowed, AI_RECAP_DISCLOSURE } from './aiConsent.js';

const memory = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};

describe('AI recap permission', () => {
  it('is off until allowed, and can be taken back', () => {
    const s = memory();
    expect(aiRecapAllowed(s)).toBe(false);
    setAiRecapAllowed(true, s);
    expect(aiRecapAllowed(s)).toBe(true);
    setAiRecapAllowed(false, s);
    expect(aiRecapAllowed(s)).toBe(false);
  });

  it('treats a broken or missing store as not allowed', () => {
    const broken = { getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('no'); }, removeItem: () => {} };
    expect(aiRecapAllowed(broken)).toBe(false);
    expect(() => setAiRecapAllowed(true, broken)).not.toThrow();
    expect(aiRecapAllowed(undefined)).toBe(false);
  });

  it('names Anthropic and what is sent', () => {
    expect(AI_RECAP_DISCLOSURE).toMatch(/Anthropic/);
    expect(AI_RECAP_DISCLOSURE).toMatch(/names, scores/);
  });
});
