// Lifetime money between me and one other golfer, from every settle-up we've
// both been in: rounds on the running tab (casual, league, tournament) plus
// finished casual rounds that never went on it. Pure; integer cents.
// A round on the tab counts as it was added, and only once.
import { computeRound } from './games/round.js';
import { towardMe } from './tab.js';

// One finished casual round: + they pay me, - I pay them, null = doesn't count.
export function roundBetween(round, me, them) {
  const ids = (round.players ?? []).map((p) => p.userId);
  if (!ids.includes(me) || !ids.includes(them) || !round.games?.length) return null;
  let computed;
  try {
    computed = computeRound(round);
  } catch {
    return null; // a damaged old round shouldn't hide the rest
  }
  if (round.status !== 'final' && !computed.finished) return null;
  const byId = Object.fromEntries(round.players.map((p) => [p.id, p.userId]));
  return computed.payments.reduce((sum, p) => {
    const [from, to] = [byId[p.from], byId[p.to]];
    return sum + (from === them && to === me ? p.cents : from === me && to === them ? -p.cents : 0);
  }, 0);
}

// entries: my tab entries; rounds: casual rounds on this phone.
// { rounds, won, lost, net, tab }: won = they owed me across rounds, lost = I
// owed them, net = won - lost, tab = still unpaid on the running tab
// (+ they owe me). rounds counts the ones where money went between us.
export function lifetimeBetween(entries, rounds, me, them) {
  const ours = (entries ?? []).filter((e) => (e.from_user === me && e.to_user === them) || (e.from_user === them && e.to_user === me));
  const bySource = new Map();
  for (const e of ours) if (e.kind === 'round') bySource.set(e.source, (bySource.get(e.source) ?? 0) + towardMe(e, me));
  for (const r of rounds ?? []) {
    const source = `casual:${r.id}`;
    if (bySource.has(source)) continue;
    const cents = roundBetween(r, me, them);
    if (cents) bySource.set(source, cents);
  }
  const amounts = [...bySource.values()].filter((c) => c !== 0);
  const won = amounts.reduce((s, c) => s + Math.max(0, c), 0);
  const lost = amounts.reduce((s, c) => s + Math.max(0, -c), 0);
  return { rounds: amounts.length, won, lost, net: won - lost, tab: ours.reduce((s, e) => s + towardMe(e, me), 0) };
}

// Who owes me for what's about to go on the tab, and the most of it they can
// pay now. items: [{ rows }]; tabs: tabSummary. A friend I already owed only
// owes me what's left after that. [{ userId, name, cents, max }]
export function owedToMe(items, tabs, me) {
  const by = new Map();
  for (const r of items.flatMap((x) => x.rows ?? [])) {
    if (r.to_user !== me && r.from_user !== me) continue;
    const [id, name, cents] = r.to_user === me ? [r.from_user, r.from_name, r.cents] : [r.to_user, r.to_name, -r.cents];
    const x = by.get(id) ?? { userId: id, name, cents: 0 };
    x.cents += cents;
    by.set(id, x);
  }
  return [...by.values()]
    .map((x) => ({ ...x, max: Math.min(x.cents, x.cents + (tabs?.find((t) => t.userId === x.userId)?.cents ?? 0)) }))
    .filter((x) => x.cents > 0 && x.max > 0);
}
