import { useEffect, useState } from 'react';
import { loadPastFees } from '../../lib/leagueApi.js';
import { feeRows, feeStatusText, feeTotals, leagueFeeCents, sortFeeRows } from '../../lib/league/fees.js';
import { formatMoney } from '../../lib/games/money.js';
import { Disclosure } from '../ui.jsx';

// A finished season's fee tracker, read-only (commissioners only:
// league_season_fees, kept when the season ended).
export default function PastFees({ data, season }) {
  const [entries, setEntries] = useState(null);
  useEffect(() => {
    let live = true;
    loadPastFees(data.league.id).then((all) => live && setEntries(all[season.id] ?? {}));
    return () => {
      live = false;
    };
  }, [data.league.id, season.id]);
  if (!entries) return null;
  const rows = sortFeeRows(feeRows(data.members, entries, leagueFeeCents(data.league.settings)));
  const totals = feeTotals(rows);
  if (totals.count === 0 && !rows.some((r) => r.paidCents > 0)) return null;
  return (
    <Disclosure
      className="fees"
      title="League fees"
      sub={`${season.name} · only organizers see this`}
      value={`${formatMoney(totals.collectedCents)} of ${formatMoney(totals.dueCents)}`}
    >
      <ul className="ssn-fees">
        {rows.map((r) => (
          <li key={r.memberId}>
            <span>{r.name}</span>
            <em>{feeStatusText(r)}</em>
          </li>
        ))}
      </ul>
    </Disclosure>
  );
}
