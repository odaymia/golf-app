import { useEffect, useMemo, useRef, useState } from 'react';
import { clearHole, pendingScoreCount, saveScore, updateEvent } from '../lib/leagueApi.js';
import { computeEvent, holeStableford, isScramble, MATCH_FORMATS } from '../lib/league/event.js';
import { canScore, groupOf } from '../lib/league/groups.js';
import { roundField } from '../lib/league/foursomeGames.js';
import { discrepancies, discrepancyHoles, isSplit, matchLabel, parseSplit } from '../lib/league/ryder.js';
import { eventRows, pushLeaderboard } from '../lib/liveActivity.js';
import { pointsText, toParText } from '../lib/display.js';
import FoursomeGames from './FoursomeGames.jsx';
import MatchCard from './MatchCard.jsx';
import RoundBoard from './RoundBoard.jsx';
import RoundReview from './RoundReview.jsx';
import { HoleHead, HoleStrip, ScoreBox, ScoreHead, ScoreLine, ScorePad } from './ScoreEntryParts.jsx';
import { SideGamesBoard } from './SideGames.jsx';
import { AppHeader, MoreMenu, StateNote, StatusChip, TextTabs } from './ui.jsx';
import TournamentBoard from './TournamentBoard.jsx';
import { useLeagueComputed } from './useLeagueComputed.js';
import { useLiveRefresh } from './useLiveRefresh.js';
import { useScorePad } from './useScorePad.js';

const TABS = [
  ['score', 'Scores'],
  ['board', 'Leaderboard'],
  ['money', 'Money'],
  ['card', 'Card'],
];

// Scores, Leaderboard, Money and Card for one group in a league or tournament
// round. They all share this component, so switching never drops a score.
// back: { label, onClick }; chat: the Chat button; sendAlert: its menu item; onResults / onManage open
// the round's own page.
export default function LeagueScore({ data, event, me, result, indexes, settings, reload, back, chat, sendAlert = null, onResults, onManage }) {
  const holes = event.course.holes;
  const scored = useMemo(() => data.scores[event.id] ?? {}, [data.scores, event.id]);
  // Open straight on my foursome's card (players and a playing commissioner).
  // Not in a group yet: show the picker.
  // Open straight on my foursome. A player not in one yet scores their own
  // card; the commissioner picks their foursome first (saved to the round).
  const [picked, setPicked] = useState(() => {
    if (!me) return [];
    const mine = groupOf(event, me.id);
    if (mine.length > 1) return mine;
    return me.role === 'commissioner' ? [] : [me.id];
  });
  // Commissioner: show every group (straight away when not playing).
  const [anyGroup, setAnyGroup] = useState(() => me?.role === 'commissioner' && me?.plays === false);
  const myUserId = me?.userId ?? null;
  const entries = useMemo(() => data.entries?.[event.id] ?? [], [data.entries, event.id]);
  // Each scorekeeper keeps their own card. It starts from what I entered
  // before; holes I haven't entered show the official score to confirm.
  const [cards, setCards] = useState(() =>
    Object.fromEntries(
      data.members.map((m) => {
        const mine = entries.find((e) => e.memberId === m.id && e.scorerId === myUserId);
        return [m.id, holes.map((_, i) => mine?.gross?.[i] ?? null)];
      }),
    ),
  );
  // Holes cleared on this phone ("id:holeIndex"): blank even if the
  // official card still has a number, and sent as blank.
  const [wiped, setWiped] = useState({});
  // What I last sent for each player, so a hole someone cleared on another
  // phone can be cleared here too (see the sync below).
  const lastSent = useRef(Object.fromEntries(Object.entries(cards).map(([id, g]) => [id, [...g]])));
  // The official card with my numbers on top (never wipes holes I left blank).
  const merged = (id) => holes.map((_, i) => (wiped[`${id}:${i}`] ? null : cards[id]?.[i] ?? scored[id]?.[i] ?? null));
  // Start on the first hole my group hasn't finished.
  const [hole, setHole] = useState(() => {
    if (!picked.length) return 1;
    const i = holes.findIndex((_, h) => picked.some((id) => scored[id]?.[h] == null));
    return i < 0 ? holes.length : i + 1;
  });
  // What's on this phone but not sent: '' | 'unsaved' | 'saving' | 'refused'.
  // (Sent with no signal waits in leagueApi's queue: pendingScoreCount.)
  const [sending, setSending] = useState('');
  const [note, setNote] = useState('');
  const [view, setViewState] = useState('score'); // score | board | money | card
  const [moneySeen, setMoneySeen] = useState(false); // keeps half-set-up side games while switching
  const setView = (v) => {
    setViewState(v);
    if (v === 'money') setMoneySeen(true);
    window.scrollTo(0, 0);
  };
  const scorePad = useScorePad(hole); // the row the score buttons write to
  // This hole as it was when it opened, for Undo: my own numbers and the official ones.
  const [snap, setSnap] = useState({ hole: null, mine: {}, shown: {} });
  const refusedIds = useRef([]);
  const [submitted, setSubmitted] = useState(false);
  const dirty = useRef(new Set());
  const timer = useRef(null);

  const flush = useMemo(
    () => async () => {
      const ids = [...dirty.current];
      dirty.current.clear();
      if (!ids.length) return;
      setSending('saving');
      let allSent = true;
      const refusals = [];
      for (const id of ids) {
        const r = await saveScore(data.league.id, event.id, id, merged(id), cards[id]);
        if (r.refused) refusals.push({ id, why: r.refused });
        if (!r.sent) allSent = false;
        else lastSent.current[id] = [...cards[id]];
      }
      refusedIds.current = refusals.map((x) => x.id);
      // Something typed while this was sending is still unsaved.
      setSending(refusals.length ? 'refused' : dirty.current.size ? 'unsaved' : '');
      if (refusals.length) setNote(refusals[0].why);
      reload({ quiet: true });
      // Move everyone's lock-screen leaderboards (iPhone app; works from any device).
      if (allSent && liveRef.current) {
        pushLeaderboard({
          eventId: event.id,
          rows: eventRows(liveRef.current, settings, data.members),
          status: event.status === 'final' ? 'Final' : 'Live',
        });
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- merged reads cards + scored
    [cards, scored, data.league.id, event.id, reload],
  );

  useEffect(() => {
    if (!dirty.current.size) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 1200);
    return () => clearTimeout(timer.current);
  }, [cards, flush]);

  // Keep everyone's scores fresh while scoring (every 20 s).
  useLiveRefresh(event.status !== 'final', reload);

  // A hole cleared on another phone (Clear hole) comes back blank on my own
  // card too: drop my number if it's what I last sent and the server now
  // has nothing there. Numbers I typed since then stay.
  useEffect(() => {
    const drop = [];
    for (const [id, card] of Object.entries(cards)) {
      const server = entries.find((e) => e.memberId === id && e.scorerId === myUserId);
      if (!server) continue;
      card.forEach((g, i) => {
        if (g != null && server.gross?.[i] == null && scored[id]?.[i] == null && lastSent.current[id]?.[i] === g) drop.push([id, i]);
      });
    }
    if (!drop.length) return;
    setCards((c) => {
      const next = { ...c };
      for (const [id, i] of drop) next[id] = next[id].map((g, j) => (j === i ? null : g));
      return next;
    });
    for (const [id, i] of drop) lastSent.current[id][i] = null;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the server's cards change
  }, [entries, scored]);

  // Send anything unsaved when leaving the screen.
  const flushRef = useRef(flush);
  flushRef.current = flush;
  useEffect(() => () => flushRef.current(), []);

  useEffect(() => {
    setSnap({
      hole,
      mine: Object.fromEntries(picked.map((id) => [id, cards[id]?.[hole - 1] ?? null])),
      shown: Object.fromEntries(picked.map((id) => [id, merged(id)[hole - 1]])),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the hole or group changes
  }, [hole, picked]);

  // One score for a row. A team row (scramble, foursomes) writes the team's
  // score onto every partner's card.
  function setScore(row, value) {
    if (!row.ids.every((id) => canScore(event, me, id))) return;
    const v = value == null ? null : Math.max(1, Math.min(15, value));
    row.ids.forEach((id) => dirty.current.add(id));
    setSending('unsaved');
    setNote('');
    setWiped((w) => {
      const next = { ...w };
      for (const id of row.ids) {
        if (v == null) next[`${id}:${hole - 1}`] = true;
        else delete next[`${id}:${hole - 1}`];
      }
      return next;
    });
    setCards((c) => {
      const next = { ...c };
      for (const id of row.ids) next[id] = c[id].map((g, i) => (i === hole - 1 ? v : g));
      return next;
    });
  }

  // Live status from the cards on this phone, before they're even sent.
  const live = useMemo(
    () =>
      computeEvent({
        settings,
        event,
        members: data.members,
        scores: { ...scored, ...Object.fromEntries(picked.map((id) => [id, merged(id)])) },
        indexes,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- merged reads cards + scored
    [settings, event, data.members, scored, picked, cards, indexes],
  );
  const liveRef = useRef(null);
  liveRef.current = live;
  // Scorekeepers who disagree, using my latest numbers for my own card.
  const disc = useMemo(
    () =>
      discrepancies([
        ...entries.filter((e) => e.scorerId !== myUserId),
        ...Object.entries(cards)
          .filter(([, g]) => g.some((x) => x != null))
          .map(([memberId, gross]) => ({ memberId, scorerId: myUserId ?? 'me', gross })),
      ]),
    [entries, cards, myUserId],
  );
  const scorerName = (uid) => (uid === myUserId ? 'You' : (data.people ?? data.members).find((m) => m.userId === uid)?.name ?? 'Someone');
  // A split round has several matches per player, each over some holes: use
  // the one being played on hole index h.
  const covers = (m, h) => !m.range || (h >= m.range[0] && h <= m.range[1]);
  const myMatches = live.matches.filter((m) => m.sides.flat().some((id) => picked.includes(id)) && covers(m, hole - 1));
  const matchFor = (id, h = hole - 1) => result.matches.find((m) => m.sides.flat().includes(id) && covers(m, h));
  // Handicap strokes on each hole, from the match played on that hole.
  const strokeCard = (id) => holes.map((_, i) => matchFor(id, i)?.strokes?.[id]?.[i] ?? result.players[id]?.strokes?.[i] ?? 0);
  const strokesFor = (id) => strokeCard(id)[hole - 1] ?? 0;

  const isAdmin = me?.role === 'commissioner';
  const frame = (content, extra = [], tabs = true) => (
    <div className="screen play">
      <AppHeader
        back={back}
        title={event.name}
        action={
          <>
            {chat}
            <MoreMenu
              label="Round options"
              items={[
                sendAlert,
                { label: 'Round results', onClick: onResults },
                onManage && { label: 'Manage round', onClick: onManage },
                ...extra,
              ]}
            />
          </>
        }
      />
      {tabs && <TextTabs tabs={TABS} value={view} onChange={setView} label="Round" />}
      {content}
    </div>
  );
  if (!picked.length) {
    if (!me) return frame(<StateNote title="Only players in this event can enter scores" />, [], false);
    const nameOf = (id) => data.members.find((m) => m.id === id)?.name ?? '?';
    if (!isAdmin) {
      // Players score their own group only.
      const mine = groupOf(event, me.id);
      return frame(
        <section className="who">
          <h3>Your group</h3>
          <p className="big-names">{mine.map(nameOf).join(', ')}</p>
          <button className="btn btn-primary btn-xl" onClick={() => setPicked(mine)}>
            Score my group
          </button>
          <p className="hint">
            {mine.length === 1
              ? "The commissioner hasn't put you in a group yet, so you can enter your own score."
              : 'One phone can score the whole group. You can view every other group under Results.'}
          </p>
        </section>,
        [],
        false,
      );
    }
    const groups = event.groups ?? [];
    // Ryder Cup: foursomes come only from the matches (Set up).
    const ryder = settings.unit === 'ryder';
    if (ryder && !event.matchups?.length)
      return frame(
        <section className="who">
          <h3>No matches yet</h3>
          <p className="hint">
            This round’s foursomes come from its matches. The organizer sets them on the tournament page: Set up, then this
            round.
          </p>
        </section>,
        [],
        false,
      );
    if (!anyGroup && !ryder)
      return frame(
        <FoursomeStart
          me={me}
          members={data.members.filter((m) => m.active)}
          taken={new Set(groups.flat())}
          onStart={async (ids) => {
            setPicked(ids);
            try {
              await updateEvent(event.id, { groups: [...groups.filter((g) => !g.some((id) => ids.includes(id))), ids] });
              reload({ quiet: true });
            } catch {
              // offline: score now; the foursome can be set again later
            }
          }}
          onOther={() => setAnyGroup(true)}
        />,
        [],
        false,
      );
    return frame(
      <section className="who">
        <h3>Who are you scoring?</h3>
        <p className="hint">As commissioner you can score any group.</p>
        {(groups.length > 0 || result.matches.length > 0) && (
          <div className="stack">
            {groups.map((g, i) => (
              <button key={`g${i}`} className="option" onClick={() => setPicked(g)}>
                Group {i + 1}
                <span className="option-help">{g.map(nameOf).join(', ')}</span>
              </button>
            ))}
            {result.matches.map((m, i) => (
              <button key={i} className="option" onClick={() => setPicked(m.sides.flat())}>
                {m.names[0]} vs {m.names[1]}
                {m.sides[0].length > 1 && <span className="option-help">{MATCH_FORMATS[m.format].label}</span>}
              </button>
            ))}
          </div>
        )}
        {!ryder && <GroupPicker members={data.members.filter((m) => m.active)} onDone={setPicked} />}
      </section>,
      [],
      false,
    );
  }

  const info = holes[hole - 1];
  // Teammates together: first team's players, then the other team's (Ryder
  // Cup by side, else by side in their match, then team name), keeping the
  // order they were paired in.
  const sidePos = new Map();
  result.matches.forEach((m) => m.sides.forEach((side, s) => side.forEach((id, k) => sidePos.has(id) || sidePos.set(id, [s, k]))));
  const teamList = settings.unit === 'ryder' ? settings.sides : [...new Set(data.members.map((m) => m.team).filter(Boolean))].sort();
  const teamRank = (p) => {
    const t = teamList.indexOf(p.team);
    if (settings.unit === 'ryder' && t >= 0) return t;
    return sidePos.get(p.id)?.[0] ?? (t >= 0 ? t : teamList.length);
  };
  const people = data.members
    .filter((m) => picked.includes(m.id))
    .map((m, i) => ({ m, i }))
    .sort((a, b) => teamRank(a.m) - teamRank(b.m) || (sidePos.get(a.m.id)?.[1] ?? 9) - (sidePos.get(b.m.id)?.[1] ?? 9) || a.i - b.i)
    .map((x) => x.m);
  // Rows to score: one per player, or one per team in one-ball formats.
  const rows = [];
  const seen = new Set();
  // This hole's format when no match covers it (matches not set yet): a
  // one-ball hole (scramble, foursomes) still gets one row per team.
  const holeFormat = isSplit(event.matchFormat)
    ? parseSplit(event.matchFormat, holes.length).find((x) => hole >= x.from && hole <= x.to)?.format
    : event.matchFormat;
  const scrambleTeams = isScramble(settings);
  const oneBall = scrambleTeams || !!MATCH_FORMATS[holeFormat]?.teamBall;
  for (const p of people) {
    if (seen.has(p.id)) continue;
    const m = matchFor(p.id);
    const byTeam = !m && oneBall && p.team ? people.filter((x) => x.team === p.team).map((x) => x.id) : null;
    const side = m?.teamBall ? m.sides.find((sd) => sd.includes(p.id)) : byTeam && byTeam.length > 1 ? byTeam : null;
    const ids = side ?? [p.id];
    ids.forEach((id) => seen.add(id));
    rows.push({
      key: ids.join('+'),
      ids,
      team: !!side,
      name: ids.map((id) => data.members.find((x) => x.id === id)?.name).join(' & '),
      format: m?.teamBall ? MATCH_FORMATS[m.format].short : side ? (scrambleTeams ? 'Scramble' : MATCH_FORMATS[holeFormat]?.short ?? null) : null,
    });
  }
  const rowScore = (row, i) => (wiped[`${row.ids[0]}:${i}`] ? null : cards[row.ids[0]][i] ?? scored[row.ids[0]]?.[i] ?? null);
  // Split rounds change between team and individual rows by hole, so the
  // card and "hole done" use each player's own card.
  const split = isSplit(event.matchFormat);
  const cardRows = split ? people.map((p) => ({ key: p.id, ids: [p.id], name: p.name })) : rows;
  const myScore = (row, i) => cards[row.ids[0]][i];
  const badHoles = discrepancyHoles(disc, people.map((p) => p.id));
  const stablefordGame = settings.scoring === 'stableford';
  // This hole's points (or net score) and the running total for a row.
  const rowTotals = (row) => {
    const id = row.ids[0];
    const card = holes.map((_, i) => rowScore(row, i));
    const st = strokeCard(id);
    const here = card[hole - 1];
    if (stablefordGame) {
      const ptsOf = (i) => holeStableford(settings, card[i], settings.net ? st[i] ?? 0 : 0, holes[i].par);
      const total = card.reduce((t, g, i) => t + (g == null ? 0 : ptsOf(i)), 0);
      return { hole: here == null ? null : ptsOf(hole - 1), total: pointsText(total), unit: 'pts' };
    }
    let toPar = 0;
    let played = 0;
    card.forEach((g, i) => {
      if (g == null) return;
      played++;
      toPar += (settings.net ? g - (st[i] ?? 0) : g) - holes[i].par;
    });
    return {
      hole: settings.net && here != null ? here - (st[hole - 1] ?? 0) : null,
      total: played ? toParText(toPar) : '–',
    };
  };
  const rowOf = (key) => rows.find((r) => r.key === key);
  const pad = scorePad(
    rows.map((r) => r.key),
    (key, v) => setScore(rowOf(key), v),
    { hasScore: (key) => rowScore(rowOf(key), hole - 1) != null, needsMine: (key) => myScore(rowOf(key), hole - 1) == null },
  );
  const changedIds = snap.hole === hole ? Object.keys(snap.mine).filter((id) => (cards[id]?.[hole - 1] ?? null) !== snap.mine[id]) : [];
  // Nothing to undo once a score is back to what it was.
  const canUndo = changedIds.some((id) => (cards[id]?.[hole - 1] ?? null) !== (snap.mine[id] ?? snap.shown[id] ?? null));
  // Put the hole back as it was when I opened it. A score that wasn't there
  // goes out as blank, since what I typed may already have been sent.
  const undo = () => {
    const back = Object.fromEntries(changedIds.map((id) => [id, snap.mine[id] ?? snap.shown[id]]));
    changedIds.forEach((id) => dirty.current.add(id));
    setWiped((w) => {
      const next = { ...w };
      for (const id of changedIds) {
        if (back[id] == null) next[`${id}:${hole - 1}`] = true;
        else delete next[`${id}:${hole - 1}`];
      }
      return next;
    });
    setCards((c) => {
      const next = { ...c };
      for (const id of changedIds) next[id] = c[id].map((g, i) => (i === hole - 1 ? back[id] : g));
      return next;
    });
    pad.reset();
    setSending('unsaved');
    setNote('');
  };
  const missing = rows.filter((r) => rowScore(r, hole - 1) == null);
  const holeHasScore = rows.some((r) => rowScore(r, hole - 1) != null);
  // Clear this hole for the whole group, on every phone (a score typed on
  // the wrong hole). Needs signal.
  const clearThisHole = async () => {
    const ids = rows.flatMap((r) => r.ids).filter((id) => canScore(event, me, id));
    if (!ids.length) return;
    if (!confirm(`Clear hole ${hole} for this group? Every score on hole ${hole} is removed, on every phone.`)) return;
    pad.close();
    const h = hole - 1;
    try {
      await clearHole(event.id, ids, hole);
    } catch (e) {
      return setNote(e.offline ? 'No signal. Try Clear hole again when you have signal.' : `Couldn’t clear: ${e.message}`);
    }
    setCards((c) => {
      const next = { ...c };
      for (const id of ids) next[id] = c[id].map((g, i) => (i === h ? null : g));
      return next;
    });
    setWiped((w) => ({ ...w, ...Object.fromEntries(ids.map((id) => [`${id}:${h}`, true])) }));
    for (const id of ids) if (lastSent.current[id]) lastSent.current[id][h] = null;
    setNote(`Hole ${hole} cleared`);
    reload({ quiet: true });
  };
  const goHole = (h) => {
    setHole(h);
    if (sending !== 'refused') setNote('');
  };
  const save = () => {
    flush(); // kept on this phone first, so there's no waiting on signal here
    if (missing.length) {
      pad.focus(missing[0].key);
      return setNote(`${missing.map((r) => r.name).join(', ')} still ${missing.length === 1 ? 'needs' : 'need'} a score on hole ${hole}.`);
    }
    if (hole < holes.length) goHole(hole + 1);
    else setView('card');
  };
  const retry = () => {
    refusedIds.current.forEach((id) => dirty.current.add(id));
    setNote('');
    flush();
  };

  const menu = [
    // Players score only their own foursome; commissioners can switch.
    isAdmin && {
      label: 'Change group',
      onClick: async () => {
        await flush();
        setViewState('score');
        setMoneySeen(false);
        setPicked([]);
      },
    },
    view === 'score' && holeHasScore && { label: `Clear hole ${hole}`, danger: true, onClick: clearThisHole },
  ];
  const waiting = pendingScoreCount() > 0;
  const status =
    sending === 'refused' ? (
      <StatusChip tone="bad">Not saved</StatusChip>
    ) : sending === 'unsaved' ? (
      <StatusChip>Unsaved</StatusChip>
    ) : sending === 'saving' ? (
      <StatusChip>Saving…</StatusChip>
    ) : waiting ? (
      <StatusChip>On this phone</StatusChip>
    ) : holeHasScore ? (
      <StatusChip tone="good">Saved</StatusChip>
    ) : null;
  const active = rowOf(pad.activeKey);
  const activeScore = active ? rowScore(active, hole - 1) : null;
  const toAgree = active && activeScore != null && myScore(active, hole - 1) == null;

  // Side games can include anyone playing this round, not just my foursome.
  const money = () => {
    const field = roundField(event, data.members, scored, picked);
    const asPlayer = (p) => ({ id: p.id, name: p.name, index: indexes?.[p.id] ?? p.index ?? 0, userId: p.userId ?? null });
    const scores = Object.fromEntries(field.map((p) => [p.id, merged(p.id)]));
    return (
      <>
        <FoursomeGames
          event={event}
          players={people.map(asPlayer)}
          field={field.map(asPlayer)}
          scores={scores}
          indexes={indexes ?? {}}
          handicap={settings.handicap ?? {}}
          stableford={stablefordGame ? settings.stableford : null}
          meId={myUserId}
        />
        <SideGamesBoard event={event} members={data.members} scores={{ ...scored, ...scores }} indexes={indexes ?? {}} handicap={settings.handicap} stableford={stablefordGame ? settings.stableford : null} meId={me?.id} />
      </>
    );
  };

  return frame(
    <>
      {view === 'board' && <LiveBoard data={data} event={event} me={me} mine={Object.fromEntries(picked.map((id) => [id, merged(id)]))} />}
      {moneySeen && <div hidden={view !== 'money'}>{money()}</div>}
      {view === 'card' && (
        <RoundReview
          event={event}
          holes={holes}
          rows={cardRows}
          cardOf={(row) => holes.map((_, i) => rowScore(row, i))}
          strokesOf={(row) => strokeCard(row.ids[0])}
          net={settings.net}
          pointsOf={stablefordGame ? (g, strokes, par) => holeStableford(settings, g, strokes, par) : null}
          badHoles={badHoles}
          matches={live.matches.filter((m) => m.sides.flat().some((id) => picked.includes(id)))}
          submitted={submitted}
          problem={sending === 'refused' ? note || 'Some scores weren’t saved.' : ''}
          waiting={waiting}
          onHole={(h) => {
            goHole(h);
            setView('score');
          }}
          onResults={onResults}
          onSubmit={async () => {
            await flush();
            if (!refusedIds.current.length) setSubmitted(true);
          }}
        />
      )}
      {view === 'score' && (
        <>
          {badHoles.length > 0 && (
            <button className="card warn-box disc-banner" onClick={() => goHole(badHoles[0] + 1)}>
              Scores don’t match on hole{badHoles.length === 1 ? '' : 's'} {badHoles.map((h) => h + 1).join(', ')}. Tap to check.
            </button>
          )}
          <HoleHead hole={hole} count={holes.length} info={info} tee={event.course.tee.name} course={event.course.name} onGo={goHole} />
          <HoleStrip
            count={holes.length}
            hole={hole}
            done={(i) => cardRows.every((r) => rowScore(r, i) != null)}
            bad={(i) => badHoles.includes(i)}
            onGo={goHole}
          />
          <ScoreHead
            name={rows.some((r) => r.team) ? 'Team' : 'Player'}
            second={stablefordGame ? 'Points' : settings.net ? 'Net' : ''}
            note={`Round = ${stablefordGame ? 'points so far' : settings.net ? 'net to par' : 'gross to par'}`}
          />
          {rows.map((row) => {
            const id = row.ids[0];
            const s = rowScore(row, hole - 1);
            const toConfirm = myScore(row, hole - 1) == null && s != null; // someone else entered it
            const conflict = disc[id]?.[hole - 1];
            const t = rowTotals(row);
            const on = row.key === pad.activeKey;
            return (
              <ScoreLine
                key={row.key}
                name={row.name}
                meta={row.team ? `${row.format} team score` : result.players[id] ? `Playing ${result.players[id].playing}` : null}
                active={on}
                conflict={!!conflict}
                box={
                  <ScoreBox
                    value={s}
                    strokes={settings.net ? strokesFor(id) : 0}
                    active={on}
                    unconfirmed={toConfirm}
                    label={toConfirm ? `${row.name}, entered by another scorekeeper` : row.name}
                    onClick={() => pad.focus(row.key)}
                  />
                }
                net={t.hole ?? (stablefordGame || settings.net ? '–' : '')}
                total={t.total}
                totalNote={t.unit}
              >
                {conflict && (
                  <div className="conflict-note">
                    <span>Scores don’t match: {conflict.map((c) => `${scorerName(c.scorerId)} ${c.value}`).join(' · ')}</span>
                    <span className="conflict-fix">
                      {[...new Set(conflict.map((c) => c.value))].map((v) => (
                        <button key={v} className="btn btn-small outline btn-ghost" onClick={() => setScore(row, v)}>
                          Use {v}
                        </button>
                      ))}
                    </span>
                  </div>
                )}
              </ScoreLine>
            );
          })}
          {rows.some((r) => myScore(r, hole - 1) == null && rowScore(r, hole - 1) != null) && (
            <p className="hint">Dashed scores came from another scorekeeper. Tap one to agree or change it.</p>
          )}
          {myMatches.map((m, i) => (
            <MatchCard key={i} names={m.names} status={m.status} label={matchLabel(m)} compact />
          ))}
          <ScorePad
            pad={pad}
            name={active?.name}
            hole={hole}
            par={holes[hole - 1].par}
            value={toAgree ? null : activeScore}
            status={status}
            note={
              note ? (
                <p className={`pad-note ${sending === 'refused' ? 'bad' : ''}`} role="alert">
                  {note}
                  {sending === 'refused' && (
                    <button className="link" onClick={retry}>
                      Try again
                    </button>
                  )}
                </p>
              ) : toAgree ? (
                <p className="pad-note">Another scorekeeper has {activeScore}. Tap {activeScore} to agree, or enter yours.</p>
              ) : waiting && !sending ? (
                <p className="pad-note">Will send when you have signal.</p>
              ) : null
            }
            canUndo={canUndo}
            onUndo={undo}
            saveLabel={hole === holes.length && !missing.length ? 'Review card' : missing.length || changedIds.length ? 'Save hole' : 'Next hole'}
            onSave={save}
          />
        </>
      )}
    </>,
    menu,
  );
}

const noReload = () => {}; // LeagueScore already refreshes every 20 s

// Everyone's standing without leaving score entry, with this phone's scores
// in it before they're even sent (mine: { memberId: card }). Tournaments show
// the whole tournament; leagues and Ryder Cups this round (a Ryder Cup's
// points include every round).
function LiveBoard({ data, event, me, mine }) {
  const key = JSON.stringify(mine);
  const now = useMemo(
    () => ({ ...data, scores: { ...data.scores, [event.id]: { ...data.scores[event.id], ...JSON.parse(key) } } }),
    [data, event.id, key],
  );
  const computed = useLeagueComputed(now);
  const { settings } = computed;
  return (
    <div className="score-board">
      {settings.kind === 'tournament' && settings.unit !== 'ryder' ? (
        <TournamentBoard computed={computed} data={now} reload={noReload} meId={me?.id} />
      ) : (
        <RoundBoard
          settings={settings}
          result={computed.results[event.id]}
          members={now.members}
          holes={event.course.holes}
          live={event.status !== 'final'}
          reload={noReload}
          standings={computed.standings}
          event={event}
          meId={me?.id}
          indexes={computed.indexes}
        />
      )}
    </div>
  );
}

// Commissioner playing in a round with no foursome for them yet: pick the
// foursome (you're already in it). Saved as a group so everyone in it opens
// straight onto this card and can score it.
function FoursomeStart({ me, members, taken, onStart, onOther }) {
  const [sel, setSel] = useState([me.id]);
  const [busy, setBusy] = useState(false);
  const toggle = (id) => {
    if (id === me.id) return;
    setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : s.length < 8 ? [...s, id] : s));
  };
  const open = members.filter((m) => m.id === me.id || !taken.has(m.id));
  return (
    <section className="who">
      <h3>Who’s in your foursome?</h3>
      <p className="hint">You’re in. Tap the players in your group (up to 8). They’ll open straight onto this card on their phones too.</p>
      <div className="chips">
        {open.map((m) => (
          <button key={m.id} className={`chip big ${sel.includes(m.id) ? 'on' : ''}`} onClick={() => toggle(m.id)} disabled={m.id === me.id}>
            {m.name}
            {m.id === me.id ? ' (you)' : ''}
          </button>
        ))}
      </div>
      <button
        className="btn btn-primary btn-xl"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          await onStart(sel);
        }}
      >
        Start scoring{sel.length > 1 ? ` · ${sel.length} players` : ' my card'}
      </button>
      <button className="btn btn-ghost full" onClick={onOther}>
        Score a different group
      </button>
    </section>
  );
}

function GroupPicker({ members, onDone }) {
  const [sel, setSel] = useState([]);
  const toggle = (id) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  return (
    <>
      <div className="chips">
        {members.map((m) => (
          <button key={m.id} className={`chip big ${sel.includes(m.id) ? 'on' : ''}`} onClick={() => toggle(m.id)}>
            {m.name}
          </button>
        ))}
      </div>
      <button className="btn btn-primary btn-xl" disabled={!sel.length} onClick={() => onDone(sel)}>
        Score {sel.length || ''} player{sel.length === 1 ? '' : 's'}
      </button>
    </>
  );
}
