import { useRef, useState } from 'react';
import { looksLikeEmail, sendCode, signInWithPassword, verifyCode } from '../lib/account.js';
import { firstScreen } from '../lib/onboarding.js';
import envelope from '../assets/art/envelope.webp';
import { Icon, Logo } from './ui.jsx';
import { useStatusBar } from './social/useStatusBar.js';
// The website's screenshots (demo account).
import scoresShot from '../site/img/scores.webp';
import boardShot from '../site/img/leaderboard.webp';

const CODE_LENGTH = 6;

// Welcome -> email -> code. New and returning members take the same steps (a
// new email makes an account); only the words differ. `start` is for tests.
export default function SignIn({ start = firstScreen() }) {
  const [step, setStep] = useState(start === 'welcome' ? 'welcome' : 'email'); // welcome | email | code | password
  const [returning, setReturning] = useState(start === 'back');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const checking = useRef(false);

  const go = (to) => {
    setError('');
    setNote('');
    setCode('');
    setStep(to);
  };

  async function send(again = false) {
    if (!looksLikeEmail(email)) return setError('Enter a valid email address.');
    setBusy(true);
    setError('');
    setNote('');
    try {
      await sendCode(email);
      setCode('');
      setStep('code');
      if (again) setNote('New code sent.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function submitPassword(e) {
    e.preventDefault();
    if (!looksLikeEmail(email) || !password) return setError('Enter your email and password.');
    setBusy(true);
    setError('');
    try {
      await signInWithPassword(email, password);
    } catch (err) {
      setError(/invalid/i.test(err.message) ? 'That email and password don’t match.' : err.message);
      setBusy(false);
    }
  }

  // Runs by itself once the last digit is in (typed, pasted or filled in by the phone).
  async function check(digits) {
    if (checking.current || digits.length < CODE_LENGTH) return;
    checking.current = true;
    setBusy(true);
    setError('');
    setNote('');
    try {
      await verifyCode(email, digits);
      // App hears the new session and moves on.
    } catch (err) {
      setError(err.message);
      setBusy(false);
    } finally {
      checking.current = false;
    }
  }

  if (step === 'welcome')
    return (
      <Welcome
        onNew={() => {
          setReturning(false);
          go('email');
        }}
        onBack={() => {
          setReturning(true);
          go('email');
        }}
      />
    );

  const backTo = step === 'email' ? (start === 'welcome' ? 'welcome' : null) : 'email';
  const failed = error && (
    <p className="search-error" role="alert">
      {error}
    </p>
  );
  const emailBox = (
    <label className="field">
      <span>Email</span>
      <input
        type="email"
        inputMode="email"
        autoComplete="email"
        autoCapitalize="none"
        autoFocus
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="you@example.com"
      />
    </label>
  );

  return (
    <div className="screen onb">
      <header className="onb-top">
        {backTo ? (
          <button className="hd-back" onClick={() => go(backTo)} aria-label="Back" disabled={busy}>
            <Icon name="back" />
            <span>Back</span>
          </button>
        ) : (
          <span />
        )}
        <Logo />
        <span />
      </header>

      {step === 'password' ? (
        <form className="onb-form" onSubmit={submitPassword} noValidate>
          <h1 className="onb-title">Sign in with your password</h1>
          {emailBox}
          <label className="field">
            <span>Password</span>
            <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          {failed}
          <button className="act act-pine" disabled={busy}>
            <span>{busy ? 'Signing in…' : 'Sign in'}</span>
          </button>
          <button type="button" className="onb-link" onClick={() => go('email')}>
            Use an email code instead
          </button>
        </form>
      ) : step === 'email' ? (
        <form
          className="onb-form"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
          noValidate
        >
          <h1 className="onb-title">{returning ? 'Welcome back' : 'What’s your email?'}</h1>
          <p className="onb-sub">
            {returning
              ? 'Enter the email you signed up with and we’ll send you a 6-digit code.'
              : start === 'invited'
                ? 'You’ve been invited. We’ll send you a 6-digit code to get you in, whether you’re new here or not.'
                : 'We’ll send you a 6-digit code. No password to remember.'}
          </p>
          {emailBox}
          {failed}
          <button className="act act-pine" disabled={busy}>
            <span>{busy ? 'Sending…' : 'Email me a code'}</span>
          </button>
          <p className="legal-links">
            By continuing you agree to the{' '}
            <a href="https://scribblegolfclub.com/terms/" target="_blank" rel="noreferrer">
              Terms of use
            </a>{' '}
            and{' '}
            <a href="https://scribblegolfclub.com/privacy/" target="_blank" rel="noreferrer">
              Privacy policy
            </a>
            .
          </p>
          <button type="button" className="onb-link" onClick={() => go('password')}>
            Sign in with a password instead
          </button>
        </form>
      ) : (
        <form
          className="onb-form"
          onSubmit={(e) => {
            e.preventDefault();
            check(code);
          }}
        >
          <img className="onb-art" src={envelope} alt="" />
          <h1 className="onb-title">Check your email</h1>
          <p className="onb-sub">
            We sent a code to <strong>{email.trim()}</strong>. It can take a minute; check spam too.
          </p>
          <label className="field">
            <span>6-digit code</span>
            <input
              className="code-input"
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus
              value={code}
              readOnly={busy}
              onChange={(e) => {
                const digits = e.target.value.replace(/\D/g, '').slice(0, CODE_LENGTH);
                setCode(digits);
                check(digits);
              }}
              placeholder="123456"
            />
          </label>
          {failed}
          {note && (
            <p className="onb-note" role="status">
              {note}
            </p>
          )}
          <button className="act act-pine" disabled={busy || code.length < CODE_LENGTH}>
            <span>{busy ? 'One moment…' : 'Continue'}</span>
          </button>
          <div className="onb-links">
            <button type="button" onClick={() => go('email')} disabled={busy}>
              Change email
            </button>
            <button type="button" onClick={() => send(true)} disabled={busy}>
              Send a new code
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

function Welcome({ onNew, onBack }) {
  useStatusBar(true, '#102C25');
  return (
    <div className="wel">
      <div className="wel-top">
        <Logo className="wel-logo" />
        <div className="wel-phones" aria-hidden="true">
          <img src={boardShot} alt="" />
          <img src={scoresShot} alt="" />
        </div>
      </div>
      <div className="wel-words">
        <h1>Golf with your friends, all in one app.</h1>
        <p>Keep score, run side games, and play in leagues and tournaments with live leaderboards.</p>
        <button className="act act-pine" onClick={onNew}>
          <span>Get started</span>
        </button>
        <button className="act act-outline" onClick={onBack}>
          <span>I already have an account</span>
        </button>
        <p className="wel-free">Free for players</p>
      </div>
    </div>
  );
}
