import { useEffect, useMemo } from 'react';
import { computeRound } from '../lib/games/round.js';
import { cardFromRows, cardScoreLabel, casualRows, eventRows, pushLeaderboard, syncLiveLeaderboard } from '../lib/liveActivity.js';

// While a league/tournament round you're playing in is open in the iPhone
// app, keep its lock-screen leaderboard up to date (every time the round's
// scores change: your own entries and the 20 s refresh). Every format:
// stroke/Stableford board, match play, Ryder Cup. A final round shows its
// final board, then the card goes away.
export function useLiveLeaderboard(data, event, computed, me) {
  const result = event ? computed.results[event.id] : null;
  const settings = (event && computed.eventSettings?.[event.id]) || computed.settings;
  const playing = !!me && data.members.some((m) => m.id === me.id);
  useEffect(() => {
    if (!event || !result || !playing) return;
    const board = cardFromRows(eventRows(result, settings, data.members), [me.id]);
    if (!board) return;
    syncLiveLeaderboard({
      key: event.id,
      title: data.league.name,
      subtitle: [event.name, event.course?.name].filter(Boolean).join(' · '),
      scoreLabel: cardScoreLabel(settings),
      board,
      status: event.status === 'final' ? 'Final' : 'Live',
    });
  }, [event, result, playing, settings, me?.id, data.league.name, data.members]);
}

// Casual rounds: the card shows everyone's score to par and money so far.
// It runs wherever the round is open (App keeps the round), and a shared
// round also pushes to the other players' phones.
export function useCasualLiveLeaderboard(round, userId) {
  const computed = useMemo(() => {
    try {
      return round ? computeRound(round) : null;
    } catch {
      return null;
    }
  }, [round]);
  useEffect(() => {
    if (!round || !computed) return;
    const rows = casualRows(round, computed);
    if (!rows.length) return;
    const me = round.players.find((p) => p.userId && p.userId === userId) ?? round.players[0];
    const status = round.status === 'final' ? 'Final' : 'Live';
    syncLiveLeaderboard({
      key: `c:${round.id}`,
      title: round.course?.name ?? 'Casual round',
      subtitle: 'Casual round',
      scoreLabel: 'Gross',
      board: cardFromRows(rows, [me?.id]),
      status,
    });
    if (round.shared) pushLeaderboard({ roundId: round.id, rows, status });
  }, [round, computed, userId]);
}
