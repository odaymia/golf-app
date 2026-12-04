import { PenLine } from './ui.jsx';

// Bottom tab bar: Golf (rounds, leagues), Feed, Profile. Creating things
// happens where it belongs: New round on Golf, New post in the Feed and on
// your profile.
const TABS = [
  ['golf', 'Golf', 'M9 21V3l8 4-8 4M5.5 21h9'],
  ['feed', 'Feed', 'M4 5h16v14H4zM4 16l4.5-5 4 4.5 3-3L20 17'],
  ['me', 'Profile', 'M12 11.5a4.2 4.2 0 1 0 0-8.4 4.2 4.2 0 0 0 0 8.4zM4 21c.6-4.2 3.6-6.4 8-6.4s7.4 2.2 8 6.4'],
];

export default function BottomNav({ active, onTab, badges = {} }) {
  return (
    <nav className="bottom-nav" aria-label="Main">
      {TABS.map(([key, label, d]) => (
        <button key={key} className={`bn-tab ${active === key ? 'on' : ''}`} onClick={() => onTab(key)} aria-current={active === key ? 'page' : undefined}>
          <svg className="bn-icon" viewBox="0 0 24 24" width="25" height="25" aria-hidden="true">
            <path d={d} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>
            {label}
            {active === key && <PenLine />}
          </span>
          {badges[key] > 0 && <i className="bn-badge" aria-label={`${badges[key]} new`}>{badges[key] > 99 ? '99+' : badges[key]}</i>}
        </button>
      ))}
    </nav>
  );
}
