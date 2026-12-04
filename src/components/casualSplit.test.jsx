// A casual round split into matches: one-ball holes (scramble, alternate
// shot) get one row per team on Scores, the others a row per player.
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { blankCourse, defaultSettings, newRound } from '../lib/roundSetup.js';
import { splitInto } from '../lib/league/ryder.js';
import { computeRound } from '../lib/games/round.js';
import { casualRecapFacts } from '../lib/roundRecap.js';
import Play from './Play.jsx';
import Scorecard from './Scorecard.jsx';

const players = ['Alex', 'Mike', 'Dave', 'Sam'].map((name, i) => ({ id: 'abcd'[i], name, index: i * 6 }));

function makeRound(hole) {
  const settings = defaultSettings();
  settings.match = { ...settings.match, on: true, format: 'teams', split: splitInto([], 18, 6) }; // scramble, four-ball, singles, ...
  const course = { ...blankCourse(), name: 'Home' };
  return { ...newRound({ course, tee: course.tees[0], players, settings }), currentHole: hole };
}
const rows = (round) => [...renderToStaticMarkup(<Play round={round} setRound={() => {}} meId="a" />).matchAll(/class="sl-name"><strong>(.*?)<\/strong>/g)].map((m) => m[1].replace('&amp;', '&'));

describe('casual split round', () => {
  it('a scramble hole is scored by team, the next stretch by player', () => {
    expect(rows(makeRound(1))).toEqual(['Alex & Mike', 'Dave & Sam']);
    expect(rows(makeRound(3))).toEqual(['Alex & Mike', 'Dave & Sam']);
    expect(rows(makeRound(4))).toEqual(['Alex', 'Mike', 'Dave', 'Sam']);
    expect(rows(makeRound(13))).toEqual(['Alex & Mike', 'Dave & Sam']); // alternate shot
  });

  it('the card and the recap say partners share those scores', () => {
    const round = makeRound(1);
    expect(renderToStaticMarkup(<Scorecard round={round} computed={computeRound(round)} onPickHole={() => {}} />)).toContain('partners share the team’s score');
    expect(casualRecapFacts(round, computeRound(round), (g) => g.type).note).toMatch(/^Holes 1-3, 13-15, 16-18 were one ball per team/);
  });
});
