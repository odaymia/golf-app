import { useEffect } from 'react';
import { lockScreenBoard, syncLiveLeaderboard } from '../lib/liveActivity.js';

// While a league/tournament round you're playing in is open in the iPhone
// app, keep its lock-screen leaderboard up to date (every time the round's
// scores change: your own entries and the 20 s refresh). A final round
// shows its final board, then the card goes away. Stroke and Stableford
// boards only (match play has no position board).
export function useLiveLeaderboard(data, event, computed, me) {
  const result = event ? computed.results[event.id] : null;
  const settings = computed.settings;
  const playing = !!me && data.members.some((m) => m.id === me.id);
  useEffect(() => {
    if (!event || !result || !playing || settings.scoring === 'match') return;
    const board = lockScreenBoard(result.board, [me.id], { stableford: settings.scoring === 'stableford' });
    if (!board) return;
    syncLiveLeaderboard({
      key: event.id,
      title: data.league.name,
      subtitle: [event.name, event.course?.name].filter(Boolean).join(' · '),
      board,
      status: event.status === 'final' ? 'Final' : 'Live',
    });
  }, [event, result, playing, settings.scoring, me?.id, data.league.name]);
}
