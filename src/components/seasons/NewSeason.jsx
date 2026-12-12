import { useMemo, useState } from 'react';
import { startSeason } from '../../lib/leagueApi.js';
import { newSeasonSettings, nextSeasonName, roundsMovingOn, seasonSummary, unfinishedRounds } from '../../lib/league/seasons.js';
import { shortFormat } from '../../lib/league/format.js';
import { useLeagueComputed } from '../useLeagueComputed.js';
import { ActionButton, AppHeader, PageTitle, SectionHead } from '../ui.jsx';

// Commissioner: end this season and start the next one. Same league, invite
// code, members and chat; the format, points, payouts, playoff plan and fee
// carry over (change them after in Edit format); the commissioner picks who's
// playing. The season that ends keeps its standings, champion and rounds.
export default function NewSeason({ data, reload, onBack, onDone }) {
  const computed = useLeagueComputed(data);
  const current = data.season;
  const [name, setName] = useState(() => nextSeasonName(data.seasons ?? []));
  // Everyone in the league: this season's players start ticked.
  const people = (data.people ?? data.members).filter((m) => m.role !== 'viewer');
  const watchers = (data.people ?? []).filter((m) => m.role === 'viewer');
  const [picked, setPicked] = useState(() => new Set(data.members.map((m) => m.id)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const blocking = unfinishedRounds(data.events, data.scores);
  const moving = roundsMovingOn(data.events, data.scores);
  const finals = data.events.filter((e) => e.status === 'final').length;
  const summary = useMemo(() => seasonSummary(data, computed), [data, computed]);
  const champ = summary.champion;
  const playoffsOpen = computed.settings.playoffs?.on && computed.playoffs && !computed.playoffs.final;
  const taken = (data.seasons ?? []).some((s) => s.id !== current?.id && s.name.trim().toLowerCase() === name.trim().toLowerCase());
  const settings = data.league.settings ?? {};

  const toggle = (id) =>
    setPicked((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  async function start() {
    if (!confirm(`End ${current.name} and start ${name.trim()}? ${current.name} becomes read-only.`)) return;
    setBusy(true);
    setError('');
    try {
      await startSeason(data.league.id, {
        name: name.trim(),
        settings: newSeasonSettings(settings),
        players: [...picked],
        summary,
      });
      await reload();
      onDone();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }

  const row = (m) => (
    <label key={m.id} className="ssn-pick">
      <input type="checkbox" checked={picked.has(m.id)} onChange={() => toggle(m.id)} />
      <span>
        <strong>{m.name}</strong>
        <em>{[m.team, m.role === 'commissioner' && 'Commissioner', !m.userId && 'No account yet'].filter(Boolean).join(' · ')}</em>
      </span>
    </label>
  );

  return (
    <div className="screen ssn">
      <AppHeader back={{ label: 'Seasons', onClick: onBack }} />
      <PageTitle sub={`${data.league.name} · ends ${current?.name ?? 'this season'}`}>New season</PageTitle>

      {blocking.length > 0 && (
        <div className="card warn-box">
          <strong>Finish this season first.</strong> {blocking.map((e) => e.name).join(', ')} {blocking.length === 1 ? 'has' : 'have'} scores but{' '}
          {blocking.length === 1 ? 'isn’t' : 'aren’t'} final. Mark {blocking.length === 1 ? 'it' : 'them'} final (or delete {blocking.length === 1 ? 'it' : 'them'}) on the round’s Manage tab.
        </div>
      )}

      <section className="ssn-end">
        <SectionHead sub={`${finals} final round${finals === 1 ? '' : 's'}`}>{current?.name ?? 'This season'} ends</SectionHead>
        <p>
          {champ ? (
            <>
              Champion: <strong>{champ.names.join(' & ')}</strong>
              {champ.names.length > 1 ? ' (tied)' : ''} {champ.by === 'playoffs' ? '(playoffs)' : '(first in the standings)'}.
            </>
          ) : (
            'No final rounds, so no champion.'
          )}{' '}
          Its standings, rounds{settings.playoffs?.on ? ', playoffs' : ''} and fee tracker stay under Seasons, read-only.
        </p>
        {playoffsOpen && <p className="hint warn-text">The playoffs aren’t finished, so the champion is whoever leads the standings.</p>}
        {moving.length > 0 && (
          <p className="hint">
            {moving.map((e) => e.name).join(', ')} {moving.length === 1 ? 'has' : 'have'} no scores yet, so {moving.length === 1 ? 'it moves' : 'they move'} into the new season.
          </p>
        )}
      </section>

      <section className="ssn-form">
        <label className="field">
          <span>New season’s name</span>
          <input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="2027, Fall 2026…" />
        </label>
        {taken && <p className="error">Another season already has that name.</p>}
      </section>

      <section>
        <SectionHead sub={`${picked.size} playing`}>Who’s playing</SectionHead>
        <div className="ssn-picks">{people.map(row)}</div>
        {watchers.length > 0 && <p className="hint">{watchers.length} following along can be added to the field later under Members.</p>}
        <p className="hint">
          Anyone you untick stays in the league (chat, history) without a spot. Add new players under Members once the season has started.
        </p>
      </section>

      <section className="ssn-carry">
        <SectionHead>Carries over</SectionHead>
        <ul>
          <li>Format: {shortFormat(computed.settings)}</li>
          <li>Points, handicaps, payouts{settings.playoffs?.on ? ' and the playoff plan' : ''}</li>
          <li>{settings.fee ? `League fee ($${settings.fee}), with nobody marked paid yet` : 'League fee settings (nobody marked paid yet)'}</li>
          <li>Name, invite code, members and chat</li>
        </ul>
        <p className="hint">Change any of it after with Edit format and settings.</p>
      </section>

      {error && <div className="card warn-box">{error}</div>}
      <ActionButton arrow onClick={start} disabled={busy || blocking.length > 0 || !name.trim() || taken || !current}>
        {busy ? 'Starting…' : `Start ${name.trim() || 'the new season'}`}
      </ActionButton>
    </div>
  );
}
