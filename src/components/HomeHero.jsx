import { Icon } from './ui.jsx';

// What Home says for a round it lists under the game-day card
// (cards come from lib/homeRound.js; the big card is GameDayCard in Home.jsx).
export function cardAction(card) {
  if (card.finished) return card.roundId ? { tag: 'Every hole is in', label: 'Settle up' } : { tag: 'Your round is done', label: 'View leaderboard' };
  if (card.started) return { tag: 'Round in progress', label: 'Continue round' };
  return card.roundId ? { tag: 'Ready to tee off', label: 'Start scoring' } : { tag: 'Today', label: 'Tee off' };
}

// Other rounds you could be playing right now, one line each.
export function OtherRounds({ cards, onOpen }) {
  if (!cards.length) return null;
  return (
    <ul className="hm-others">
      {cards.map((c) => {
        const { tag } = cardAction(c);
        return (
          <li key={c.key}>
            <button className="up-row" onClick={() => onOpen(c)}>
              <span className="up-text">
                <strong>{c.title}</strong>
                <span>
                  {tag}
                  {!c.started && !c.finished && ` · ${cardAction(c).label}`}
                  {c.started && c.stats.length > 0 && ` · ${c.stats.map((s) => `${s.label} ${s.value}`).join(' · ')}`}
                </span>
              </span>
              <Icon name="next" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
