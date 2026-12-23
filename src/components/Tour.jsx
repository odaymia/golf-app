// The first-time tour (lib/tour.js has the cards and when it opens): a deck
// of cards over the app, each with a small drawing of the screen it's about.
// A deck rather than callouts on the real screens because a new member's
// screens are still empty (no rounds, clubs or posts to point at), and a
// deck reads the same offline, on a phone and on a computer.
// Next / Back / Skip, swipe, arrow keys and Escape; Android's Back button
// steps back (the `.tour-back` button) and closes it from the first card.
import { useEffect, useRef, useState } from 'react';
import { TOUR_EVENT, TOUR_STEPS, setTourSeen, swipeDirection, tourStep } from '../lib/tour.js';
import { openGuide } from '../lib/guides.js';
import { Icon, Logo, PenCircle, TransferRow, YouChip, LivePill } from './ui.jsx';

// Mounted once beside the app; opens on openTour().
export default function TourHost() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(TOUR_EVENT, show);
    return () => window.removeEventListener(TOUR_EVENT, show);
  }, []);
  if (!open) return null;
  return (
    <Tour
      onClose={() => {
        setTourSeen();
        setOpen(false);
      }}
    />
  );
}

export function Tour({ onClose, steps = TOUR_STEPS }) {
  const [i, setI] = useState(0);
  const step = steps[i];
  const last = i === steps.length - 1;
  const boxRef = useRef(null);
  const touch = useRef(null);

  const go = (delta) => {
    const to = tourStep(i, delta, steps.length);
    if (to == null) onClose();
    else setI(to);
  };

  // Keyboard and screen reader land on the tour when it opens.
  useEffect(() => {
    boxRef.current?.focus({ preventScroll: true });
  }, []);

  // The app behind stays put while the tour is up.
  useEffect(() => {
    const html = document.documentElement;
    html.classList.add('touring');
    return () => html.classList.remove('touring');
  }, []);

  const onKey = (e) => {
    if (e.key === 'Escape') onClose();
    else if (e.key === 'ArrowRight' && !last) go(1);
    else if (e.key === 'ArrowLeft' && i > 0) go(-1);
  };

  return (
    <div
      className="tour"
      ref={boxRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-labelledby="tour-title"
      onKeyDown={onKey}
      onTouchStart={(e) => {
        const t = e.touches[0];
        touch.current = { x: t.clientX, y: t.clientY };
      }}
      onTouchEnd={(e) => {
        const start = touch.current;
        touch.current = null;
        if (!start) return;
        const t = e.changedTouches[0];
        const dir = swipeDirection(t.clientX - start.x, t.clientY - start.y);
        if (dir === -1 && !last) go(1);
        else if (dir === 1 && i > 0) go(-1);
      }}
    >
      <div className="tour-card">
        <div className="tour-top">
          <span className="tour-count" aria-live="polite">
            {i + 1} of {steps.length}
          </span>
          {!last && (
            <button className={`tour-skip${i === 0 ? ' tour-back' : ''}`} onClick={onClose}>
              Skip
            </button>
          )}
        </div>

        {step.art && (
          <div className="tour-art" aria-hidden="true">
            <Art kind={step.art} />
          </div>
        )}

        <div className="tour-words" key={step.key}>
          <p className="tour-kicker">{step.kicker}</p>
          <h1 id="tour-title" className="tour-title">
            {step.title}
          </h1>
          <p className="tour-body">{step.body}</p>
          {step.points?.length > 0 && (
            <ul className="tour-points">
              {step.points.map((p) => (
                <li key={p}>
                  <Icon name="check" size={18} />
                  <span>{p}</span>
                </li>
              ))}
            </ul>
          )}
          {step.guide && (
            <button className="tour-guide" onClick={() => openGuide(step.guide)}>
              See how it works
              <Icon name="next" size={18} />
            </button>
          )}
          {step.choices && (
            <ul className="tour-choices">
              {step.choices.map(([slug, words]) => (
                <li key={slug}>
                  <button
                    onClick={() => {
                      onClose();
                      openGuide(slug);
                    }}
                  >
                    <span>{words}</span>
                    <Icon name="next" size={20} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="tour-dots" aria-hidden="true">
          {steps.map((s, n) => (
            <i key={s.key} className={n === i ? 'on' : ''} />
          ))}
        </div>

        <div className="tour-nav">
          {i > 0 ? (
            <button className="act act-outline tour-back" onClick={() => go(-1)} aria-label="Back">
              <Icon name="back" size={22} />
              <span>Back</span>
            </button>
          ) : (
            <span />
          )}
          <button className="act act-pine" onClick={() => go(1)}>
            <span>{last ? 'Start playing' : i === 0 ? 'Show me' : 'Next'}</span>
            {!last && <Icon name="next" size={22} />}
          </button>
        </div>
      </div>
    </div>
  );
}

// --- The drawings: tiny versions of real screens, no real data -------------

const TAB_ICONS = {
  Golf: 'M6.5 21V3.5l11 4.5-11 4.5M3.5 21h7',
  Clubs: 'M9 11a3.6 3.6 0 1 0 0-7.2A3.6 3.6 0 0 0 9 11zM2.5 20.5c.5-3.9 3.1-6 6.5-6s6 2.1 6.5 6M15.6 4.1a3.6 3.6 0 0 1 0 6.8M17.6 14.7c2.2.6 3.6 2.6 3.9 5.8',
  Feed: 'M4 5h16v14H4zM4 16l4.5-5 4 4.5 3-3L20 17',
  Profile: 'M12 11.5a4.2 4.2 0 1 0 0-8.4 4.2 4.2 0 0 0 0 8.4zM4 21c.6-4.2 3.6-6.4 8-6.4s7.4 2.2 8 6.4',
  bell: 'M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5h4',
  plane: 'M21 3L3 10.5l7 2.5 2.5 7zM10 13l11-10',
  heart: 'M12 20s-7.5-4.6-7.5-10A4.2 4.2 0 0 1 12 7.4 4.2 4.2 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z',
  chat: 'M4 5h16v11H9l-5 4z',
  menu: 'M4 7h16M4 12h16M4 17h16',
};
const Glyph = ({ name, size = 24 }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
    <path d={TAB_ICONS[name]} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

function Art({ kind }) {
  if (kind === 'tabs')
    return (
      <div className="ta ta-tabs">
        <Logo className="ta-logo" />
        <div className="ta-tabbar">
          {['Golf', 'Clubs', 'Feed', 'Profile'].map((t) => (
            <span key={t}>
              <Glyph name={t} size={28} />
              {t}
            </span>
          ))}
        </div>
      </div>
    );
  if (kind === 'score')
    return (
      <div className="ta ta-score">
        <div className="ta-hole">
          <strong>Hole 7</strong>
          <span>Par 4 · 388 yds</span>
        </div>
        <div className="ta-player">
          <span>
            You <YouChip />
          </span>
          <b>4</b>
        </div>
        <div className="ta-pad">
          {[2, 3, 4, 5, 6].map((n) => (
            <span key={n} className={n === 4 ? 'on' : ''}>
              {n}
            </span>
          ))}
        </div>
      </div>
    );
  if (kind === 'settle')
    return (
      <div className="ta ta-settle">
        <div className="ta-chips">
          {['Nassau', 'Skins', 'Wolf', 'Vegas'].map((g) => (
            <span key={g}>{g}</span>
          ))}
        </div>
        <ul className="ta-transfers">
          <TransferRow from="Mike" to="Dave" amount="$14" />
          <TransferRow from="Sam" to="You" amount="$6" />
        </ul>
      </div>
    );
  if (kind === 'board')
    return (
      <div className="ta ta-board">
        <div className="ta-board-head">
          <strong>Saturday League</strong>
          <LivePill />
        </div>
        {[
          ['1', 'Dave', '-3', 'Thru 14'],
          ['2', 'You', '-1', 'Thru 13'],
          ['T3', 'Mike', 'E', 'Thru 15'],
        ].map(([pos, name, score, thru]) => (
          <div key={name} className={`ta-row${name === 'You' ? ' me' : ''}`}>
            <span className="ta-pos">{pos}</span>
            <span className="ta-name">{name === 'You' ? <YouChip /> : name}</span>
            <span className="ta-thru">{thru}</span>
            <b>{score}</b>
          </div>
        ))}
      </div>
    );
  if (kind === 'chat')
    return (
      <div className="ta ta-chat">
        <div className="ta-bubble">
          <b>@Mike</b> you in Saturday?
        </div>
        <div className="ta-plan">
          <strong>Round plan</strong>
          <span>Sat · 8:10 tee time · 4 spots</span>
          <div className="ta-plan-btns">
            <span className="on">I&rsquo;m in</span>
            <span>Can&rsquo;t make it</span>
          </div>
        </div>
      </div>
    );
  if (kind === 'post')
    return (
      <div className="ta ta-post">
        <div className="ta-post-bar">
          <Logo className="ta-logo-sm" />
          <span className="ta-icons">
            <Icon name="search" size={22} />
            <Glyph name="bell" size={22} />
            <Glyph name="plane" size={22} />
          </span>
        </div>
        <div className="ta-post-head">
          <i className="ta-avatar" />
          <span>
            <b>dave.golf</b>
            <em>Steele Canyon</em>
          </span>
        </div>
        <div className="ta-photo">
          <svg viewBox="0 0 120 50" preserveAspectRatio="none">
            <path d="M0 38C22 30 40 34 62 28S100 20 120 26V50H0z" />
            <path className="flag" d="M84 28V10l10 4-10 4" />
          </svg>
        </div>
        <div className="ta-actions">
          <Glyph name="heart" size={22} />
          <Glyph name="chat" size={22} />
          <Glyph name="plane" size={22} />
        </div>
      </div>
    );
  if (kind === 'stats')
    return (
      <div className="ta ta-stats">
        <div className="ta-stats-head">
          <i className="ta-avatar big" />
          <span className="ta-menu">
            <Glyph name="menu" size={24} />
          </span>
        </div>
        <dl>
          <div>
            <dt>Average</dt>
            <dd>86</dd>
          </div>
          <div>
            <dt>Best</dt>
            <dd>
              <PenCircle>79</PenCircle>
            </dd>
          </div>
          <div>
            <dt>Birdies</dt>
            <dd>14</dd>
          </div>
        </dl>
      </div>
    );
  return null;
}
