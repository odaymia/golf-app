import { describe, it, expect } from 'vitest';
import { appLinkQuery, splitLinks } from './linkify.js';

const links = (t) => splitLinks(t).filter((p) => p.href).map((p) => p.href);

describe('links in chat text', () => {
  it('finds full, www and bare links', () => {
    expect(links('tee times at https://example.com/book?d=12 now')).toEqual(['https://example.com/book?d=12']);
    expect(links('see www.golfnow.com')).toEqual(['https://www.golfnow.com']);
    expect(links('sign up: scribblegolfclub.com/app/?signup=ABC123')).toEqual(['https://scribblegolfclub.com/app/?signup=ABC123']);
  });
  it('keeps the words around the link, and the punctuation after it', () => {
    expect(splitLinks('Look: golf.com. Nice!')).toEqual([{ text: 'Look: ' }, { text: 'golf.com', href: 'https://golf.com' }, { text: '. Nice!' }]);
    expect(links('(https://example.com/x)')).toEqual(['https://example.com/x']);
    expect(links('https://en.wikipedia.org/wiki/Golf_(sport)')).toEqual(['https://en.wikipedia.org/wiki/Golf_(sport)']);
  });
  it('leaves plain text, numbers and email addresses alone', () => {
    expect(splitLinks('shot 82, thru 9.5 holes')).toEqual([{ text: 'shot 82, thru 9.5 holes' }]);
    expect(links('email me at mike@gmail.com')).toEqual([]);
    expect(splitLinks('')).toEqual([]);
  });
  it('Scribble links open inside the app', () => {
    expect(appLinkQuery('https://scribblegolfclub.com/app/?signup=ABC')).toBe('?signup=ABC');
    expect(appLinkQuery('https://www.scribblegolfclub.com/app/?join=X')).toBe('?join=X');
    expect(appLinkQuery('https://scribblegolfclub.com/live/?c=X')).toBeNull();
    expect(appLinkQuery('https://golf.com')).toBeNull();
  });
});
