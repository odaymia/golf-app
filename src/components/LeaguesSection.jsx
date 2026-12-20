import { useEffect, useState } from 'react';
import { listMyLeagues } from '../lib/leagueApi.js';
import { leagueSettings } from '../lib/league/format.js';

// My leagues and tournaments (null while loading), with their settings.
// enabled = false: given another way (previews), so nothing is fetched.
export function useMyLeagues(enabled = true) {
  const [leagues, setLeagues] = useState(null);
  useEffect(() => {
    if (!enabled) return;
    listMyLeagues()
      .then((list) => setLeagues(list.map((l) => ({ ...l, s: leagueSettings(l.settings) }))))
      .catch(() => setLeagues([]));
  }, [enabled]);
  return leagues;
}
