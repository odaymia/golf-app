// Casual rounds with Stableford on: the points have to be on the Scores and
// Card screens, and they have to be the same points the money is paid on.
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { computeRound } from '../lib/games/round.js';
import { blankCourse, defaultSettings, newRound } from '../lib/roundSetup.js';
import { defaultStablefordScoring, holePoints } from '../lib/games/stableford.js';
import Play from './Play.jsx';
import Scorecard from './Scorecard.jsx';

const players = [
  { id: 'a', name: 'Alex', index: 0 },
  { id: 'b', name: 'Mike', index: 9 },
  { id: 'c', name: 'Dave', index: 18 },
  { id: 'd', name: 'Sam', index: 27 },
];

// Three holes in (pars 4, 4, 3): Alex birdie, par, bogey; Mike all pars;
// Dave par, bogey, par; Sam double, par, par.
function makeRound(stableford = {}, others = []) {
  const settings = defaultSettings();
  settings.stableford = { ...settings.stableford, on: true, net: false, ...stableford };
  for (const type of others) settings[type].on = true;
  const course = { ...blankCourse(), name: 'Home' };
  const round = newRound({ course, tee: course.tees[0], players, settings });
  const cards = { a: [3, 4, 4], b: [4, 4, 3], c: [4, 5, 3], d: [6, 4, 3] };
  for (const [id, card] of Object.entries(cards)) card.forEach((g, i) => (round.scores[id][i] = g));
  round.currentHole = 3;
  return round;
}

const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
// Scores tab: name -> what's in the last two columns.
const scoreRows = (round) => {
  const html = renderToStaticMarkup(<Play round={round} setRound={() => {}} meId="x" />);
  const rows = [...html.matchAll(/class="sl-name"><strong>(.*?)<\/strong>.*?class="sl-net">(.*?)<\/span><span class="sl-total">(.*?)<\/span>/g)];
  return { html, rows: Object.fromEntries(rows.map(([, name, hole, total]) => [name, [text(hole), text(total)]])) };
};
// Card tab: the rows' text, e.g. "Points 3 2 1 6 6".
const cardRows = (round) => {
  const html = renderToStaticMarkup(<Scorecard round={round} computed={computeRound(round)} onPickHole={() => {}} />);
  return [...html.matchAll(/<tr.*?<\/tr>/g)].map(([tr]) => text(tr));
};

describe('casual Stableford points on screen', () => {
  it('Scores: this hole’s points and the running total for every player', () => {
    const { html, rows } = scoreRows(makeRound());
    expect(rows).toEqual({ Alex: ['1', '6 pts'], Mike: ['2', '6 pts'], Dave: ['2', '5 pts'], Sam: ['2', '4 pts'] });
    expect(html).toContain('Points');
    expect(html).toContain('Round = Stableford points so far');
  });

  it('Card: a points row per player that adds up', () => {
    const rows = cardRows(makeRound());
    expect(rows).toContain('Points 3 2 1 6 6');
    expect(rows).toContain('Points 0 2 2 4 4');
  });

  it('2 vs 2: each team’s points too, best ball or both balls', () => {
    const best = makeRound({ format: 'teams' });
    expect(text(scoreRows(best).html)).toContain('Alex & Mike 7 pts · Dave & Sam 6 pts');
    expect(cardRows(best)).toContain('Alex + Mike points 3 2 2 7 7');
    const both = makeRound({ format: 'teams', teamScore: 'aggregate' });
    expect(text(scoreRows(both).html)).toContain('Alex & Mike 12 pts · Dave & Sam 9 pts');
    expect(cardRows(both)).toContain('Dave + Sam points 2 3 4 9 9');
  });

  it('other games on as well: points still show', () => {
    expect(scoreRows(makeRound({}, ['skins', 'match'])).rows.Alex).toEqual(['1', '6 pts']);
  });

  it('no Stableford: net and gross to par, no points', () => {
    const round = makeRound({ on: false });
    expect(scoreRows(round).rows.Alex).toEqual(['4', 'E']);
    expect(cardRows(round).join()).not.toContain('Points');
  });
});

describe('the points shown are the points paid on', () => {
  const bonus = { ...defaultStablefordScoring(), bonusOn: true };
  for (const net of [true, false])
    for (const format of ['each', 'teams'])
      for (const mode of ['perPoint', 'perOpponent', 'places'])
        for (const teamScore of format === 'teams' ? ['bestBall', 'aggregate'] : ['bestBall'])
          for (const scoring of [defaultStablefordScoring(), { preset: 'modified' }, bonus])
            it(`${net ? 'net' : 'gross'} ${format} ${mode} ${teamScore} ${scoring.bonusOn ? 'bonus' : scoring.preset}`, () => {
              const round = makeRound({ net, format, mode, teamScore, scoring });
              for (const [k, p] of players.entries()) round.scores[p.id] = round.course.holes.map((h, i) => h.par - 1 + ((i * (k + 2) + k) % 4));
              const computed = computeRound(round);
              const g = computed.games[0];
              const sum = (arr) => arr.reduce((x, y) => x + y, 0);
              for (const p of players) {
                // Worked out here hole by hole, apart from the game's own code.
                const own = round.course.holes.map((h, i) => {
                  const gross = round.scores[p.id][i];
                  return holePoints(g.game.scoring, gross - (net ? computed.strokes[p.id][i] : 0), gross, h.par);
                });
                expect(g.points[p.id]).toEqual(own);
                if (g.standings) expect(g.standings.find((s) => s.id === p.id).total).toBe(sum(own));
              }
              if (g.teamTotals) expect(g.teamPoints.map(sum)).toEqual(g.teamTotals);
              expect(sum(Object.values(g.balances))).toBe(0);
            });
});
