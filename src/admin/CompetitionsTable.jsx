import { useEffect, useState } from 'react';
import { loadCompetitionDetail, loadCompetitions } from '../lib/adminStats.js';
import { todayString } from '../lib/competitions.js';
import { competitionRow, competitionsCsv, filterCompetitions } from './competitions.js';
import { agoText, shortDate, sortUsers } from './metrics.js';
import { saveCsv } from './saveCsv.js';

const COLS = [
  ['name', 'Name', 'asc'],
  ['type', 'Type', 'asc'],
  ['organizer', 'Organizer', 'asc'],
  ['players', 'Players', 'desc'],
  ['rounds', 'Rounds', 'desc'],
  ['last', 'Dates', 'desc'],
  ['status', 'Status', 'asc'],
  ['last_score', 'Last score', 'desc'],
  ['created', 'Created', 'desc'],
];
const NUM = new Set(['players', 'rounds', 'last', 'last_score', 'created']);
const TYPES = [
  ['all', 'All'],
  ['Tournament', 'Tournaments'],
  ['League', 'Leagues'],
];

// "Jan 1", or "Dec 19, 2025" for another year.
const day = (iso) => {
  if (!iso) return '–';
  const d = iso.slice(0, 10);
  return d.slice(0, 4) === todayString().slice(0, 4) ? shortDate(d) : `${shortDate(d)}, ${d.slice(0, 4)}`;
};
const dates = (r) => (r.first === r.last ? day(r.first) : `${day(r.first)} – ${day(r.last)}`);

// Every league and tournament: search, sort, CSV; click one for its players
// and rounds. Owners only.
export function CompetitionsTable({ load = loadCompetitions, loadDetail = loadCompetitionDetail }) {
  const [list, setList] = useState(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [type, setType] = useState('all');
  const [sort, setSort] = useState({ key: 'created', dir: 'desc' });
  const [open, setOpen] = useState(null);
  useEffect(() => {
    load()
      .then(setList)
      .catch((e) => setError(e.message));
  }, [load]);

  const rows = (list ?? []).map((c) => competitionRow(c, todayString()));
  const shown = sortUsers(filterCompetitions(rows, q, type), sort.key, sort.dir);
  const count = (t) => (t === 'all' ? rows.length : rows.filter((r) => r.type === t).length);
  const sortBy = (key, firstDir) => setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: firstDir }));
  return (
    <section className="ad-card">
      <div className="ad-users-head">
        <div>
          <h2>Leagues & tournaments{list ? ` · ${rows.length.toLocaleString()}` : ''}</h2>
          <p className="ad-muted">Everyone’s, finished ones too. Click one for its players and rounds. Private: only owners can see this.</p>
        </div>
        {list && (
          <div className="ad-users-tools">
            <div className="ad-types" role="group" aria-label="Show">
              {TYPES.map(([key, label]) => (
                <button key={key} className={`ad-btn ad-mini${type === key ? '' : ' ghost'}`} aria-pressed={type === key} onClick={() => setType(key)}>
                  {label} {count(key)}
                </button>
              ))}
            </div>
            <input className="ad-search" placeholder="Search name or organizer" aria-label="Search leagues and tournaments" value={q} onChange={(e) => setQ(e.target.value)} />
            <button className="ad-btn" onClick={() => saveCsv(competitionsCsv(shown), `scribble-leagues-tournaments-${todayString()}.csv`)}>
              Download CSV
            </button>
          </div>
        )}
      </div>
      {error && <p className="ad-muted" role="alert">{error}</p>}
      {!list && !error && <p className="ad-muted">Loading…</p>}
      {list && (
        <div className="ad-scroll ad-users ad-comps">
          <table className="ad-table">
            <thead>
              <tr>
                {COLS.map(([key, label, firstDir]) => (
                  <th key={key} className={NUM.has(key) ? 'num' : ''}>
                    <button className="ad-sort" onClick={() => sortBy(key, firstDir)}>
                      {label}
                      {sort.key === key ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : ''}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id} className="ad-row" onClick={() => setOpen(r)}>
                  <td>
                    <button className="ad-link" onClick={(e) => (e.stopPropagation(), setOpen(r))}>
                      {r.name}
                    </button>
                    <div className="ad-muted ad-format">{r.format}</div>
                  </td>
                  <td>{r.type}</td>
                  <td>{r.organizer || <span className="ad-muted">Deleted account</span>}</td>
                  <td className="num">{r.players}</td>
                  <td className="num">{r.rounds ? `${r.final} of ${r.rounds} final` : '0'}</td>
                  <td className="num">{dates(r)}</td>
                  <td className="ad-app">{r.status}</td>
                  <td className="num">{agoText(r.last_score) || '–'}</td>
                  <td className="num">{day(r.created)}</td>
                </tr>
              ))}
              {!shown.length && (
                <tr>
                  <td colSpan={COLS.length} className="ad-muted">
                    {q ? `Nothing matches “${q}”.` : 'None yet.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      {open && <CompetitionDetail row={open} load={loadDetail} onClose={() => setOpen(null)} />}
    </section>
  );
}

const ROLE = { organizer: 'Organizer', player: 'Player', watching: 'Not playing' };

export function CompetitionDetail({ row, load = loadCompetitionDetail, onClose }) {
  const [detail, setDetail] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let gone = false;
    load(row.id)
      .then((d) => !gone && setDetail(d))
      .catch((e) => !gone && setError(e.message));
    return () => {
      gone = true;
    };
  }, [row.id, load]);
  useEffect(() => {
    const esc = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  const people = detail?.people ?? [];
  const rounds = detail?.rounds ?? [];
  const teams = people.some((p) => p.team);
  return (
    <div className="ad-overlay" onClick={onClose}>
      <aside className="ad-drawer" role="dialog" aria-label={`${row.name} details`} onClick={(e) => e.stopPropagation()}>
        <div className="ad-drawer-head">
          <div>
            <h2>{row.name}</h2>
            <p className="ad-muted">
              {row.type} · {row.format} · {row.status}
              <br />
              Created {day(row.created)} by {row.organizer || 'a deleted account'}
            </p>
          </div>
          <button className="ad-btn ghost" onClick={onClose}>
            Close
          </button>
        </div>
        {error && <p className="ad-muted" role="alert">{error}</p>}
        {!detail && !error && <p className="ad-muted">Loading…</p>}
        {detail && (
          <>
            <h3>Rounds · {rounds.length}</h3>
            {rounds.length > 0 ? (
              <div className="ad-scroll">
                <table className="ad-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Round</th>
                      <th>Course</th>
                      <th className="num">Players with scores</th>
                      <th className="num">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rounds.map((r) => (
                      <tr key={r.id}>
                        <td>{day(r.date)}</td>
                        <td>{r.name}{r.past ? <span className="ad-muted"> · earlier season</span> : null}</td>
                        <td>{r.course || '–'}</td>
                        <td className="num">{r.cards}</td>
                        <td className="num">{r.status === 'final' ? 'Final' : r.cards ? 'In progress' : 'Not started'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="ad-muted">No rounds yet.</p>
            )}
            <h3>People · {people.length}</h3>
            <div className="ad-scroll">
              <table className="ad-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Email</th>
                    {teams && <th>Team</th>}
                    <th>Role</th>
                  </tr>
                </thead>
                <tbody>
                  {people.map((p) => (
                    <tr key={p.id}>
                      <td>{p.name}</td>
                      <td>{p.email || <span className="ad-muted">{p.account ? '–' : 'No account yet'}</span>}</td>
                      {teams && <td>{p.team || '–'}</td>}
                      <td>{ROLE[p.role] ?? p.role}{p.role === 'organizer' && !p.plays ? ', not playing' : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </aside>
    </div>
  );
}
