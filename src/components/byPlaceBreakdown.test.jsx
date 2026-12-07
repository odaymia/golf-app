// Money breakdown for a game paid by place: the pot lines say who wins what,
// so the list of totals under them (winnings minus the entry) isn't shown;
// games paid another way keep it.
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { computeRound } from '../lib/games/round.js';
import { blankCourse, defaultSettings, newRound } from '../lib/roundSetup.js';
import { GameDetail } from './MoneyView.jsx';

const players = [
  { id: 'a', name: 'Alex', index: 0 },
  { id: 'b', name: 'Mike', index: 0 },
  { id: 'c', name: 'Dave', index: 0 },
  { id: 'd', name: 'Sam', index: 0 },
];

function detail(type, extra) {
  const settings = defaultSettings();
  settings[type] = { ...settings[type], on: true, net: false, ...extra };
  const course = { ...blankCourse(), name: 'Home' };
  const round = newRound({ course, tee: course.tees[0], players, settings });
  const cards = { a: [3, 4, 4], b: [4, 4, 3], c: [4, 5, 3], d: [6, 4, 3] };
  for (const [id, card] of Object.entries(cards)) card.forEach((g, i) => (round.scores[id][i] = g));
  const computed = computeRound(round);
  return renderToStaticMarkup(<GameDetail g={computed.games[0]} round={round} computed={computed} />);
}

describe('game breakdown totals', () => {
  it('by place: only the pot and places, no second list of totals', () => {
    const html = detail('stableford', { mode: 'places', stake: 2000 });
    expect(html).toContain('Pot $80');
    expect(html).toMatch(/wins \$/);
    expect(html).not.toContain('bd-nets');
  });
  it('other games still show each player’s total', () => {
    expect(detail('stableford', { mode: 'perPoint', stake: 100 })).toContain('bd-nets');
  });
});
