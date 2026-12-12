// Payouts page of a league: what each player won over the season. Tap a name
// for where it came from (each round, the season payouts, refunds for
// missed rounds). lib/league/seasonMoney.js does the math.
import { useState } from 'react';
import { formatMoney } from '../lib/games/money.js';
import { seasonMoney } from '../lib/league/seasonMoney.js';
import { SectionHead, StateNote, YouChip } from './ui.jsx';

export default function SeasonMoney({ settings, members, events, results, scores, official, seasonRows, meId, final, onOpenEvent }) {
  const [open, setOpen] = useState(() => new Set(meId ? [meId] : []));
  const money = seasonMoney({ settings, members, events, results, scores, official, seasonRows });
  const toggle = (id) =>
    setOpen((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const total = money.reduce((s, p) => s + p.cents, 0);
  return (
    <section className="season-money">
      <SectionHead sub={money.length ? `${formatMoney(total)} paid out · ${final ? 'final' : 'so far'}` : null}>Payouts by player</SectionHead>
      {money.length === 0 ? (
        <StateNote title="Nobody has won anything yet">Payouts show here as rounds are marked final.</StateNote>
      ) : (
        <ul className="sm-list">
          {money.map((p) => {
            const isOpen = open.has(p.memberId);
            return (
              <li key={p.memberId} className={p.memberId === meId ? 'mine' : ''}>
                <button className="sm-row" aria-expanded={isOpen} onClick={() => toggle(p.memberId)}>
                  <span className="sm-name">
                    {p.name} {p.memberId === meId && <YouChip />}
                  </span>
                  <strong>{formatMoney(p.cents)}</strong>
                  <span className={`sm-caret ${isOpen ? 'open' : ''}`} aria-hidden="true">
                    ›
                  </span>
                </button>
                {isOpen && (
                  <ul className="sm-items">
                    {p.items.map((it, i) => (
                      <li key={i}>
                        {it.eventId && onOpenEvent ? (
                          <button className="as-link sm-label" onClick={() => onOpenEvent(it.eventId)}>
                            {it.label}
                          </button>
                        ) : (
                          <span className="sm-label">{it.label}</span>
                        )}
                        <span className="muted">{it.detail}</span>
                        <span>{formatMoney(it.cents)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <p className="hint">Amounts won only. Fees are collected at the start of the season, so winnings come out of that.</p>
    </section>
  );
}
