// Line icons for the club chat (Lucide-style strokes, ISC licence in
// src/assets/icons/Lucide-LICENSE.txt), plus the course drawing on golf
// invitation cards.

const PATHS = {
  back: 'M15 5l-7 7 7 7',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  userPlus: 'M15 20v-1.5a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4V20M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM19 8v6M22 11h-6',
  gallery: 'M4 4h16v16H4zM8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM20 15.5l-4.5-4.5L5 20',
  camera: 'M4 8h3.2L9 5.5h6L16.8 8H20v11H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
  up: 'M12 19V5M6 11l6-6 6 6',
  diag: 'M7 17L17 7M8.5 7H17v8.5',
  reply: 'M10 8L5 13l5 5M5 13h9a5 5 0 0 0 5-5V6',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  edit: 'M4 20h4L19 9a2.1 2.1 0 0 0-4-4L4 16zM13.5 6.5l4 4',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  pin: 'M9 3h6l-1 6 3 3v2H7v-2l3-3zM12 14v7',
  flag: 'M6 21V4M6 4h11l-2.5 4L17 12H6',
  trophy: 'M8 4h8v5a4 4 0 0 1-8 0zM8 6H5v1.5A3 3 0 0 0 8 10.5M16 6h3v1.5a3 3 0 0 1-3 3M12 13v4M8.5 20h7M10 17h4v3h-4z',
  calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M8 14h2M14 14h2M8 17h2',
  poll: 'M5 20V12M12 20V5M19 20v-5',
  report: 'M12 9v4M12 16.5v.1M10.3 4.2L2.8 17.5A2 2 0 0 0 4.5 20.5h15a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0z',
  block: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM5.6 5.6l12.8 12.8',
  download: 'M12 4v11M7 10.5l5 5 5-5M5 20h14',
  close: 'M6 6l12 12M18 6L6 18',
  smile: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8.5 14.5a4.5 4.5 0 0 0 7 0M9 9.5v.1M15 9.5v.1',
  plus: 'M12 5v14M5 12h14',
  down: 'M12 5v14M6 13l6 6 6-6',
  share: 'M12 15V3M8 7l4-4 4 4M5 12v8h14v-8',
};

export function ChatIcon({ name, size = 22, className = '', strokeWidth = 1.9 }) {
  return (
    <svg className={`cc-icon ${className}`} viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <path d={PATHS[name]} fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// The play button over a video's cover: a see-through circle with a triangle.
export function PlayIcon({ size = 54 }) {
  return (
    <svg className="cc-play-icon" viewBox="0 0 54 54" width={size} height={size} aria-hidden="true">
      <circle cx="27" cy="27" r="27" fill="rgb(16 44 36 / 55%)" />
      <path d="M22 17.5v19l15-9.5z" fill="#fff" />
    </svg>
  );
}

function hash(text) {
  let h = 0;
  for (const ch of String(text ?? '')) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return h;
}

// A flat drawing of a golf hole (hills, fairway, bunkers, trees, a flag) for
// invitation cards. Flat colors only; `seed` (the course name) mirrors it and
// moves the flag, so different courses don't all look the same.
export function CourseArt({ seed = '' }) {
  const h = hash(seed);
  const flip = h % 2 === 1;
  const flagX = 200 + (h % 5) * 12;
  return (
    <svg className="cc-course-art" viewBox="0 0 320 120" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <g transform={flip ? 'translate(320 0) scale(-1 1)' : undefined}>
        <rect width="320" height="120" fill="#EEF1E2" />
        <path d="M0 58 C40 40 70 46 110 38 C150 30 190 44 230 36 C270 28 300 38 320 34 V120 H0Z" fill="#B7C9AE" />
        <path d="M0 70 C50 56 90 64 140 56 C190 48 240 60 320 50 V120 H0Z" fill="#8FB07F" />
        <path d="M0 120 C30 96 80 84 140 82 C200 80 250 70 320 74 V120Z" fill="#76A35A" />
        <path d="M40 120 C80 100 130 94 190 92 C230 91 270 86 320 88 V120Z" fill="#8DBA62" />
        <ellipse cx={flagX} cy="86" rx="52" ry="11" fill="#A9CC6C" />
        <ellipse cx={flagX - 70} cy="100" rx="30" ry="6" fill="#EBDFBD" />
        <ellipse cx={flagX + 62} cy="94" rx="20" ry="4.5" fill="#EBDFBD" />
        <g fill="#2F5B3B">
          <circle cx="22" cy="52" r="13" />
          <circle cx="38" cy="47" r="11" />
          <circle cx="292" cy="44" r="12" />
          <circle cx="306" cy="50" r="10" />
          <circle cx="120" cy="50" r="6" />
          <circle cx="130" cy="48" r="5" />
        </g>
        <path d="M28 60v12M300 54v10" stroke="#3E3422" strokeWidth="2.5" />
        <path d={`M${flagX} 86V58`} stroke="#182E29" strokeWidth="1.6" />
        <path d={`M${flagX} 58l11 4-11 4z`} fill="#D9573B" />
      </g>
    </svg>
  );
}
