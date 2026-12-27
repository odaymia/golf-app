import { useEffect } from 'react';
import { roundPlayed } from '../lib/adEvents.js';

// iPhone app: report a scored round I play in, once (lib/adEvents.js).
export function useCasualRoundPlayed(round, userId) {
  useEffect(() => {
    const me = round?.players.find((p) => p.userId && p.userId === userId);
    if (me) roundPlayed({ kind: 'casual', id: round.id, userId, card: round.scores[me.id], when: round.createdAt, final: round.status === 'final' });
  }, [round, userId]);
}

// me: my league_members row; spectators and organizers who aren't playing
// aren't in data.members.
export function useLeagueRoundPlayed(data, event, me) {
  useEffect(() => {
    if (!event || !me || !data.members.some((m) => m.id === me.id)) return;
    roundPlayed({
      kind: data.league.settings?.kind === 'tournament' ? 'tournament' : 'league',
      id: event.id,
      userId: me.userId,
      card: data.scores[event.id]?.[me.id],
      when: event.date,
      final: event.status === 'final',
    });
  }, [data, event, me]);
}
