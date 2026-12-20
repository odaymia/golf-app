// The Golf tab's drawings: small illustrated icons for My golf and each
// screen's title (pine lines, citron and cobalt fills), the bottom menu's
// line icons, and the Start a round banner's flag and contours. SVG only,
// colors from the brand tokens (src/styles.css).
const P = 'var(--pine)';
const C = 'var(--citron)';
const B = 'var(--cobalt)';
const line = { fill: 'none', stroke: P, strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' };
const filled = (fill) => ({ ...line, fill });

function Art({ size, children, label }) {
  return (
    <svg className="g-art" viewBox="0 0 48 48" width={size} height={size} aria-hidden={label ? undefined : 'true'} role={label ? 'img' : undefined} aria-label={label}>
      {children}
    </svg>
  );
}

export const TrophyArt = ({ size = 48 }) => (
  <Art size={size}>
    <path d="M14.5 13H8.5v3.5c0 4.2 3 7 6.8 7.2M33.5 13h6v3.5c0 4.2-3 7-6.8 7.2" {...line} />
    <path d="M14 8.5h20v9c0 6.3-4.5 11-10 11s-10-4.7-10-11z" {...filled(C)} />
    <path d="M24 12.6l1.6 3.2 3.5.5-2.5 2.5.6 3.5-3.2-1.7-3.2 1.7.6-3.5-2.5-2.5 3.5-.5z" {...filled('#fff')} strokeWidth="1.6" />
    <path d="M21.5 28.4h5l.8 5.6h-6.6z" {...filled(C)} />
    <rect x="16" y="34" width="16" height="4" rx="1" {...filled(C)} />
    <rect x="13.5" y="38" width="21" height="5" rx="1.4" {...filled(B)} />
  </Art>
);

export const LeagueArt = ({ size = 48 }) => (
  <Art size={size}>
    <path d="M9 9l29 31M39 9L10 40" {...line} strokeWidth="2.2" />
    <ellipse cx="8.4" cy="7.8" rx="3.4" ry="2.4" transform="rotate(45 8.4 7.8)" {...filled(C)} />
    <ellipse cx="39.6" cy="7.8" rx="3.4" ry="2.4" transform="rotate(-45 39.6 7.8)" {...filled(C)} />
    <path d="M36 37.5l4 4M12 37.5l-4 4" {...line} strokeWidth="3.6" />
    <path d="M24 11.5l10 3.8v8c0 7-4.4 11.3-10 13.9-5.6-2.6-10-6.9-10-13.9v-8z" {...filled(C)} />
    <path d="M24 11.5v25.7c-5.6-2.6-10-6.9-10-13.9v-8z" {...filled('#fff')} />
    <path d="M24 16v17.5c-2.6-1.5-4.5-4-4.5-8.2v-7.5z" fill={B} stroke="none" />
    <path d="M24 11.5l10 3.8v8c0 7-4.4 11.3-10 13.9-5.6-2.6-10-6.9-10-13.9v-8z" {...line} />
  </Art>
);

export const ScorecardArt = ({ size = 48 }) => (
  <Art size={size}>
    <path d="M8.5 11.5l22-4.2 5.6 29.6-22 4.2z" {...filled('#fff')} />
    <path d="M8.5 11.5l22-4.2 1.1 5.9-22 4.2z" {...filled(C)} />
    <path d="M12.7 21.6l1.4 1.3 2.4-3M13.9 27.8l1.4 1.3 2.4-3M15.1 34l1.4 1.3 2.4-3" {...line} stroke={B} strokeWidth="1.8" />
    <path d="M20 21.5l8-1.5M21.2 27.7l7-1.3M22.4 33.9l5-1" {...line} strokeWidth="1.7" />
    <path d="M40.5 15.3l3 2.2-11.7 16.4-3.9 2 .9-4.3z" {...filled(C)} />
    <path d="M38.6 18l3 2.2" {...line} strokeWidth="1.6" />
  </Art>
);

export const ClubhouseArt = ({ size = 48 }) => (
  <Art size={size}>
    <path d="M24 4.5v8" {...line} strokeWidth="1.6" />
    <path d="M24 4.5l6 2.2-6 2.2" {...filled(B)} strokeWidth="1.4" />
    <path d="M6 23l18-11 18 11" {...filled(C)} />
    <path d="M9.5 22v18h29V22" {...filled('#fff')} />
    <path d="M20.5 40v-9h7v9" {...filled(C)} />
    <rect x="12.5" y="25.5" width="5" height="5" rx=".6" {...filled(B)} strokeWidth="1.6" />
    <rect x="30.5" y="25.5" width="5" height="5" rx=".6" {...filled(B)} strokeWidth="1.6" />
    <path d="M38.5 40c-1.4-.4-2.4-1.7-2.2-3.3.2-1.8 1.8-3 3.6-2.8.6-1.8 2.6-2.8 4.4-2 1.9.8 2.6 3 1.8 4.7 1 .9 1.1 2.4.2 3.4z" {...filled(C)} strokeWidth="1.6" />
    <path d="M4 40.2h42" {...line} />
  </Art>
);

// Bottom menu and list icons: single 24px line drawings.
const LINES = {
  golf: 'M6.5 21V3.5l11 4.5-11 4.5M3.5 21h7',
  clubs:
    'M9 11a3.6 3.6 0 1 0 0-7.2A3.6 3.6 0 0 0 9 11zM2.5 20.5c.5-3.9 3.1-6 6.5-6s6 2.1 6.5 6M15.6 4.1a3.6 3.6 0 0 1 0 6.8M17.6 14.7c2.2.6 3.6 2.6 3.9 5.8',
  feed: 'M4 4.5h16v15H4zM4 16.5l4.5-4.8 4 4.3 3-3 4.5 4.5M15.3 9.8a1.4 1.4 0 1 0 0-2.8 1.4 1.4 0 0 0 0 2.8z',
  me: 'M12 11.5a4.2 4.2 0 1 0 0-8.4 4.2 4.2 0 0 0 0 8.4zM4 21c.6-4.2 3.6-6.4 8-6.4s7.4 2.2 8 6.4',
  ticket: 'M3 6.5h18v3.6a1.9 1.9 0 0 0 0 3.8v3.6H3v-3.6a1.9 1.9 0 0 0 0-3.8zM9 6.5v2M9 11v2M9 15.5v2',
  standings: 'M10 6h10M10 12h10M10 18h10M4 4.5l1.5-1v5M3.8 10.5c.3-.8 1-1.1 1.7-1 .9.1 1.3 1 .8 1.8L4 14h2.8M4 16.2c.5-.5 1.3-.6 1.9-.2.8.5.7 1.6-.2 1.9.9.3 1 1.5.2 2-.6.4-1.5.3-2-.2',
  schedule: 'M4 6h16v14H4zM4 10.5h16M8.5 3.5V8M15.5 3.5V8M8 14h.01M12 14h.01M16 14h.01M8 17h.01M12 17h.01',
  people:
    'M9 11a3.6 3.6 0 1 0 0-7.2A3.6 3.6 0 0 0 9 11zM2.5 20.5c.5-3.9 3.1-6 6.5-6s6 2.1 6.5 6M15.6 4.1a3.6 3.6 0 0 1 0 6.8M17.6 14.7c2.2.6 3.6 2.6 3.9 5.8',
};
export function LineIcon({ name, size = 24, className = '' }) {
  return (
    <svg className={`l-icon ${className}`} viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <path d={LINES[name]} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// Start a round: a flag on a green, with contour lines running off the edge.
export function BannerArt() {
  const lines = Array.from({ length: 16 }, (_, i) => `M${44 + i * 7} 134 C ${112 + i * 3} ${126 - i}, ${150 + i * 2} ${84 + i * 2}, ${230} ${46 + i * 5.2}`);
  return (
    <svg className="sb-art" viewBox="0 0 220 130" preserveAspectRatio="xMaxYMax slice" aria-hidden="true">
      {lines.map((d, i) => (
        <path key={i} d={d} fill="none" stroke="#7fa98a" strokeOpacity={0.55} strokeWidth="0.9" />
      ))}
      <path d="M118 112V22" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M119 22c12-3 22 4 36 2-6 7-16 14-36 13z" fill={C} />
      <ellipse cx="118" cy="112.5" rx="9" ry="2.6" fill="none" stroke="#fff" strokeWidth="2" />
      <circle cx="86" cy="118" r="4.2" fill="#fff" />
    </svg>
  );
}
