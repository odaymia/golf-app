// The first-time tour (lib/tour.js has the cards and when it opens): a deck
// of cards over the app, each with a small drawing of the screen it's about.
// A deck rather than callouts on the real screens because a new member's
// screens are still empty (no rounds, clubs or posts to point at), and a
// deck reads the same offline, on a phone and on a computer.
// Next / Back / Skip, swipe, arrow keys and Escape; Android's Back button
// steps back (the `.tour-back` button) and closes it from the first card.
import { useEffect, useRef, useState } from 'react';
import { TOUR_EVENT, TOUR_STEPS, setTourSeen, swipeDirection, tourDone, tourStep } from '../lib/tour.js';
import { openGuide } from '../lib/guides.js';
import golfers from '../assets/art/golfers.webp';
import { Icon, TransferRow, YouChip, LivePill } from './ui.jsx';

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
      onClose={(go = null) => {
        setTourSeen();
        setOpen(false);
        tourDone(go);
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
            <button className={`tour-skip${i === 0 ? ' tour-back' : ''}`} onClick={() => onClose()}>
              Skip
            </button>
          )}
        </div>

        {step.art && (
          <div className="tour-art" aria-hidden="true">
            <Art kind={step.art} />
          </div>
        )}

        {step.choices && <img className="tour-golfers" src={golfers} alt="" />}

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
              {step.choices.map(([go, words]) => (
                <li key={go}>
                  <button onClick={() => onClose(go)}>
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
            <span>{last ? 'Look around' : 'Next'}</span>
            {!last && <Icon name="next" size={22} />}
          </button>
        </div>
      </div>
    </div>
  );
}

// --- The drawings: tiny versions of real screens, no real data -------------

function Art({ kind }) {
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
  return null;
}
