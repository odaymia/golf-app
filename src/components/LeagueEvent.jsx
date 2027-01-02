import { useState } from 'react';
import { shortDate } from '../lib/display.js';
import { useLiveLeaderboard } from './useLiveLeaderboard.js';
import { useLeagueRoundPlayed } from './useRoundPlayed.js';
import { useLeagueComputed } from './useLeagueComputed.js';
import { MyTeeTime, TeeSheet } from './PairingsEditor.jsx';
import { SideGamesBoard } from './SideGames.jsx';
import { PayoutsBoard } from './Payouts.jsx';
import { roundPayouts } from '../lib/league/payouts.js';
import { roundRows } from '../lib/league/seasonMoney.js';
import { playoffRoundOf, roundName } from '../lib/league/playoffs.js';
import RoundBoard from './RoundBoard.jsx';
import RoundManage from './RoundManage.jsx';
import { discrepancies } from '../lib/league/ryder.js';
import LeagueScore from './LeagueScore.jsx';
import FoursomeGames from './FoursomeGames.jsx';
import { groupOf } from '../lib/league/groups.js';
import { roundField } from '../lib/league/foursomeGames.js';
import LeagueChat, { ChatButton, useChatUnread } from './LeagueChat.jsx';
import RoundAlerts, { useRoundAlerts } from './RoundAlerts.jsx';
import { ActionButton, AppHeader, LivePill, MoreMenu, PageTitle, StateNote, StatusChip, TextTabs } from './ui.jsx';

// initialTab: 'results' | 'score' | 'manage'; onTab(tab) when it changes.
export default function LeagueEvent({ data, eventId, me, reload, onBack, initialTab = 'results', onTab = () => {} }) {
  const computed = useLeagueComputed(data);
  const event = data.events.find((e) => e.id === eventId);
  const isAdmin = me?.role === 'commissioner';
  const viewer = me?.role === 'viewer'; // watching only: Results, nothing to enter
  const [tab, setTabState] = useState(() =>
    (initialTab === 'score' && (viewer || (event?.status === 'final' && !isAdmin))) || (initialTab === 'manage' && !isAdmin) ? 'results' : initialTab,
  );
  const setTab = (t) => {
    setTabState(t);
    onTab(t);
  };
  const [chat, setChat] = useState(false);
  const chatUnread = useChatUnread(data.league?.id, me?.userId, chat);
  const alerts = useRoundAlerts(event, me);
  useLiveLeaderboard(data, event, computed, me); // iPhone lock-screen board
  useLeagueRoundPlayed(data, event, me);
  if (!event) return null;
  const result = computed.results[event.id];
  // A playoff round is scored the playoff way (match play bracket, or stroke
  // play / Stableford cut rounds).
  const settings = computed.eventSettings?.[event.id] ?? computed.settings;
  const playoffIndex = playoffRoundOf(computed.settings, event.id);
  const final = event.status === 'final';
  // A past season with official results (seasons.js officialStandings) pays
  // each round by its official finishes; rounds without them pay nothing here.
  const official = !!data.past?.summary?.official;
  const officialPlaces = official ? (data.past.summary.roundPlaces?.[event.id] ?? null) : null;
  const canScore = !final || isAdmin;

  const leagueName = data.league.name;
  // Short on screen so it never cuts off next to the logo.
  const back = { label: data.league.settings?.kind === 'tournament' ? 'Tournament' : 'League', ariaLabel: `Back to ${leagueName}`, onClick: onBack };
  const chatBtn = me ? <ChatButton unread={chatUnread} onClick={() => setChat(true)} /> : null;
  const people = data.people ?? data.members;
  // Chat, and alerts from other players: over whichever tab is open.
  const overlays = (
    <>
      {chat && <LeagueChat leagueId={data.league.id} title={leagueName} people={people} me={me} isAdmin={isAdmin} onClose={() => setChat(false)} />}
      <RoundAlerts state={alerts} event={event} league={data.league} members={data.members} people={people} me={me} />
    </>
  );
  const sendAlert = alerts.on && { label: 'Send an alert', onClick: () => alerts.write() };

  if (tab === 'score')
    return (
      <>
        {overlays}
        {canScore ? (
          <LeagueScore
            data={data}
            event={event}
            me={me}
            result={result}
            indexes={computed.indexes[event.id]}
            settings={settings}
            reload={reload}
            back={back}
            chat={chatBtn}
            sendAlert={sendAlert}
            onResults={() => setTab('results')}
            onManage={isAdmin ? () => setTab('manage') : null}
          />
        ) : (
          <div className="screen play">
            <AppHeader back={back} title={event.name} action={chatBtn} />
            <StateNote title="This round is final" action={{ label: 'Round results', onClick: () => setTab('results') }}>
              Ask the commissioner to reopen it to change scores.
            </StateNote>
          </div>
        )}
      </>
    );

  const canEnter = canScore && me && !viewer;
  return (
    <div className={`screen ${canEnter && tab === 'results' ? 'has-dock' : ''}`}>
      {overlays}
      <AppHeader
        layout="split"
        back={back}
        action={
          <>
            {chatBtn}
            <MoreMenu label="Round options" items={[sendAlert]} />
          </>
        }
      />
      <PageTitle
        aside={final ? <StatusChip>Final</StatusChip> : Object.values(result.players).some((p) => p.thru > 0) ? <LivePill /> : null}
        sub={
          <>
            {playoffIndex != null && <span className="major-tag">Playoffs · {roundName(settings.playoffs, playoffIndex)}</span>}
            {playoffIndex == null && event.tier === 'major' && settings.season === 'points' && <span className="major-tag">Major</span>} {[shortDate(event.date), event.course.name].filter(Boolean).join(' · ')}
            <br />
            {event.course.tee.name} tees · {event.course.tee.rating}/{event.course.tee.slope}
          </>
        }
      >
        {event.name}
      </PageTitle>
      <MyTeeTime event={event} members={data.members} meId={me?.id} />
      {isAdmin && (
        <TextTabs
          tabs={[
            ['results', 'Results'],
            ['manage', 'Manage'],
          ]}
          value={tab}
          onChange={setTab}
          label="Round"
        />
      )}

      {tab === 'results' && (
        <>
          <RoundBoard
            settings={settings}
            result={result}
            members={data.members}
            holes={event.course.holes}
            live={!final}
            reload={reload}
            standings={computed.standings}
            event={event}
            meId={me?.id}
            indexes={computed.indexes}
          />
          <ScoreChecks data={data} event={event} />
          <SideGamesBoard event={event} members={data.members} scores={data.scores[event.id] ?? {}} indexes={computed.indexes[event.id] ?? {}} handicap={settings.handicap} stableford={settings.scoring === 'stableford' ? settings.stableford : null} meId={me?.id} />
          {final && me && !viewer && (
            <MyFoursomeGames event={event} members={data.members} scores={data.scores[event.id] ?? {}} indexes={computed.indexes[event.id] ?? {}} handicap={settings.handicap} me={me} />
          )}
          {settings.scoring !== 'match' && (!official || officialPlaces) && (
            <PayoutsBoard
              title="Payouts · this round"
              config={roundPayouts(computed.settings, event)}
              rows={roundRows(event, data.members, result, officialPlaces ? data.past.summary : null)}
              final={final || (result.board.length > 0 && result.board.every((e) => e.complete))}
              people={settings.unit === 'individual'}
              settle={computed.settings.kind === 'tournament'}
              meKey={me?.id}
            />
          )}
          <TeeSheet event={event} members={data.members} meId={me?.id} />
          {canEnter && (
            <div className="dock">
              <ActionButton arrow onClick={() => setTab('score')}>
                {final ? 'Edit scores' : 'Enter scores'}
              </ActionButton>
            </div>
          )}
        </>
      )}
      {tab === 'manage' && isAdmin && <RoundManage data={data} event={event} computed={{ ...computed, settings }} reload={reload} onDeleted={onBack} />}
    </div>
  );
}

// A final round's side games that I or my foursome are in: scores are closed
// to players by now, so this is where they settle up.
function MyFoursomeGames({ event, members, scores, indexes, handicap, me }) {
  const group = groupOf(event, me.id);
  const field = roundField(event, members, scores, group).map((p) => ({ id: p.id, name: p.name, index: indexes[p.id] ?? p.index ?? 0, userId: p.userId ?? null }));
  const players = group.map((id) => field.find((p) => p.id === id)).filter(Boolean);
  if (!players.length) return null;
  return <FoursomeGames readOnly event={event} players={players} field={field} scores={scores} indexes={indexes} handicap={handicap ?? {}} meId={me.userId} />;
}

// Holes where two scorekeepers entered different scores, for everyone to see.
function ScoreChecks({ data, event }) {
  const disc = discrepancies(data.entries?.[event.id] ?? []);
  const items = Object.entries(disc).flatMap(([memberId, holes]) =>
    Object.entries(holes).map(([h, vals]) => ({ memberId, hole: Number(h) + 1, vals })),
  );
  if (!items.length) return null;
  const name = (id) => data.members.find((m) => m.id === id)?.name ?? '?';
  const scorer = (uid) => (data.people ?? data.members).find((m) => m.userId === uid)?.name ?? 'Someone';
  return (
    <section className="card disc-list plain">
      <h3>Scores to check</h3>
      <ul className="lines">
        {items.map((d) => (
          <li key={`${d.memberId}-${d.hole}`}>
            <strong>{name(d.memberId)}</strong>, hole {d.hole}: {d.vals.map((v) => `${scorer(v.scorerId)} has ${v.value}`).join(' · ')}
          </li>
        ))}
      </ul>
      <p className="hint">The scorekeepers fix it by entering the same score. Until then the latest one counts.</p>
    </section>
  );
}
