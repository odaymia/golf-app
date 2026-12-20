import { LineIcon, TabUnderline } from './golf/art.jsx';

// Bottom tab bar: Golf (rounds, leagues, tournaments), Clubs (friends'
// groups), Feed, Profile. Creating things happens where it belongs: Start a
// round on Golf, Create a club on Clubs, New post in the Feed and on your profile.
const TABS = [
  ['golf', 'Golf'],
  ['clubs', 'Clubs'],
  ['feed', 'Feed'],
  ['me', 'Profile'],
];

export default function BottomNav({ active, onTab, badges = {} }) {
  return (
    <nav className="bottom-nav" aria-label="Main">
      {TABS.map(([key, label]) => (
        <button key={key} className={`bn-tab ${active === key ? 'on' : ''}`} onClick={() => onTab(key)} aria-current={active === key ? 'page' : undefined}>
          <LineIcon name={key} size={25} className="bn-icon" active={active === key} />
          <span>
            {label}
            {active === key && <TabUnderline />}
          </span>
          {badges[key] > 0 && <i className="bn-badge" aria-label={`${badges[key]} new`}>{badges[key] > 99 ? '99+' : badges[key]}</i>}
        </button>
      ))}
    </nav>
  );
}
