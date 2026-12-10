import { useCallback, useEffect, useState } from 'react';
import { loadPublicBoard } from '../lib/publicBoard.js';
import { isLive, liveEvent, publicLink } from '../lib/liveBoard.js';
import { describeLeague } from '../lib/league/format.js';
import { sideColorVars } from '../lib/league/teamColors.js';
import { APP_STORE_URL } from '../lib/appLinks.js';
import { shortDate } from '../lib/display.js';
import { useLeagueComputed } from '../components/useLeagueComputed.js';
import { useLiveRefresh } from '../components/useLiveRefresh.js';
import TournamentBoard from '../components/TournamentBoard.jsx';
import RoundBoard from '../components/RoundBoard.jsx';
import { StateNote } from '../components/ui.jsx';
import Tv from './Tv.jsx';

const noop = () => {};

export default function Live() {
  const params = new URLSearchParams(window.location.search);
  const code = params.get('c') ?? '';
  const tv = params.get('tv') === '1';
  const [data, setData] = useState(undefined); // undefined = loading, null = not found
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setData(code ? await loadPublicBoard(code) : null);
      setError('');
    } catch (e) {
      setError(e.offline ? 'No connection. Trying again…' : e.message);
    }
  }, [code]);
  useEffect(() => {
    load();
  }, [load]);
  const computed = useLeagueComputed(data ?? null);
  useLiveRefresh(!!data && isLive(data.events), load);

  useEffect(() => {
    if (data?.league) document.title = `${data.league.name} · Live leaderboard`;
  }, [data]);

  if (data === undefined)
    return <Shell tv={tv}>{error ? <StateNote kind="error" title="Couldn’t load the leaderboard">{error}</StateNote> : <StateNote title="Loading the leaderboard…" />}</Shell>;
  if (!data)
    return (
      <Shell tv={tv}>
        <StateNote title="This leaderboard isn’t shared">The link may be wrong, or the organizer turned sharing off. Ask them for a new link.</StateNote>
      </Shell>
    );

  const { settings } = computed;
  if (tv)
    return (
      <div className="side-colors" style={sideColorVars(settings)}>
        <Tv computed={computed} data={data} offline={!!error} />
      </div>
    );

  const event = liveEvent(data.events, computed.results);
  const tournament = settings.kind === 'tournament';
  return (
    <Shell>
      <div className="side-colors" style={sideColorVars(settings)}>
        <header className="live-head">
          <p className="eyebrow">{isLive(data.events) ? 'Live leaderboard' : 'Final leaderboard'}</p>
          <h1>{data.league.name}</h1>
          <p className="muted">
            {describeLeague(settings)}
            {!tournament && event ? ` · ${event.name}${event.date ? `, ${shortDate(event.date)}` : ''}` : ''}
          </p>
        </header>
        {!data.events.length ? (
          <StateNote title="No rounds yet">The leaderboard starts with the first round.</StateNote>
        ) : tournament ? (
          <TournamentBoard computed={computed} data={data} reload={noop} onOpenEvent={noop} />
        ) : (
          <RoundBoard
            settings={computed.eventSettings?.[event.id] ?? settings}
            result={computed.results[event.id]}
            members={data.members}
            holes={event.course.holes}
            live={false}
            reload={noop}
            standings={computed.standings}
            event={event}
            indexes={computed.indexes}
          />
        )}
        {error && <p className="hint center">{error}</p>}
        <footer className="live-foot">
          <p>
            Live scoring by <strong>Scribble Golf Club</strong>. Score your own rounds, leagues and tournaments.
          </p>
          <div className="live-links">
            <a className="btn btn-primary" href={APP_STORE_URL}>
              Get the app
            </a>
            <a className="text-btn" href={publicLink(code, true)}>
              Show on a big screen
            </a>
          </div>
        </footer>
      </div>
    </Shell>
  );
}

function Shell({ tv = false, children }) {
  return (
    <main className={tv ? 'tv tv-note' : 'live'}>
      {!tv && (
        <a href="/" className="live-brand" aria-label="Scribble Golf Club home">
          <img src="/logo.png" alt="Scribble Golf Club" width="130" height="46" />
        </a>
      )}
      {children}
    </main>
  );
}
