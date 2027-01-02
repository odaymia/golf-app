import { useCallback, useEffect, useState } from 'react';
import { deleteLeague, loadLeague, loadPastEvents, updateLeague } from '../lib/leagueApi.js';
import { pastSeasonData } from '../lib/league/seasons.js';
import Seasons from './seasons/Seasons.jsx';
import NewSeason from './seasons/NewSeason.jsx';
import { setLeagueClub } from '../lib/clubs.js';
import LeagueHome from './LeagueHome.jsx';
import LeagueEvent from './LeagueEvent.jsx';
import LeagueBuilder from './LeagueBuilder.jsx';
import LeagueRules from './league/LeagueRules.jsx';
import ProConsole from './pro/ProConsole.jsx';
import { sideColorVars } from '../lib/league/teamColors.js';
import { useWide } from './pro/useWide.js';

// Every league screen inside its Ryder Cup team colors (CSS variables).
export default function League(props) {
  const [settings, setSettings] = useState(null);
  return (
    <div className="side-colors" style={sideColorVars(settings)}>
      <LeagueScreens {...props} onSettings={setSettings} />
    </div>
  );
}

// Loads one league and moves between its screens.
// start: { eventId, tab } to open straight onto a round (e.g. reopening the
// app mid-round), { homeTab } onto one of its tabs (Standings, Rounds,
// Players: Golf → Leagues), or { view: 'seasons' } (past seasons). onPlace(place | null): where to come back to next time.
function LeagueScreens({ leagueId, user, onBack, start = null, onPlace = () => {}, onSettings }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [view, setView] = useState(() =>
    start?.eventId ? { name: 'event', eventId: start.eventId, tab: start.tab ?? 'results' } : start?.view === 'seasons' ? { name: 'seasons' } : { name: 'home' },
  );
  // Laptops and desktops get the full League Pro console; phones keep the app screens.
  const wide = useWide();
  // Finished seasons' rounds (league_seasons.sql), loaded when one is opened.
  const [pastEvents, setPastEvents] = useState(null);
  const [pastError, setPastError] = useState('');
  const seasonView = ['seasons', 'newSeason', 'pastSeason', 'pastEvent'].includes(view.name);
  const needPast = view.name === 'pastSeason' || view.name === 'pastEvent';
  useEffect(() => {
    if (!needPast || pastEvents) return;
    loadPastEvents(leagueId)
      .then(setPastEvents)
      .catch((e) => setPastError(e.message));
  }, [needPast, pastEvents, leagueId]);

  const reload = useCallback(
    async ({ quiet = false } = {}) => {
      try {
        const next = await loadLeague(leagueId);
        setData(next);
        onSettings(next.league.settings);
        setError('');
      } catch (e) {
        if (!quiet) setError(e.message);
      }
    },
    [leagueId, onSettings],
  );

  useEffect(() => {
    reload();
  }, [reload]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [view.name, view.eventId, view.seasonId]);

  // Scoring a round: remember it so reopening the app comes straight back.
  const placeKey = view.name === 'event' && view.tab === 'score' ? view.eventId : null;
  useEffect(() => {
    onPlace(placeKey ? { eventId: placeKey, tab: 'score' } : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- onPlace is a fresh closure each render
  }, [placeKey]);

  if (error && !data)
    return (
      <div className="screen">
        <div className="card warn-box">{error}</div>
        <button className="btn btn-primary btn-xl" onClick={() => reload()}>
          Try again
        </button>
        <button className="btn btn-ghost btn-xl" onClick={onBack}>
          Back
        </button>
      </div>
    );
  if (!data) return <div className="screen"><p className="muted center">Loading league…</p></div>;

  // Me: a player, an organizer who isn't playing, or a viewer.
  const me = (data.people ?? data.members).find((m) => m.userId === user.id);

  const leaveClub = async () => {
    await setLeagueClub(leagueId, null);
    await reload();
  };

  // League rules: everyone reads them, organizers write them.
  const openRules = data.league.settings?.kind === 'tournament' ? null : () => setView({ name: 'rules' });
  if (view.name === 'rules')
    return <LeagueRules league={data.league} isAdmin={me?.role === 'commissioner'} reload={reload} onBack={() => setView({ name: 'home' })} />;

  const openSeasons = () => setView({ name: 'seasons' });
  // An annual tournament: one player's lifetime record (tapped on the page).
  const openRecord = (player) => setView({ name: 'seasons', player });
  if (view.name === 'seasons')
    return (
      <Seasons
        key={view.player ?? 'all'}
        data={data}
        me={me}
        reload={reload}
        player={view.player ?? null}
        onBack={() => setView({ name: 'home' })}
        onOpenSeason={(seasonId) => setView({ name: 'pastSeason', seasonId })}
        onNewSeason={() => setView({ name: 'newSeason' })}
      />
    );
  if (view.name === 'newSeason')
    return (
      <NewSeason
        data={data}
        reload={async () => {
          setPastEvents(null);
          await reload();
        }}
        onBack={openSeasons}
        onDone={() => setView({ name: 'home' })}
      />
    );
  if (view.name === 'pastSeason' || view.name === 'pastEvent') {
    const season = (data.seasons ?? []).find((x) => x.id === view.seasonId && x.endedAt);
    if (!season) {
      setView({ name: 'seasons' });
      return null;
    }
    if (!pastEvents)
      return (
        <div className="screen">
          {pastError ? <div className="card warn-box">{pastError}</div> : <p className="muted center">Loading {season.name}…</p>}
          <button className="btn btn-ghost btn-xl" onClick={openSeasons}>
            Back
          </button>
        </div>
      );
    const past = pastSeasonData(data, season, pastEvents);
    // Read-only: nobody scores or manages a finished season.
    const pastMe = me ? { ...me, role: 'viewer' } : null;
    if (view.name === 'pastEvent' && past.events.some((e) => e.id === view.eventId))
      return (
        <LeagueEvent
          key={view.eventId}
          data={past}
          eventId={view.eventId}
          me={pastMe}
          reload={reload}
          initialTab="results"
          onTab={() => {}}
          onBack={() => setView({ name: 'pastSeason', seasonId: season.id })}
        />
      );
    return (
      <LeagueHome
        key={season.id}
        data={past}
        me={me ? { ...me, role: 'member' } : null}
        realAdmin={me?.role === 'commissioner'}
        past={season}
        reload={reload}
        onOpenEvent={(eventId) => setView({ name: 'pastEvent', seasonId: season.id, eventId })}
        onEditFormat={() => {}}
        onBack={openSeasons}
      />
    );
  }

  if (wide && !seasonView)
    return (
      <ProConsole
        onSeasons={data.season ? openSeasons : null}
        onRules={openRules}
        data={data}
        me={me}
        reload={reload}
        onBack={onBack}
        onSaveFormat={async ({ name, settings }) => {
          await updateLeague(leagueId, { name, settings });
          await reload();
        }}
        onLeaveClub={leaveClub}
        onDelete={async () => {
          await deleteLeague(leagueId);
          onBack();
        }}
      />
    );

  // A remembered round that no longer exists: show the league instead.
  if (view.name === 'event' && !data.events.some((e) => e.id === view.eventId)) {
    setView({ name: 'home' });
    return null;
  }
  if (view.name === 'event')
    return (
      <LeagueEvent
        key={view.eventId}
        data={data}
        eventId={view.eventId}
        me={me}
        reload={reload}
        initialTab={view.tab}
        onTab={(tab) => setView((v) => ({ ...v, tab }))}
        onBack={() => setView({ name: 'home' })}
      />
    );
  if (view.name === 'format')
    return (
      <LeagueBuilder
        league={data.league}
        club={data.club}
        onLeaveClub={leaveClub}
        onCancel={() => setView({ name: 'home' })}
        onSave={async ({ name, settings }) => {
          await updateLeague(leagueId, { name, settings });
          await reload();
          setView({ name: 'home' });
        }}
        onDelete={async () => {
          await deleteLeague(leagueId);
          onBack();
        }}
      />
    );
  return (
    <LeagueHome
      data={data}
      me={me}
      reload={reload}
      onOpenEvent={(eventId, tab = 'results') => setView({ name: 'event', eventId, tab })}
      onEditFormat={() => setView({ name: 'format' })}
      onSeasons={data.season ? openSeasons : null}
      onRules={openRules}
      onRunAgain={() => setView({ name: 'newSeason' })}
      onPlayerRecord={openRecord}
      onBack={onBack}
      initialTab={start?.homeTab ?? null}
    />
  );
}
