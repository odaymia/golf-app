// The shared pieces every redesigned screen is built from (styles in
// src/scorecard.css). Presentation only: no data, scoring or navigation logic.
import { useId, useRef, useState } from 'react';
import { withStop } from '../lib/display.js';

// --- Pen marks and icons --------------------------------------------------

// A pen circle around the one number that matters.
export function PenCircle({ children, className = '' }) {
  return (
    <span className={`pen-circle ${className}`}>
      {children}
      <svg viewBox="0 0 200 120" preserveAspectRatio="none" aria-hidden="true">
        <path d="M184 72C166 96 112 110 64 107C20 104 0 78 11 51C25 20 84 4 128 7C172 11 197 34 189 61C182 84 154 98 120 116" />
      </svg>
    </span>
  );
}

export function PenLine({ className = '' }) {
  return (
    <svg className={`pen-line ${className}`} viewBox="0 0 100 8" preserveAspectRatio="none" aria-hidden="true">
      <path d="M1.5 6.4C28 2.8 62 1.2 98.5 3.6" />
    </svg>
  );
}

const ICONS = {
  back: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  arrow: 'M4 12h16M14 6l6 6-6 6',
  plus: 'M12 5v14M5 12h14',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  info: 'M12 11v6M12 7.5v.1M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  ticket: 'M3 7h18v3.2a1.8 1.8 0 0 0 0 3.6V17H3v-3.2a1.8 1.8 0 0 0 0-3.6z',
  close: 'M6 6l12 12M18 6L6 18',
  lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  pin: 'M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.400-6.5 11-6.5 11zM12 12.200a2.200 2.200 0 1 0 0-4.400 2.200 2.200 0 0 0 0 4.400z',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7.500V12l3 2',
  bookmark: 'M6.500 4h11v16L12 15.500 6.500 20z',
  video: 'M4 7h11v10H4zM15 11l5-3v8l-5-3',
  layers: 'M8 8h12v12H8zM4 16V4h12',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
};
export function Icon({ name, size = 22, className = '' }) {
  return (
    <svg className={`icon icon-${name} ${className}`} viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <path d={ICONS[name]} fill="none" stroke="currentColor" strokeWidth={name === 'more' ? 3.2 : 1.9} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export const Logo = ({ className = '' }) => (
  <img className={`logo ${className}`} src={`${import.meta.env.BASE_URL}logo.png`} alt="Scribble Golf Club" />
);

// --- Screen frame ---------------------------------------------------------

// back: { label, onClick }. layout 'split' (logo in the middle of one row) or
// 'stacked' (logo on top, then back / title / action).
export function AppHeader({ back, title, action = null, layout = 'stacked' }) {
  const backBtn = back ? (
    <button className="hd-back" onClick={back.onClick} aria-label={back.ariaLabel ?? `Back to ${back.label || 'the last screen'}`}>
      <Icon name="back" />
      {back.label && <span>{back.label}</span>}
    </button>
  ) : (
    <span />
  );
  if (layout === 'split')
    return (
      <header className="hd hd-split">
        {backBtn}
        <Logo />
        <div className="hd-action">{action}</div>
      </header>
    );
  return (
    <header className="hd">
      <Logo />
      <div className="hd-row">
        {backBtn}
        <h1 className="hd-title">{title}</h1>
        <div className="hd-action">{action}</div>
      </div>
    </header>
  );
}

// Big page title ("Settle up.") with the line under it and something beside it.
export function PageTitle({ children, sub, aside, stop = true }) {
  return (
    <div className="pt">
      <div className="pt-row">
        <h1 className="pt-title">{stop ? withStop(children) : children}</h1>
        {aside}
      </div>
      {sub && <div className="pt-sub">{sub}</div>}
    </div>
  );
}

// Sibling views. tabs: [[key, label], ...]; arrow keys move between them.
export function TextTabs({ tabs, value, onChange, label, align = 'fill' }) {
  const ref = useRef(null);
  const move = (e) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const i = (tabs.findIndex(([k]) => k === value) + step + tabs.length) % tabs.length;
    onChange(tabs[i][0]);
    ref.current?.children[i]?.focus();
  };
  return (
    <div className={`tt ${align}${tabs.length > 3 ? ' many' : ''}`} role="tablist" aria-label={label} ref={ref} onKeyDown={move}>
      {tabs.map(([k, text]) => (
        <button key={k} role="tab" aria-selected={value === k} tabIndex={value === k ? 0 : -1} className={value === k ? 'on' : ''} onClick={() => onChange(k)}>
          <span>
            {text}
            {value === k && <PenLine />}
          </span>
        </button>
      ))}
    </div>
  );
}

// "•••" menu. items: [{ label, onClick, danger? }] (falsy ones are skipped).
export function MoreMenu({ items, label = 'More options' }) {
  const [open, setOpen] = useState(false);
  const list = items.filter(Boolean);
  if (!list.length) return null;
  return (
    <>
      <button className="icon-btn" onClick={() => setOpen(true)} aria-label={label} aria-haspopup="menu" aria-expanded={open}>
        <Icon name="more" size={26} />
      </button>
      {open && (
        <div className="sheet-backdrop" onClick={() => setOpen(false)} onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}>
          <div className="sheet menu-sheet" role="menu" aria-label={label} onClick={(e) => e.stopPropagation()}>
            {list.map((it, i) => (
              <button
                key={it.label}
                role="menuitem"
                autoFocus={i === 0}
                className={it.danger ? 'danger' : ''}
                onClick={() => {
                  setOpen(false);
                  it.onClick();
                }}
              >
                {it.label}
              </button>
            ))}
            <button role="menuitem" className="menu-cancel" onClick={() => setOpen(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </>
  );
}

// --- Buttons, chips, rows -------------------------------------------------

// Full-width primary action; an arrow means it moves you forward.
export function ActionButton({ children, arrow = false, tone = 'pine', ...props }) {
  return (
    <button {...props} className={`act act-${tone} ${arrow ? 'with-arrow' : ''} ${props.className ?? ''}`}>
      <span>{children}</span>
      {arrow && <Icon name="arrow" size={26} />}
    </button>
  );
}

export const YouChip = () => <em className="you">You</em>;
export const LivePill = ({ children = 'Live' }) => <span className="live-pill">{children}</span>;
// tone: 'quiet' | 'good' | 'warn' | 'bad'
export const StatusChip = ({ tone = 'quiet', children }) => (
  <span className={`chip-status ${tone}`} role="status">
    {children}
  </span>
);

// Figures side by side. items: [{ label, value, note?, tone?, circled? }]
export function StatRow({ items, labels = 'top' }) {
  return (
    <dl className={`stats labels-${labels}`}>
      {items.filter(Boolean).map((it) => (
        <div key={it.label}>
          <dt>{it.label}</dt>
          <dd className={it.tone ?? ''}>{it.circled ? <PenCircle>{it.value}</PenCircle> : it.value}</dd>
        </div>
      ))}
    </dl>
  );
}

// One settle-up payment: who pays, who gets it, how much.
export function TransferRow({ from, to, amount }) {
  return (
    <li className="transfer" aria-label={`${from} pays ${to} ${amount}`}>
      <span className="transfer-who" aria-hidden="true">
        <b>{from}</b>
        <Icon name="arrow" size={24} />
        <b>{to}</b>
      </span>
      <strong aria-hidden="true">{amount}</strong>
    </li>
  );
}

// A row that opens what's under it. value: what it's set to now.
export function Disclosure({ title, sub, value, children, defaultOpen = false, className = '', link = false }) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  return (
    <div className={`disc ${open ? 'open' : ''} ${className}`}>
      <button className="disc-head" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls={id}>
        <span className="disc-text">
          <strong className={link ? 'as-link' : ''}>{title}</strong>
          {sub && <em>{sub}</em>}
        </span>
        {value != null && <span className="disc-value">{value}</span>}
        <Icon name="next" size={20} />
      </button>
      {open && (
        <div className="disc-body" id={id}>
          {children}
        </div>
      )}
    </div>
  );
}

export function SectionHead({ children, sub, action }) {
  return (
    <div className="sec">
      <div>
        <h2>{children}</h2>
        {sub && <p>{sub}</p>}
      </div>
      {action}
    </div>
  );
}

// Loading / empty / error, said plainly. action: { label, onClick }
export function StateNote({ kind = 'empty', title, children, action }) {
  return (
    <div className={`state-note ${kind}`} role={kind === 'error' ? 'alert' : 'status'}>
      {title && <strong>{title}</strong>}
      {children && <p>{children}</p>}
      {action && (
        <button className="btn btn-ghost outline" onClick={action.onClick}>
          {action.label}
        </button>
      )}
    </div>
  );
}
