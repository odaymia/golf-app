import { myTeeTime } from '../lib/league/pairings.js';
import { ActionButton, Icon, StatRow } from './ui.jsx';

// What the home screen's main card says and does for a round
// (cards come from lib/homeRound.js).
export function cardAction(card) {
  if (card.finished) return card.roundId ? { tag: 'Every hole is in', label: 'Settle up' } : { tag: 'Your round is done', label: 'View leaderboard' };
  if (card.started) return { tag: 'Round in progress', label: 'Continue round' };
  return card.roundId ? { tag: 'Ready to tee off', label: 'Start scoring' } : { tag: 'Today', label: 'Tee off' };
}

export default function HomeHero({ card, item, onOpen, onNew }) {
  if (!card)
    return (
      <section className="panel on-pine hm-hero" aria-label="Start a round">
        <h2>Ready to play?</h2>
        <p className="hm-sub">Pick a course, add your group, choose your games.</p>
        <ActionButton tone="citron" arrow onClick={onNew}>
          Start a new round
        </ActionButton>
      </section>
    );
  const { tag, label } = cardAction(card);
  const tee = item && !card.started ? myTeeTime(item.event, item.memberId)?.label : null;
  return (
    <section className="panel on-pine hm-hero" aria-label={tag}>
      <p className="eyebrow with-dot">{tag}</p>
      <h2>{card.title}</h2>
      <p className="hm-sub">{[card.sub, tee].filter(Boolean).join(' · ')}</p>
      {card.started && card.stats.length > 0 && (
        <div className="hm-stats">
          <StatRow items={card.stats} />
        </div>
      )}
      <ActionButton tone="citron" arrow onClick={() => onOpen(card)}>
        {label}
      </ActionButton>
    </section>
  );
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
