import { useMemo, useState } from 'react';
import { renameSeason } from '../../lib/leagueApi.js';
import { allTimeRecords, championsList, leagueBestRound, seasonSummary, toParText } from '../../lib/league/seasons.js';
import { shortDate } from '../../lib/display.js';
import { useLeagueComputed } from '../useLeagueComputed.js';
import { ActionButton, AppHeader, Icon, PageTitle, SectionHead, StateNote, TextTabs } from '../ui.jsx';


const span = (s) => {
  const from = s.startedAt ? shortDate(s.startedAt.slice(0, 10)) : '';
  const to = s.endedAt ? shortDate(s.endedAt.slice(0, 10)) : 'now';
  return [from, to].filter(Boolean).join(' – ');
};

// A league's seasons: every season with its champion (tap a past one to see
// it), and all-time records across them. Commissioners start the next season
// here. data.seasons from loadLeague (league_seasons.sql).
export default function Seasons({ data, me, reload, onBack, onOpenSeason, onNewSeason }) {
  const computed = useLeagueComputed(data);
  const isAdmin = me?.role === 'commissioner';
  const [tab, setTab] = useState('seasons');
  const seasons = data.seasons ?? [];
  const current = data.season;
  // The current season so far counts toward records (rounds, wins, best).
  const withCurrent = useMemo(
    () => (data.seasons ?? []).map((s) => (s.endedAt ? s : { ...s, summary: seasonSummary(data, computed) })),
    [data, computed],
  );
  const champions = championsList(withCurrent);
  const records = allTimeRecords(withCurrent);
  const bestEver = leagueBestRound(records);
  const titles = records.filter((r) => r.titles > 0);
  const hasPoints = records.some((r) => r.points != null);
  const finished = seasons.filter((s) => s.endedAt).length;

  return (
    <div className="screen ssn">
      <AppHeader back={{ label: data.league.name, onClick: onBack }} />
      <PageTitle sub={`${seasons.length} season${seasons.length === 1 ? '' : 's'}${current ? ` · now playing ${current.name}` : ''}`}>Seasons</PageTitle>

      {isAdmin && current && (
        <div className="ssn-start">
          <ActionButton arrow onClick={onNewSeason}>
            Start a new season
          </ActionButton>
          <p className="hint">Ends {current.name} and starts the next one with the same league, members and invite code.</p>
        </div>
      )}

      <TextTabs
        label="Seasons"
        tabs={[
          ['seasons', 'Champions'],
          ['records', 'All-time records'],
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === 'seasons' && (
        <section className="ssn-list">
          {champions.map((c) => {
            const s = seasons.find((x) => x.id === c.seasonId);
            return (
              <SeasonRow key={c.seasonId} c={c} season={s} isAdmin={isAdmin} reload={reload} onOpen={c.current ? onBack : () => onOpenSeason(c.seasonId)} />
            );
          })}
          {finished === 0 && (
            <p className="hint">
              {isAdmin
                ? 'When this season is done, start a new one here. This season’s champion, standings and rounds stay in the league’s history.'
                : 'When the commissioner starts the next season, this one’s champion, standings and rounds stay here.'}
            </p>
          )}
        </section>
      )}

      {tab === 'records' && (
        <>
          {records.length === 0 ? (
            <StateNote title="No rounds yet">Records fill in as rounds are marked final.</StateNote>
          ) : (
            <>
              {(titles.length > 0 || bestEver) && (
                <section className="ssn-highlights">
                  {titles.length > 0 && (
                    <div>
                      <span>Most titles</span>
                      <strong>{titles[0].name}</strong>
                      <em>
                        {titles[0].titles} title{titles[0].titles === 1 ? '' : 's'}
                      </em>
                    </div>
                  )}
                  {bestEver && (
                    <div>
                      <span>Best round</span>
                      <strong>{bestEver.name}</strong>
                      <em>
                        {bestEver.gross} ({toParText(bestEver.toPar)}) · {bestEver.course}
                        {bestEver.season ? ` · ${bestEver.season}` : ''}
                      </em>
                    </div>
                  )}
                </section>
              )}
              <section className="season">
                <SectionHead sub={`Every season${current ? `, ${current.name} so far` : ''}. Titles count once a season ends.`}>All-time</SectionHead>
                <div className="ssn-table-wrap">
                  <table className="season-table ssn-records">
                    <thead>
                      <tr>
                        <th scope="col">Player</th>
                        <th scope="col" title="Seasons played">Szn</th>
                        <th scope="col" title="Season titles">Titles</th>
                        <th scope="col" title="Round wins (match play: matches won)">Wins</th>
                        <th scope="col" title="Rounds played">Rds</th>
                        {hasPoints && <th scope="col">Pts</th>}
                        <th scope="col" title="Best round, gross">Best</th>
                      </tr>
                    </thead>
                    <tbody>
                      {records.map((r) => (
                        <tr key={r.id} className={r.id === me?.id ? 'mine' : ''}>
                          <th scope="row">{r.name}</th>
                          <td>{r.seasons}</td>
                          <td>{r.titles || '–'}</td>
                          <td>{r.wins}</td>
                          <td>{r.rounds}</td>
                          {hasPoints && <td>{r.points ?? '–'}</td>}
                          <td>{r.best ? r.best.gross : '–'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="hint">Wins: rounds won (in match play, matches won). Best: lowest gross on a full 18. Playoff rounds count toward rounds and best rounds.</p>
              </section>
            </>
          )}
        </>
      )}
    </div>
  );
}

function SeasonRow({ c, season, isAdmin, reload, onOpen }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(c.name);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    setError('');
    try {
      await renameSeason(c.seasonId, name.trim());
      await reload();
      setEditing(false);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  if (editing)
    return (
      <div className="ssn-row ssn-edit">
        <label>
          Season name
          <input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} autoFocus />
        </label>
        {error && <p className="error">{error}</p>}
        <div className="ssn-edit-btns">
          <button className="btn btn-ghost" onClick={() => setEditing(false)} disabled={busy}>
            Cancel
          </button>
          <button className="btn btn-primary" onClick={save} disabled={busy || !name.trim()}>
            Save
          </button>
        </div>
      </div>
    );
  const champ = c.champion;
  return (
    <div className="ssn-row">
      <button className="ssn-open" onClick={onOpen}>
        <span className="ssn-name">
          <strong>{c.name}</strong>
          {c.current && <em className="ssn-now">Now</em>}
        </span>
        <span className="ssn-sub">
          {c.current
            ? `Started ${season?.startedAt ? shortDate(season.startedAt.slice(0, 10)) : ''}`
            : [span(c), c.rounds != null && `${c.rounds} round${c.rounds === 1 ? '' : 's'}`].filter(Boolean).join(' · ')}
        </span>
        {champ && (
          <span className="ssn-champ">
            <Trophy />
            <span>
              <strong>{champ.names.join(' & ')}</strong>
              {champ.names.length > 1 ? ' (tied)' : ''}
              {champ.players?.length ? <em> · {champ.players.join(', ')}</em> : null}
              <em>{champ.by === 'playoffs' ? ' · Playoff champion' : ' · Season champion'}</em>
            </span>
          </span>
        )}
        {!c.current && !champ && <span className="ssn-sub">No champion: no final rounds</span>}
        {c.runnerUp && <span className="ssn-sub">Runner-up: {c.runnerUp}</span>}
        <Icon name="next" size={20} />
      </button>
      {isAdmin && (
        <button className="text-btn ssn-rename" onClick={() => setEditing(true)} aria-label={`Rename ${c.name}`}>
          Rename
        </button>
      )}
    </div>
  );
}

// Drawn, not an emoji.
export function Trophy() {
  return (
    <svg className="ssn-trophy" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path
        d="M7 4h10v3a5 5 0 0 1-10 0V4Zm0 1H4v1.5A3.5 3.5 0 0 0 7.5 10M17 5h3v1.5A3.5 3.5 0 0 1 16.5 10M12 12v4m-3.5 4h7l-1-4h-5l-1 4Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}


