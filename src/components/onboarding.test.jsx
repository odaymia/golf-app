// First open: the welcome, email and tour screens a new member sees.
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import SignIn from './SignIn.jsx';
import { Tour } from './Tour.jsx';
import { PushAsk } from './PushAsk.jsx';

const text = (el) => renderToStaticMarkup(el).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('first open', () => {
  it('someone new gets the welcome screen, with a way in for members', () => {
    const t = text(<SignIn start="welcome" />);
    expect(t).toMatch(/Get started/);
    expect(t).toMatch(/I already have an account/);
    expect(t).not.toMatch(/Email me a code/);
  });
  it('an invite goes straight to the email', () => {
    const t = text(<SignIn start="invited" />);
    expect(t).toMatch(/You’ve been invited/);
    expect(t).toMatch(/Email me a code/);
    expect(t).not.toMatch(/Back/);
  });
  it('someone who has signed in here before is welcomed back, password link included', () => {
    const t = text(<SignIn start="back" />);
    expect(t).toMatch(/Welcome back/);
    expect(t).toMatch(/Sign in with a password instead/);
  });
  it('the tour starts at 1 of 4 and the alerts screen can be turned down', () => {
    expect(text(<Tour onClose={() => {}} />)).toMatch(/1 of 4/);
    expect(text(<PushAsk onAnswer={() => {}} />)).toMatch(/Turn on alerts.*Not now/);
  });
});
