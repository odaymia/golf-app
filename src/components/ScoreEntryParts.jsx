// Score entry, shared by casual rounds and leagues/tournaments: the hole, the
// hole strip, a player's score box and the score buttons pinned at the
// bottom. Which row is active lives in useScorePad.js.
import { useEffect, useRef } from 'react';
import { ALL_SCORES, quickScores } from '../lib/scorePad.js';
import { ActionButton, Icon, PenCircle } from './ui.jsx';

export function HoleHead({ hole, count, info, tee, course, onGo }) {
  return (
    <section className="hole" aria-label={`Hole ${hole}, par ${info.par}`}>
      <button className="hole-nav" onClick={() => onGo(hole - 1)} disabled={hole === 1} aria-label={hole > 1 ? `Hole ${hole - 1}` : 'Previous hole'}>
        <Icon name="back" size={26} />
      </button>
      <div className="hole-num">
        <span>Hole</span>
        <PenCircle key={hole}>{hole}</PenCircle>
      </div>
      <div className="hole-info">
        <strong>Par {info.par}</strong>
        <span>Stroke index {info.hcp}</span>
        <em>{[tee && `${tee} tees`, course].filter(Boolean).join(' · ')}</em>
      </div>
      <button className="hole-nav" onClick={() => onGo(hole + 1)} disabled={hole === count} aria-label={hole < count ? `Hole ${hole + 1}` : 'Next hole'}>
        <Icon name="next" size={26} />
      </button>
    </section>
  );
}

// All the holes, nine at a time (swipe for the rest).
// done(i) / bad(i): hole index i is fully scored / has a problem.
export function HoleStrip({ count, hole, done, bad = () => false, onGo }) {
  const ref = useRef(null);
  const page = Math.floor((hole - 1) / 9);
  useEffect(() => {
    const el = ref.current;
    if (el) el.scrollLeft = page * el.clientWidth;
  }, [page]);
  return (
    <nav className="strip" ref={ref} aria-label="Holes">
      {Array.from({ length: count }, (_, i) => (
        <button
          key={i}
          className={`${i === hole - 1 ? 'here' : ''} ${done(i) ? 'done' : ''} ${bad(i) ? 'bad' : ''}`}
          onClick={() => onGo(i + 1)}
          aria-current={i === hole - 1 ? 'true' : undefined}
          aria-label={`Hole ${i + 1}${bad(i) ? ', scores don’t match' : done(i) ? ', scored' : ''}`}
        >
          <span>{i + 1}</span>
        </button>
      ))}
    </nav>
  );
}

// One gross score. Dots: handicap strokes on this hole.
export function ScoreBox({ value, strokes = 0, active, unconfirmed = false, label, onClick, readOnly = false }) {
  return (
    <button
      className={`sbox ${value == null ? 'empty' : ''} ${unconfirmed ? 'unconfirmed' : ''} ${active ? 'active' : ''}`}
      onClick={onClick}
      disabled={readOnly}
      aria-label={`${label}${value == null ? ', no score yet' : `, ${value}`}${strokes > 0 ? `, gets ${strokes} stroke${strokes === 1 ? '' : 's'}` : ''}`}
      aria-pressed={active}
    >
      {value ?? '–'}
      {strokes > 0 && <i aria-hidden="true">{'•'.repeat(strokes)}</i>}
    </button>
  );
}

// One row of the hole's table. meta: under the name; net / total: text.
export function ScoreLine({ name, meta, active, conflict = false, box, net, total, totalNote, children }) {
  return (
    <div className={`sl ${active ? 'active' : ''} ${conflict ? 'conflict' : ''}`}>
      <div className="sl-name">
        <strong>{name}</strong>
        {meta && <span>{meta}</span>}
      </div>
      {box}
      <span className="sl-net">{net}</span>
      <span className="sl-total">
        {total}
        {totalNote && <small>{totalNote}</small>}
      </span>
      {children}
    </div>
  );
}

export function ScoreHead({ note, name = 'Player', second = 'Net' }) {
  return (
    <>
      {note && <p className="sl-note">{note}</p>}
      <div className="sl-head" aria-hidden="true">
        <span>{name}</span>
        <span>Gross</span>
        <span>{second}</span>
        <span>Round</span>
      </div>
    </>
  );
}

// The score buttons. par: this hole's; pad: from useScorePad; value: the active row's score;
// status: a StatusChip (saved or not); idle: shown when nobody is picked.
export function ScorePad({ pad, name, hole, par, value, status, note, idle = 'Every score is in.', canUndo, onUndo, saveLabel = 'Save hole', onSave, saveDisabled = false }) {
  const on = pad.activeKey != null;
  const quick = quickScores(par);
  const big = value != null && !quick.includes(value);
  // Keep the active row in view, clear of these buttons (More is taller).
  const ref = useRef(null);
  useEffect(() => {
    const row = document.querySelector('.sl.active')?.getBoundingClientRect();
    if (!row || !ref.current) return;
    const top = ref.current.getBoundingClientRect().top;
    if (row.top < 8) window.scrollBy({ top: row.top - 140, behavior: 'smooth' });
    else if (row.bottom > top - 8) window.scrollBy({ top: row.bottom - top + 12, behavior: 'smooth' });
  }, [pad.activeKey, pad.more, hole]);
  return (
    <section className="pad" ref={ref} aria-label="Score entry">
      <div className="pad-head">
        <h2>{on ? `${name} · Hole ${hole}` : `Hole ${hole}`}</h2>
        {status}
      </div>
      {on ? (
        <div className={`pad-keys ${pad.more ? 'all' : ''}`} role="group" aria-label={`${name}, score on hole ${hole}`}>
          {(pad.more ? ALL_SCORES : quick).map((n) => (
            <button key={n} className={value === n ? 'on' : ''} aria-pressed={value === n} onClick={() => pad.press(n)}>
              {n}
            </button>
          ))}
          {pad.more && (
            <button className="word" onClick={pad.clear} disabled={value == null}>
              Clear score
            </button>
          )}
          <button
            className={`word ${!pad.more && big ? 'on' : ''}`}
            onClick={pad.toggleMore}
            aria-expanded={pad.more}
            aria-label={pad.more ? 'Fewer scores' : big ? `More scores, now ${value}` : 'More scores'}
          >
            {pad.more ? 'Less' : big ? value : 'More'}
          </button>
        </div>
      ) : (
        <p className="pad-idle">{idle} Tap a score to change it.</p>
      )}
      {note}
      <div className="pad-actions">
        <button className="text-btn undo" onClick={onUndo} disabled={!canUndo}>
          Undo
        </button>
        <ActionButton arrow onClick={onSave} disabled={saveDisabled}>
          {saveLabel}
        </ActionButton>
      </div>
    </section>
  );
}
