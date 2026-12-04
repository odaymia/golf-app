import { useEffect, useState } from 'react';
import { homeCourses } from '../lib/social.js';
import PlayerScorecard from './PlayerScorecard.jsx';
import { Icon, YouChip } from './ui.jsx';

// A leaderboard; tap a row for that player's scorecard.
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
  const opened = open && rows.find((r) => r.key === open);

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
          return (
            <li key={r.key}>
              <button
                className={`lb-row ${mine ? 'mine' : ''}`}
                onClick={() => setOpen(r.key)}
                disabled={!r.ids.length}
                aria-label={`${r.pos ? `Position ${r.pos}, ` : ''}${r.name}${mine ? ', you' : ''}, ${valueLabel} ${r.value}, thru ${r.thru === 'F' ? 'finished' : r.thru}. Open scorecard`}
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
                <Icon name="next" size={18} />
              </button>
            </li>
          );
        })}
      </ol>
      <p className="hint">Tap a {nameLabel.toLowerCase()} to view {nameLabel === 'Team' ? 'its' : 'their'} scorecard</p>
      {opened && (
        <PlayerScorecard {...cards} ids={opened.ids} teamName={opened.ids.length > 1 ? opened.name : null} members={members} meId={meId} onClose={() => setOpen(null)} />
      )}
    </section>
  );
}
