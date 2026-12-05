import { useEffect, useMemo, useState } from 'react';
import { isLive, tvScreens, tvViews } from '../lib/liveBoard.js';

export const ROWS_PER_SCREEN = 10;
export const MATCHES_PER_SCREEN = 6;
const SECONDS = 12;

// The clubhouse screen: big rows on pine, no tapping. Cycles through each
// flight (or the one board) a screen at a time every 12 seconds; the data
// underneath refreshes every 20 seconds while anything is being played.
export default function Tv({ computed, data, offline }) {
  const views = useMemo(() => tvViews(computed, data), [computed, data]);
  const per = views[0]?.kind === 'matches' ? MATCHES_PER_SCREEN : ROWS_PER_SCREEN;
  const screens = useMemo(() => tvScreens(views, per), [views, per]);
  const [at, setAt] = useState(0);
  const [clock, setClock] = useState(() => new Date());

  useEffect(() => {
    const t = setInterval(() => {
      setAt((i) => i + 1);
      setClock(new Date());
    }, SECONDS * 1000);
    return () => clearInterval(t);
  }, []);

  // Keep the screen on (where the browser allows it).
  useEffect(() => {
    let lock = null;
    const get = () => navigator.wakeLock?.request('screen').then((l) => (lock = l)).catch(() => {});
    get();
    const again = () => document.visibilityState === 'visible' && get();
    document.addEventListener('visibilitychange', again);
    return () => {
      document.removeEventListener('visibilitychange', again);
      lock?.release?.().catch?.(() => {});
    };
  }, []);

  const canFull = typeof document !== 'undefined' && document.fullscreenEnabled;
  const [full, setFull] = useState(() => typeof document !== 'undefined' && !!document.fullscreenElement);
  useEffect(() => {
    const on = () => setFull(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', on);
    return () => document.removeEventListener('fullscreenchange', on);
  }, []);

  const screen = screens.length ? screens[at % screens.length] : null;
  const live = isLive(data.events);
  return (
    <main className="tv">
      <header className="tv-top">
        <div>
          <p className="tv-eyebrow">
            {live && <i className="tv-dot" aria-hidden="true" />}
            {live ? 'Live' : 'Final'}
            {offline ? ' · reconnecting' : ''}
          </p>
          <h1>{data.league.name}</h1>
        </div>
        <div className="tv-view">
          {screen && <strong>{screen.title}</strong>}
          {screen && (
            <span>
              {screen.sub}
              {screen.pagesOf > 1 ? ` · ${screen.page} of ${screen.pagesOf}` : ''}
            </span>
          )}
        </div>
      </header>

      {!screen ? (
        <p className="tv-empty">Scores show here as soon as the first group starts.</p>
      ) : screen.kind === 'rows' ? (
        <TvRows screen={screen} />
      ) : (
        <TvMatches screen={screen} />
      )}

      <footer className="tv-foot">
        <span>Live scoring by Scribble Golf Club · scribblegolfclub.com</span>
        <span>
          {screens.length > 1 && (
            <span className="tv-pager" aria-hidden="true">
              {screens.map((s, i) => (
                <i key={i} className={i === at % screens.length ? 'on' : ''} />
              ))}
            </span>
          )}
          {clock.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
        </span>
        {!full && canFull && (
          <button className="tv-full" onClick={() => document.documentElement.requestFullscreen().catch(() => {})}>
            Full screen
          </button>
        )}
      </footer>
    </main>
  );
}

function TvRows({ screen }) {
  return (
    <div className="tv-board" role="table" aria-label={screen.title}>
      <div className="tv-row tv-headrow" role="row">
        <span role="columnheader">Pos</span>
        <span role="columnheader">Player</span>
        <span role="columnheader">{screen.valueLabel}</span>
        <span role="columnheader">Thru</span>
      </div>
      {screen.rows.length === 0 && <p className="tv-empty">Nobody in this flight yet.</p>}
      {screen.rows.map((r) => (
        <div key={r.key} className="tv-row" role="row">
          <span className="tv-pos">{r.pos || '–'}</span>
          <span className="tv-name">
            <strong>{r.name}</strong>
            {r.detail && <em>{r.detail}</em>}
          </span>
          <span className="tv-val">{r.value}</span>
          <span className="tv-thru">{r.thru}</span>
        </div>
      ))}
    </div>
  );
}

function TvMatches({ screen }) {
  return (
    <>
      {screen.cup && (
        <div className="tv-cup">
          {screen.cup.map((c) => (
            <div key={c.name} className={c.side === 0 ? 'a' : 'b'}>
              <span>{c.name}</span>
              <strong>{c.points}</strong>
            </div>
          ))}
        </div>
      )}
      <div className="tv-matches">
        {screen.matches.map((m) => (
          <div key={m.key} className="tv-match">
            <span className={`tv-side a ${m.leader === 0 ? 'up' : ''}`}>{m.names[0]}</span>
            <span className={`tv-status ${m.leader === 0 ? 'a' : m.leader === 1 ? 'b' : ''}`}>
              <strong>{m.text}</strong>
              <em>{[m.label, m.small].filter(Boolean).join(' · ')}</em>
            </span>
            <span className={`tv-side b ${m.leader === 1 ? 'up' : ''}`}>{m.names[1]}</span>
          </div>
        ))}
      </div>
    </>
  );
}
