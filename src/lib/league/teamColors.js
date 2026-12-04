// Ryder Cup team colors: the commissioner picks one per side
// (settings.sideColors, e.g. ['green', 'purple']). Every color is dark enough
// for white text on it and for itself as text on the app's paper (tested).
export const TEAM_COLORS = {
  blue: { label: 'Blue', hex: '#2f56d6' },
  red: { label: 'Red', hex: '#b8392e' },
  green: { label: 'Green', hex: '#1f7a45' },
  orange: { label: 'Orange', hex: '#b4520a' },
  purple: { label: 'Purple', hex: '#6d3fc0' },
  teal: { label: 'Teal', hex: '#0b7080' },
  pink: { label: 'Pink', hex: '#b8296f' },
  gold: { label: 'Gold', hex: '#8a6400' },
  navy: { label: 'Navy', hex: '#1f3a6b' },
  black: { label: 'Black', hex: '#26292b' },
};

export const DEFAULT_SIDE_COLORS = ['blue', 'red'];

// Two known, different colors, whatever was saved.
export function normalizeSideColors(saved) {
  const ok = (k) => Object.keys(TEAM_COLORS).includes(k);
  const a = ok(saved?.[0]) ? saved[0] : DEFAULT_SIDE_COLORS.find((k) => k !== saved?.[1]);
  const b = ok(saved?.[1]) && saved[1] !== a ? saved[1] : [...DEFAULT_SIDE_COLORS].reverse().find((k) => k !== a);
  return [a, b];
}

// The CSS variables every board, match card and scorecard draws sides with.
// Only Ryder Cups have their own colors; others keep the app's blue and red.
export function sideColorVars(settings) {
  if (settings?.unit !== 'ryder') return {};
  const [a, b] = normalizeSideColors(settings.sideColors).map((k) => TEAM_COLORS[k].hex);
  return { '--side-a': a, '--side-b': b, '--side-a-tint': `${a}1a`, '--side-b-tint': `${b}1a` };
}
