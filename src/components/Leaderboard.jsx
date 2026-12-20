import { useEffect, useState } from 'react';
import { homeCourses } from '../lib/social.js';
import PlayerScorecard from './PlayerScorecard.jsx';
import { Icon, YouChip } from './ui.jsx';

// A leaderboard; tap a row and that player's scorecard drops down under it
// (tap again to fold it away; one open at a time).
// rows: [{ key, pos, name, ids, value, thru, detail? }] (detail: a line under
// the name, e.g. each round's score); cards: what PlayerScorecard needs.
export default function Leaderboard({ rows, valueLabel, nameLabel = 'Player', meId, members, cards }) {
  const [open, setOpen] = useState(null);
  const [clubs, setClubs] = useState(new Map());
  useEffect(() => {
    homeCourses(members.map((m) => m.userId))
      .then(setClubs)
      .catch(() => {});
  }, [members]);

  const memberOf = (id) => members.find((m) => m.id === id);
  const under = (r) =>
    [r.ids.length === 1 ? clubs.get(memberOf(r.ids[0])?.userId) : r.ids.map((id) => memberOf(id)?.name ?? '?').join(', '), r.detail].filter(Boolean).join(' · ');

  return (
    <section className="lb" aria-label="Leaderboard">
      <div className="lb-head" aria-hidden="true">
        <span>Pos</span>
        <span>{nameLabel}</span>
        <span>{valueLabel}</span>
        <span>Thru</span>
        <span />
      </div>
      <ol>
        {rows.map((r) => {
          const mine = r.ids.includes(meId);
          const line = under(r);
          const isOpen = open === r.key;
          return (
            <li key={r.key} className={isOpen ? 'lb-open' : ''}>
              <button
                className={`lb-row ${mine ? 'mine' : ''}`}
                onClick={() => setOpen(isOpen ? null : r.key)}
                aria-expanded={isOpen}
                disabled={!r.ids.length}
                aria-label={`${r.pos ? `Position ${r.pos}, ` : ''}${r.name}${mine ? ', you' : ''}, ${valueLabel} ${r.value}, thru ${r.thru === 'F' ? 'finished' : r.thru}. ${isOpen ? 'Hide' : 'Show'} scorecard`}
              >
                <span className="lb-pos">{r.pos || '–'}</span>
                <span className="lb-name">
                  <strong>
                    {r.name} {mine && <YouChip />}
                  </strong>
                  {line && <em>{line}</em>}
                </span>
                <span className="lb-val">{r.value}</span>
                <span className="lb-thru">{r.thru}</span>
                <Icon name="next" size={18} className="lb-chev" />
              </button>
              {isOpen && (
                <PlayerScorecard
                  {...cards}
                  inline
                  ids={r.ids}
                  teamName={r.ids.length > 1 ? r.name : null}
                  members={members}
                  meId={meId}
                  onClose={() => setOpen(null)}
                />
              )}
            </li>
          );
        })}
      </ol>
      <p className="hint">Tap a {nameLabel.toLowerCase()} to view {nameLabel === 'Team' ? 'its' : 'their'} scorecard</p>
    </section>
  );
}
