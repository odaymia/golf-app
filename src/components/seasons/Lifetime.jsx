import { formatRows, pointsText, recordText, versusRows } from '../../lib/league/annual.js';
import { ordinal as place } from '../../lib/display.js';
import { toParText } from '../../lib/league/seasons.js';
import { AppHeader, Icon, PageTitle, SectionHead, StatRow } from '../ui.jsx';
import { Trophy } from './Seasons.jsx';

// An annual tournament's lifetime records (lib/league/annual.js lifetimeStats):
// one row per player, tap for their record. match: a match play / Ryder Cup
// tournament (W-L-H and points), else stroke / Stableford (finishes, average).
export function LifetimeTable({ rows, match, meId, onOpen }) {
  return (
    <div className="ssn-table-wrap">
      <table className="season-table ssn-records life-table">
        <thead>
          <tr>
            <th scope="col">Player</th>
            <th scope="col" title="Years played">Yrs</th>
            <th scope="col" title="Championships">Titles</th>
            {match ? (
              <>
                <th scope="col" title="Matches won, lost, halved">W-L-H</th>
                <th scope="col" title="Points won for their team">Pts</th>
              </>
            ) : (
              <>
                <th scope="col" title="Best finish">Best fin.</th>
                <th scope="col" title="Average gross, full 18s">Avg</th>
              </>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className={r.id === meId ? 'mine' : ''}>
              <th scope="row">
                <button className="life-name" onClick={() => onOpen(r.id)}>
                  {r.name}
                  <Icon name="next" size={16} />
                </button>
              </th>
              <td>{r.years}</td>
              <td>{r.titles || '–'}</td>
              {match ? (
                <>
                  <td>{r.match ? recordText(r.match) : '–'}</td>
                  <td>{r.match ? pointsText(r.match.points) : '–'}</td>
                </>
              ) : (
                <>
                  <td>{r.bestFinish ? place(r.bestFinish) : '–'}</td>
                  <td>{r.average ?? '–'}</td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const pts = (n) => `${pointsText(n)} pt${n === 1 ? '' : 's'}`;
const pct = (r) => (r.matches ? `${Math.round(((r.w + r.h / 2) / r.matches) * 100)}%` : '–');

// One player's record across every year of the tournament.
export function PlayerRecord({ row, rows, tournamentName, match, onBack }) {
  const names = Object.fromEntries(rows.map((r) => [r.id, r.name]));
  const m = row.match;
  return (
    <div className="screen ssn life">
      <AppHeader back={{ label: 'Records', onClick: onBack }} />
      <PageTitle sub={`${tournamentName} · ${row.years} year${row.years === 1 ? '' : 's'}`}>{row.name}</PageTitle>

      {row.titles > 0 && (
        <p className="ssn-champ life-titles">
          <Trophy />
          <span>
            <strong>
              {row.titles} championship{row.titles === 1 ? '' : 's'}
            </strong>
            <em> · {row.titleYears.join(', ')}</em>
          </span>
        </p>
      )}

      <StatRow
        items={
          match
            ? [
                { label: 'Titles', value: row.titles },
                { label: 'Record', value: m ? recordText(m) : '–' },
                { label: 'Points', value: m ? pointsText(m.points) : '–' },
                { label: 'Won', value: m ? pct(m) : '–' },
              ]
            : [
                { label: 'Titles', value: row.titles },
                { label: 'Best finish', value: row.bestFinish ? place(row.bestFinish) : '–' },
                { label: 'Top 3', value: row.top3 },
                { label: 'Average', value: row.average ?? '–' },
              ]
        }
      />
      {!match && row.best && (
        <p className="hint">
          Best round: {row.best.gross} ({toParText(row.best.toPar)}) · {row.best.course}
          {row.bestYear ? ` · ${row.bestYear}` : ''}
        </p>
      )}

      {m && (
        <section>
          <SectionHead sub="Won-lost-halved and points, every year">By format</SectionHead>
          <RecordList rows={formatRows(m).map((r) => ({ key: r.format, name: r.label, ...r }))} />
        </section>
      )}
      {m && (
        <section>
          <SectionHead sub="Against each player they’ve faced">Head to head</SectionHead>
          <RecordList rows={versusRows(m, names).map((r) => ({ key: r.id, ...r }))} />
        </section>
      )}
      {m && Object.keys(m.with).length > 0 && (
        <section>
          <SectionHead sub="Playing together in 2 vs 2 matches">Partners</SectionHead>
          <RecordList rows={versusRows(m, names, 'with').map((r) => ({ key: r.id, ...r }))} />
        </section>
      )}

      <section>
        <SectionHead>Year by year</SectionHead>
        <ul className="life-years">
          {row.history.map((h) => (
            <li key={h.seasonId}>
              <strong>{h.year}</strong>
              <span>
                {[
                  h.team,
                  h.current ? 'This year so far' : h.champion ? 'Champion' : h.position && !match ? place(h.position) : null,
                  h.match ? `${recordText(h.match)} · ${pts(h.match.points)}` : !match ? `${h.rounds} round${h.rounds === 1 ? '' : 's'}` : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
              {h.champion && <Trophy />}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function RecordList({ rows }) {
  return (
    <ul className="life-list">
      {rows.map((r) => (
        <li key={r.key}>
          <span>{r.name}</span>
          <strong>{recordText(r)}</strong>
          <em>{pts(r.points)}</em>
        </li>
      ))}
    </ul>
  );
}
