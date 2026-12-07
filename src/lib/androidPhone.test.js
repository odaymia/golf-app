import { describe, expect, it, vi } from 'vitest';
vi.mock('@capacitor/core', () => ({ Capacitor: { getPlatform: () => 'web' }, registerPlugin: () => ({}) }));
import { backTarget, keyboardWatcher, pressBack, shareText } from './androidPhone.js';

// Just enough of a page: elements with classes, children and a click count.
function el(cls, { visible = true, kids = [], on = false } = {}) {
  const me = {
    cls,
    clicks: 0,
    click: () => me.clicks++,
    getClientRects: () => (visible ? [1] : []),
    matches: (sel) => (sel === '.on' ? on : sel.split(', ').includes(`.${cls}`)),
    querySelectorAll: (sel) => all(kids).filter((k) => sel.split(', ').some((s) => s === `.${k.cls}`)),
  };
  me.kids = kids;
  return me;
}
const all = (list) => list.flatMap((k) => [k, ...all(k.kids)]);
const page = (...kids) => ({
  ...el('page', { kids }),
  querySelector: () => all(kids).find((k) => k.cls === 'bn-tab') ?? null,
});

describe('Android back button', () => {
  it('presses the Back button on the screen', () => {
    const back = el('hd-back');
    expect(pressBack(page(back, el('bn-tab', { on: true })))).toBe(true);
    expect(back.clicks).toBe(1);
  });
  it('closes the newest pop-up first and leaves the screen under it', () => {
    const back = el('hd-back');
    const sheet = el('sheet-backdrop');
    const confirm = el('confirm-backdrop');
    pressBack(page(back, sheet, confirm));
    expect([back.clicks, sheet.clicks, confirm.clicks]).toEqual([0, 0, 1]);
  });
  it('uses the Back button inside a full-screen card, not the one behind it', () => {
    const behind = el('hd-back');
    const inside = el('hd-back');
    expect(backTarget(page(behind, el('card-over', { kids: [inside] })))).toBe(inside);
  });
  it('goes from Feed or Profile to Golf, and leaves the app from Golf', () => {
    const golf = el('bn-tab');
    expect(backTarget(page(golf))).toBe(golf);
    expect(pressBack(page(el('bn-tab', { on: true })))).toBe(false);
    expect(pressBack(page())).toBe(false); // sign-in
  });
  it('steps the first-time tour back, and closes it from the first card', () => {
    const behind = el('hd-back');
    const back = el('tour-back');
    pressBack(page(behind, el('tour', { kids: [back] })));
    expect([behind.clicks, back.clicks]).toEqual([0, 1]);
    // Nothing to press inside it: Back is used up, the app stays open.
    expect(pressBack(page(el('bn-tab', { on: true }), el('tour')))).toBe(true);
  });
  it('skips a Back button that is hidden', () => {
    expect(backTarget(page(el('hd-back', { visible: false }), el('bn-tab', { on: true })))).toBe(null);
  });
});

it('shares the text and the link together', () => {
  expect(shareText({ title: 'x', text: 'A post', url: 'https://a.b' })).toBe('A post\nhttps://a.b');
  expect(shareText({ text: 'Only text' })).toBe('Only text');
});

it('knows when the keyboard is up, and that turning the phone is not it', () => {
  const up = keyboardWatcher();
  expect([up(400, 840), up(400, 530), up(400, 840), up(840, 400), up(840, 200)]).toEqual([false, true, false, false, true]);
});
