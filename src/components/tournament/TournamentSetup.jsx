import { useState } from 'react';
import { updateLeague } from '../../lib/leagueApi.js';
import { shortFormat } from '../../lib/league/format.js';
import { roundTabs } from '../../lib/league/tournamentSetup.js';
import AddRound from '../AddRound.jsx';
import RoundManage from '../RoundManage.jsx';
import { Icon, StateNote } from '../ui.jsx';
import RyderTeams from './RyderTeams.jsx';
import SignupCard from '../SignupCard.jsx';
import FlightsSetup from './FlightsSetup.jsx';
import { flightsFit, flightsLocked, flightsOn } from '../../lib/league/flights.js';

const ADD = 'add';

// Organizer's Set up, after a tournament (or Ryder Cup) is created: Teams for
// a Ryder Cup, then a tab for each round with everything about that round.
// onPlayers / onFormat open those pages; onOpenEvent(id) the round itself.
export default function TournamentSetup({ data, computed, me, reload, onPlayers, onFormat, onOpenEvent }) {
  const { settings } = computed;
  const ryder = settings.unit === 'ryder';
  const { members, events } = data;
  const players = members.filter((m) => m.active !== false);
  const teamsReady = settings.sides.every((s) => players.some((m) => m.team === s));
  const rounds = roundTabs(settings, events);
  // Flights: done when off or locked, so it never asks first while rounds still need setting up.
  const flightsTab = flightsFit(settings) ? [{ key: 'flights', name: 'Flights', ready: !flightsOn(settings) || flightsLocked(settings, players) }] : [];
  const tabs = [...(ryder ? [{ key: 'teams', name: 'Teams', ready: teamsReady }] : []), ...rounds, ...flightsTab, { key: ADD, name: '+ Add round' }];
  const [picked, setPicked] = useState(() => (tabs.find((t) => t.key !== ADD && !t.ready) ?? tabs[0]).key);
  // A tab that's gone (its round was deleted or just made): the first one left to do.
  const tab = tabs.find((t) => t.key === picked) ?? rounds.find((t) => !t.ready) ?? tabs[0];
  const [error, setError] = useState('');

  const go = (key) => {
    setPicked(key);
    setError('');
  };

  // Planned a round that won't be played after all.
  async function dropRound() {
    try {
      await updateLeague(data.league.id, { settings: { ...data.league.settings, rounds: rounds.length - 1 } });
      await reload();
    } catch (e) {
      setError(e.message);
    }
  }

  const started = Object.keys(data.scores).length > 0;
  const planned = settings.setupId && settings.fieldSize > members.length ? ` of ${settings.fieldSize}` : '';
  const loose = settings.unit === 'teams' ? players.filter((m) => !m.team).length : 0;

  return (
    <div className="t-setup">
      <div className="chips t-tabs" role="tablist" aria-label="Set up">
        {tabs.map((t) => (
          <button key={t.key} role="tab" aria-selected={t.key === tab.key} className={`chip ${t.key === tab.key ? 'on' : ''}`} onClick={() => go(t.key)}>
            {t.ready && <Icon name="check" size={16} />}
            {t.name}
          </button>
        ))}
      </div>

      {!started && (
        <ul className="t-facts">
          <li>
            <span>
              {members.length}
              {planned} player{members.length === 1 && !planned ? '' : 's'} in
            </span>
            <button className="text-btn" onClick={() => (ryder ? go('teams') : onPlayers())}>
              Add players
            </button>
          </li>
          {loose > 0 && (
            <li>
              <span>
                {loose} player{loose === 1 ? ' needs' : 's need'} a team
              </span>
              <button className="text-btn" onClick={onPlayers}>
                Set teams
              </button>
            </li>
          )}
          <li>
            <span>{shortFormat(settings)}</span>
            <button className="text-btn" onClick={onFormat}>
              Change
            </button>
          </li>
        </ul>
      )}

      {!started && <SignupCard data={data} me={me} isAdmin reload={reload} />}

      {tab.key === 'flights' ? (
        <FlightsSetup data={data} settings={settings} reload={reload} />
      ) : tab.key === 'teams' ? (
        <RyderTeams data={data} settings={settings} me={me} reload={reload} next={() => go((rounds.find((t) => !t.ready) ?? rounds[0])?.key ?? ADD)} />
      ) : tab.event ? (
        <div role="tabpanel" aria-label={tab.name}>
          <RoundManage key={tab.key} data={data} event={tab.event} computed={computed} reload={reload} onDeleted={() => go(rounds[0].key)} />
          <button className="text-btn t-open" onClick={() => onOpenEvent(tab.event.id)}>
            Open {tab.name}: leaderboard and scores
          </button>
        </div>
      ) : (
        <div role="tabpanel" aria-label={tab.name}>
          {tab.key !== ADD && (
            <StateNote title={`${tab.name} isn’t set up yet`} action={rounds.length > 1 ? { label: 'We’re not playing this round', onClick: dropRound } : null}>
              Pick its day and course below.
            </StateNote>
          )}
          <AddRound
            key={tab.key}
            data={data}
            settings={settings}
            name={tab.key === ADD ? `Round ${rounds.length + 1}` : tab.name}
            onDone={async (ev) => {
              await reload();
              go(ev.id);
            }}
          />
        </div>
      )}
      {error && <div className="card error-box">{error}</div>}
    </div>
  );
}
