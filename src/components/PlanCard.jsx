import { useEffect, useState } from 'react';
import { buy, canBuyHere, loadPlan, paysInBrowser, takeAway, takeCheckoutResult } from '../lib/billing.js';
import { LIMITS, LEAGUE_TIERS, TOURNAMENT_TIERS, billingTestMode, boughtTier, leagueTrialProblem, planTerms, playedRounds, plansLive, tierToBuy, upgradeCents } from '../lib/plans.js';

// What a plan looks like before paying, kept through the trip to Stripe so
// the card can tell when the webhook's purchase has arrived.
const planSig = (p) => JSON.stringify([boughtTier(p), p?.spentCents ?? 0, p?.extraRounds ?? 0, !!p?.club]);
const beforeKey = (id) => `scribble:plan-before:${id}`;

const money = (cents) => `$${(cents / 100).toFixed(2).replace(/\.00$/, '')}`;
const sizeText = (t) => (t.maxPlayers == null ? 'any size' : `up to ${t.maxPlayers} players`);
// Button text: "Get up to 40 players", "Upgrade to 60 players", "Upgrade to any size".
const offer = (verb, t) => (verb === 'Upgrade' ? `Upgrade to ${t.maxPlayers == null ? 'any size' : `${t.maxPlayers} players`}` : `${verb} ${sizeText(t)}`);

// The organizer's plan for this league / tournament: what's paid, what the
// field needs, and buttons to pay on Stripe's checkout page. Shown only
// while plans are live (or billing test mode on this phone).
export default function PlanCard({ data, reload }) {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const plan = data.plan;
  const kind = data.league.settings?.kind === 'tournament' ? 'tournament' : 'league';

  // Back from Stripe: the webhook records the payment a moment later, so
  // check a few times until the plan changes. 'away' = the phone app sent
  // them to pay in the browser and they've come back (paid or not).
  function watch(mode) {
    setNote(mode === 'done' ? 'Payment received. Updating your plan…' : 'Checking for your payment…');
    let before = null;
    try {
      before = sessionStorage.getItem(beforeKey(data.league.id));
      sessionStorage.removeItem(beforeKey(data.league.id));
    } catch {
      // no saved plan: compare with what loaded
    }
    before ??= planSig(data.plan);
    let tries = 0;
    let live = true;
    const tick = async () => {
      tries++;
      const p = await loadPlan(data.league.id);
      if (!live) return;
      if (p && planSig(p) !== before) {
        setNote('Payment received. Your plan is updated. Thank you!');
        reload({ quiet: true });
      } else if (tries < 10) setTimeout(tick, 2000);
      else
        setNote(
          mode === 'done'
            ? 'Payment received. It can take a minute to show here; pull to refresh or reopen the page.'
            : 'No payment has come through yet. If you just paid, it can take a minute: reopen this page to check.',
        );
    };
    setTimeout(tick, 300);
    return () => {
      live = false;
    };
  }

  useEffect(() => {
    const result = takeCheckoutResult(data.league.id);
    if (result === 'cancel') return setNote('Payment cancelled. Nothing was charged.');
    if (result === 'done') return watch('done');
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on return from Stripe
  }, []);

  // Phone app: paying happens in the browser, so look again when the app
  // comes back to the front.
  useEffect(() => {
    if (!paysInBrowser()) return undefined;
    let stop = null;
    const onShow = () => {
      if (document.visibilityState !== 'visible' || !takeAway(data.league.id)) return;
      setBusy('');
      stop?.();
      stop = watch('away');
    };
    document.addEventListener('visibilitychange', onShow);
    return () => {
      document.removeEventListener('visibilitychange', onShow);
      stop?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the league stays the same
  }, [data.league.id]);

  // iPhone outside the US App Store: no Buy (Apple allows the link out only there).
  if (!plansLive() || !canBuyHere()) return null;

  const players = plan?.players ?? data.members.length;
  const club = !!plan?.club;
  const paidTier = boughtTier(plan);
  const tiers = kind === 'tournament' ? TOURNAMENT_TIERS : LEAGUE_TIERS;
  const paid = tiers.find((t) => t.key === paidTier);
  const need = tierToBuy({ kind, players, paidTier, firstFree: !!plan?.firstFree, club });
  // Room to grow: bigger tiers, even when the field fits today (never one too small).
  const bigger = tiers.filter((t) => t.cents > Math.max(paid?.cents ?? 0, need?.cents ?? 0));
  const used = playedRounds(data.events, data.scores);
  // A league over the free size with no plan: its first 3 rounds are free.
  const overFree = kind === 'league' && !club && !paid && players > LEAGUE_TIERS[0].maxPlayers;
  const trialLeft = overFree && plan?.trial ? plan.trialLeft ?? 0 : 0;
  const trialOver = overFree ? leagueTrialProblem({ players, rounds: data.events.length, plan }) : null;
  const cap = LIMITS.leagueRounds + (plan?.extraRounds ?? 0);

  async function go(product, tier) {
    setBusy(`${product}:${tier}`);
    setError('');
    try {
      sessionStorage.setItem(beforeKey(data.league.id), planSig(plan));
    } catch {
      // fine: the note just waits for a change
    }
    try {
      await buy({ product, tier, leagueId: data.league.id });
      // Phone app: the browser opened on top; this page stays as it was.
      if (paysInBrowser()) {
        setBusy('');
        setNote('Finish paying in your browser, then come back to Scribble. Your plan updates here.');
      }
    } catch (e) {
      setError(e.message);
      setBusy('');
    }
  }

  const status = plan?.free
    ? 'Free for life: every size, every round.'
    : club
    ? 'Club plan: every size, every round.'
    : kind === 'tournament' && plan?.firstFree
      ? 'Your first tournament is free, up to 144 players.'
      : paid
        ? `Paid: ${sizeText(paid)}.`
        : overFree
          ? trialOver
            ? 'Pick a plan to add more rounds.'
            : `Free trial: ${trialLeft} free round${trialLeft === 1 ? '' : 's'} left, any number of players.`
          : `Free: ${sizeText(tiers[0])}.`;

  return (
    <section className="card plan-card">
      <h3>Plan</h3>
      {billingTestMode() && <p className="plan-test">Test mode on this phone: Stripe test card only (4242 4242 4242 4242).</p>}
      {!plan && <p className="hint">Plans aren’t set up in the database yet.</p>}
      <p>
        <strong>{status}</strong>
      </p>
      <p className="muted small">
        {players} player{players === 1 ? '' : 's'}
        {kind === 'league' && !club ? ` · ${overFree ? `${used} round${used === 1 ? '' : 's'}` : `${used} of ${cap} rounds`} played this season` : ''}
      </p>
      {kind === 'tournament' && (plan?.edition ?? 1) > 1 && data.season && !club && (
        <p className="muted small">Annual: each year is its own plan. This plan is for {data.season.name}.</p>
      )}
      {trialOver && <p className="plan-note">{trialOver}</p>}
      {kind === 'league' && plan && !club && !paid && !overFree && (
        <p className="muted small">
          Growing past {LEAGUE_TIERS[0].maxPlayers}? {(plan.edition ?? 1) > 1 ? 'A bigger league needs a plan.' : `The first ${LIMITS.leagueTrialRounds} rounds are free at any size.`}
        </p>
      )}
      {need && (paid || kind === 'tournament') && (
        <p className="plan-over">{players} players is more than this plan covers. New players can’t be added until it’s upgraded.</p>
      )}
      {note && <p className="plan-note">{note}</p>}
      {plan && !club && !(kind === 'tournament' && plan.firstFree) && (
        <div className="plan-buy">
          {need && (
            <button className="btn btn-primary full" disabled={!!busy} onClick={() => go(kind, need.key)}>
              {busy === `${kind}:${need.key}` ? 'Opening checkout…' : `${offer(paid ? 'Upgrade' : 'Get', need)} · ${money(upgradeCents(need.cents, plan.spentCents))}`}
            </button>
          )}
          {bigger.map((t) => (
              <button key={t.key} className="btn btn-ghost outline full" disabled={!!busy} onClick={() => go(kind, t.key)}>
                {busy === `${kind}:${t.key}` ? 'Opening checkout…' : `${offer(need ? 'Or' : paid ? 'Upgrade' : 'Get', t)} · ${money(upgradeCents(t.cents, plan.spentCents))}`}
              </button>
            ))}
          {kind === 'league' && (paid || (!overFree && used >= cap - 3)) && (
            <div className="row2">
              <button className="btn btn-ghost outline" disabled={!!busy} onClick={() => go('rounds', 'one')}>
                {busy === 'rounds:one' ? 'Opening…' : '+1 round · $10'}
              </button>
              <button className="btn btn-ghost outline" disabled={!!busy} onClick={() => go('rounds', 'ten')}>
                {busy === 'rounds:ten' ? 'Opening…' : '+10 rounds · $49'}
              </button>
            </div>
          )}
          <h4 className="plan-terms-head">What you get</h4>
          <dl className="plan-terms">
            {planTerms(kind, { start: plan.seasonStart ?? data.season?.startedAt ?? data.league.createdAt }).map(([what, text]) => (
              <div key={what}>
                <dt>{what}</dt>
                <dd>{text}</dd>
              </div>
            ))}
          </dl>
          <p className="hint">
            Paid on Stripe’s secure checkout
            {paysInBrowser() ? ' at scribblegolfclub.com (opens your browser)' : ''}, plus sales tax where it applies. Players never pay. Running a club? The
            club plan in Settings covers every league and tournament you organize.
          </p>
        </div>
      )}
      {error && <p className="search-error">{error}</p>}
    </section>
  );
}
