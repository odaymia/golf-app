import { useState } from 'react';
import TournamentSetup from '../tournament/TournamentSetup.jsx';
import { describeLeague } from '../../lib/league/format.js';
import { opensOnSetup } from '../../lib/league/tournamentSetup.js';
import { inviteLink } from '../../lib/leagueApi.js';
import { useLeagueComputed } from '../useLeagueComputed.js';
import LeagueEvent from '../LeagueEvent.jsx';
import LeagueBuilder from '../LeagueBuilder.jsx';
import ProOverview from './ProOverview.jsx';
import ProPlayers from './ProPlayers.jsx';
import ProSchedule from './ProSchedule.jsx';
import ProScores from './ProScores.jsx';
import ProStandings from './ProStandings.jsx';
import { ClubLogo } from '../ClubPage.jsx';
import Playoffs from '../Playoffs.jsx';
import LeagueFees from '../LeagueFees.jsx';

const SECTIONS = [
  ['overview', 'Overview'],
  ['players', 'Players'],
  ['schedule', 'Schedule'],
  ['scores', 'Score entry'],
  ['standings', 'Standings'],
];

// Desktop League Pro console: everything a commissioner runs, on a big screen.
export default function ProConsole({ data, me, reload, onBack, onSaveFormat, onLeaveClub, onDelete, onSeasons = null, onRules = null }) {
  const computed = useLeagueComputed(data);
  const isAdmin = me?.role === 'commissioner';
  // Tournaments and Ryder Cups: a tab for each round under Set up.
  const hasSetup = isAdmin && (computed.settings.kind === 'tournament' || computed.settings.unit === 'ryder');
  const [section, setSection] = useState(hasSetup && opensOnSetup(computed.settings, data) ? 'setup' : 'overview');
  const [eventId, setEventId] = useState(null);
  const [copied, setCopied] = useState(false);
  const { league } = data;
  const tournament = computed.settings.kind === 'tournament';
  const go = (s) => {
    setEventId(null);
    setSection(s);
    window.scrollTo(0, 0);
  };
  const openEvent = (id) => {
    setEventId(id);
    window.scrollTo(0, 0);
  };

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(inviteLink(league.code));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard blocked; the link is shown anyway
    }
  }

  // Leagues: Playoffs (when on) and League fees (organizers) after Standings.
  const extra = [
    ...(!tournament && computed.settings.playoffs.on ? [['playoffs', 'Playoffs']] : []),
    ...(!tournament && isAdmin ? [['fees', 'League fees']] : []),
  ];
  const base = hasSetup ? [['setup', 'Set up'], ...SECTIONS, ...extra] : [...SECTIONS, ...extra];
  const sections = isAdmin ? [...base, ['format', 'Format & settings']] : base.filter(([k]) => !['scores'].includes(k));

  return (
    <div className="pro-layout">
      <aside className="pro-side">
        <button className="pro-back" onClick={onBack}>
          ‹ All events
        </button>
        <div className="pro-title">
          {data.club && (
            <div className="pro-club">
              <ClubLogo club={data.club} size={40} /> {data.club.name}
            </div>
          )}
          <span className="pro-kind">{tournament ? 'Tournament' : 'League'}</span>
          <h1>{league.name}</h1>
          <p>{describeLeague(computed.settings)}</p>
        </div>
        <nav className="pro-nav">
          {sections.map(([k, label]) => (
            <button key={k} className={section === k && !eventId ? 'on' : ''} onClick={() => go(k)}>
              {label}
            </button>
          ))}
          {onRules && <button onClick={onRules}>League rules</button>}
          {onSeasons && (!tournament || data.league.settings?.annual || data.seasons?.some((x) => x.endedAt)) && (
            <button onClick={onSeasons}>{tournament ? 'Past years' : 'Seasons'}{data.season ? ` · ${data.season.name}` : ''}</button>
          )}
        </nav>
        <div className="pro-invite">
          <span>Invite code</span>
          <strong>{league.code}</strong>
          <button onClick={copyLink}>{copied ? 'Link copied' : 'Copy invite link'}</button>
        </div>
        {data.offline && <p className="pro-note">Offline: showing the last copy.</p>}
      </aside>

      <main className="pro-main">
        {eventId ? (
          <div className="pro-event">
            <LeagueEvent data={data} eventId={eventId} me={me} reload={reload} onBack={() => setEventId(null)} />
          </div>
        ) : section === 'setup' && hasSetup ? (
          <div className="pro-page pro-setup">
            <h2 className="pro-h">Set up</h2>
            <TournamentSetup data={data} computed={computed} me={me} reload={reload} onPlayers={() => go('players')} onFormat={() => go('format')} onOpenEvent={openEvent} />
          </div>
        ) : section === 'overview' ? (
          <ProOverview data={data} computed={computed} isAdmin={isAdmin} go={go} openEvent={openEvent} reload={reload} />
        ) : section === 'players' ? (
          <ProPlayers data={data} computed={computed} me={me} isAdmin={isAdmin} reload={reload} />
        ) : section === 'schedule' ? (
          <ProSchedule data={data} computed={computed} isAdmin={isAdmin} reload={reload} openEvent={openEvent} />
        ) : section === 'scores' ? (
          <ProScores data={data} computed={computed} reload={reload} />
        ) : section === 'standings' ? (
          <ProStandings data={data} computed={computed} reload={reload} openEvent={openEvent} />
        ) : section === 'playoffs' ? (
          <Playoffs data={data} computed={computed} me={me} isAdmin={isAdmin} reload={reload} onOpenEvent={openEvent} />
        ) : section === 'fees' && isAdmin ? (
          <LeagueFees data={data} reload={reload} open />
        ) : section === 'format' && isAdmin ? (
          <div className="pro-format">
            <LeagueBuilder league={league} club={data.club} onLeaveClub={onLeaveClub} onCancel={() => go('overview')} onSave={onSaveFormat} onDelete={onDelete} />
          </div>
        ) : null}
      </main>
    </div>
  );
}
