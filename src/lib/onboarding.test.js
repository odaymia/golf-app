import { describe, expect, it } from 'vitest';
import { firstFree, firstScreen, markBeenHere, pushLater, setPushLater, setUsernameLater, usernameIdeas, usernameLater, cleanCode, codeCameWhole } from './onboarding.js';
import { usernameProblem } from './socialFormat.js';

const memory = (data = {}) => ({
  getItem: (k) => (k in data ? data[k] : null),
  setItem: (k, v) => (data[k] = String(v)),
});

describe('first screen', () => {
  it('welcomes someone new, and skips ahead for invites and returning members', () => {
    const phone = memory();
    expect(firstScreen({ local: phone, session: memory() })).toBe('welcome');
    markBeenHere(phone);
    expect(firstScreen({ local: phone, session: memory() })).toBe('back');
    expect(firstScreen({ local: memory(), session: memory({ 'golf-app:join': 'ABC123' }) })).toBe('invited');
    expect(firstScreen({ local: phone, session: memory({ 'golf-app:signup': 'ABC123' }) })).toBe('invited');
  });
  it('works with storage blocked', () => {
    const broken = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    expect(firstScreen({ local: broken, session: broken })).toBe('welcome');
    expect(() => markBeenHere(broken)).not.toThrow();
    expect(pushLater(broken)).toBe(false);
  });
});

describe('asked once', () => {
  it('remembers Not now for alerts, and Later per member', () => {
    const phone = memory();
    expect(pushLater(phone)).toBe(false);
    setPushLater(phone);
    expect(pushLater(phone)).toBe(true);
    setUsernameLater('a', phone);
    expect(usernameLater('a', phone)).toBe(true);
    expect(usernameLater('b', phone)).toBe(false);
  });
});

describe('username ideas', () => {
  const half = () => 0.5;
  it('come from the name, best first', () => {
    expect(usernameIdeas('José  Díaz', half)).toEqual(['josediaz', 'jose.diaz', 'josediazgolf', 'josediaz55', 'josediaz5500']);
  });
  it('are always allowed usernames', () => {
    for (const n of ['Al', 'Bo Li', "Sean O'Brien-Smith Jr.", 'Bartholomew Featherstonehaugh', 'X', '7'])
      for (const u of usernameIdeas(n)) expect(usernameProblem(u)).toBe(null);
    expect(usernameIdeas('Al', half)[0]).toBe('algolf');
  });
  it('none for a name without letters a username can use', () => {
    expect(usernameIdeas('')).toEqual([]);
    expect(usernameIdeas('김민준')).toEqual([]);
  });
  it('skips the ones that are taken', () => {
    expect(firstFree(['a1x', 'b1x'], new Set(['a1x']))).toBe('b1x');
    expect(firstFree(['a1x'], new Set(['a1x']))).toBe(null);
  });
});

describe('the emailed code', () => {
  it('keeps every digit of a 6, 8 or 10 digit code', () => {
    expect(cleanCode('123456')).toBe('123456');
    expect(cleanCode(' 1234 5678 ')).toBe('12345678');
    expect(cleanCode('1234567890')).toBe('1234567890');
  });
  it('sends itself only when it arrives whole, never at a typed 6th digit', () => {
    expect(codeCameWhole('', '12345678')).toBe(true);
    expect(codeCameWhole('', '123456')).toBe(true);
    expect(codeCameWhole('12345', '123456')).toBe(false);
    expect(codeCameWhole('1234567', '12345678')).toBe(false);
  });
});
