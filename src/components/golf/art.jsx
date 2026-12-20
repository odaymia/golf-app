// The Golf tab's icons: the owner's Scribble icon set (src/assets/icons,
// drawn at 3x; line icons are Lucide, ISC licence in that folder). Used by
// the Golf home, the My golf screens, the Clubs tab and the bottom menu.
const FILES = import.meta.glob('../../assets/icons/*.png', { eager: true, import: 'default' });
const src = (name) => FILES[`../../assets/icons/${name}.png`];

// One icon. name: the file name ('Chevron', 'Arrow-Lime', …). Decorative
// unless given a label.
export function Pic({ name, size = 24, className = '', label = null }) {
  return (
    <img
      className={`g-pic ${className}`}
      src={src(name)}
      width={size}
      height={size}
      alt={label ?? ''}
      aria-hidden={label ? undefined : 'true'}
      draggable="false"
    />
  );
}

// The illustrated ones (My golf rows and each screen's title).
export const TrophyArt = ({ size = 48 }) => <Pic name="Tournaments" size={size} className="g-art" />;
export const LeagueArt = ({ size = 48 }) => <Pic name="Leagues" size={size} className="g-art" />;
export const ScorecardArt = ({ size = 48 }) => <Pic name="Casual-Rounds" size={size} className="g-art" />;
export const ClubhouseArt = ({ size = 48 }) => <Pic name="Clubs" size={size} className="g-art" />;

// Line icons by role; the bottom menu's come in an on and an off color.
const LINES = {
  golf: 'Tab-Golf',
  clubs: 'Tab-Clubs',
  feed: 'Tab-Feed',
  me: 'Tab-Profile',
  ticket: 'Join-with-Code',
  standings: 'Standings',
  schedule: 'Schedule',
  people: 'Players',
  peopleMuted: 'Players-Muted',
};
export function LineIcon({ name, size = 24, className = '', active = null }) {
  const file = LINES[name];
  const full = file.startsWith('Tab-') ? `${file}-${active ? 'Active' : 'Inactive'}` : file;
  return <Pic name={full} size={size} className={`l-icon ${className}`} />;
}

// Start a round: the flag on its contour lines, at the banner's right.
export const BannerArt = () => <img className="sb-art" src={src('Start-a-Round')} alt="" aria-hidden="true" draggable="false" />;

// The blue pen line under the bottom menu's tab you're on.
export const TabUnderline = () => <img className="bn-underline" src={src('Tab-Underline')} alt="" aria-hidden="true" draggable="false" />;
