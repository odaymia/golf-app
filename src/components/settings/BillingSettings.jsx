import { useEffect, useState } from 'react';
import { buy, canBuyHere, clubPlan, myFreeAccess, myPurchases, openBillingPortal, paysInBrowser, takeAway, takeCheckoutResult } from '../../lib/billing.js';
import { PRICES, billingTestMode } from '../../lib/plans.js';

const money = (cents) => `$${(cents / 100).toFixed(2).replace(/\.00$/, '')}`;
const day = (iso) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
const WHAT = {
  tournament: 'Tournament plan',
  league: 'League season',
  rounds: 'Extra rounds',
  club: 'Club plan',
};

// Settings -> Plan & billing: the club plan (a yearly subscription covering
// every league and tournament you organize), Stripe's portal for receipts,
// card and cancelling, and what you've bought.
export default function BillingSettings() {
  const [list, setList] = useState(null);
  const [free, setFree] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [note, setNote] = useState(() => {
    const r = takeCheckoutResult(null);
    return r === 'done' ? 'Payment received. It can take a moment to show here.' : r === 'cancel' ? 'Checkout cancelled. Nothing was charged.' : '';
  });

  useEffect(() => {
    Promise.all([myPurchases(), myFreeAccess()]).then(([p, f]) => {
      setFree(f);
      setList(p);
    });
  }, []);

  // Phone app: the club plan and Stripe's portal open in the browser, so
  // read purchases again (a few times, for the webhook) on coming back.
  useEffect(() => {
    if (!paysInBrowser()) return undefined;
    let timer = null;
    const onShow = () => {
      if (document.visibilityState !== 'visible' || !takeAway(null)) return;
      setBusy('');
      setNote('Checking for changes…');
      let tries = 0;
      const tick = async () => {
        tries++;
        setList(await myPurchases());
        if (tries < 5) timer = setTimeout(tick, 3000);
        else setNote('');
      };
      clearTimeout(timer);
      tick();
    };
    document.addEventListener('visibilitychange', onShow);
    return () => {
      document.removeEventListener('visibilitychange', onShow);
      clearTimeout(timer);
    };
  }, []);

  const club = list ? clubPlan(list) : null;

  async function run(key, fn) {
    setBusy(key);
    setError('');
    try {
      await fn();
      if (paysInBrowser()) {
        setBusy('');
        setNote('Finish in your browser, then come back to Scribble. This page updates.');
      }
    } catch (e) {
      setError(e.message);
      setBusy('');
    }
  }

  return (
    <>
      {billingTestMode() && <p className="plan-test">Test mode on this phone: Stripe test card only (4242 4242 4242 4242).</p>}
      {note && <p className="plan-note">{note}</p>}
      {free && (
        <section className="card plan-card">
          <h3>Free for life</h3>
          <p>Scribble is on us. Every league and tournament you organize is covered, any size, any number of rounds.</p>
        </section>
      )}
      {(!free || club) && canBuyHere() && <section className="card plan-card">
        <h3>Club plan</h3>
        {list === null && <p className="muted">Loading…</p>}
        {list && club && (
          <>
            <p>
              <strong>Active{club.founding ? ' (founding price)' : ''}.</strong> Every league and tournament you organize, any size, any number of rounds.
            </p>
            <p className="muted small">
              {club.endsAt ? (club.renews ? `Renews ${day(club.endsAt)}.` : `Renewal is off. Ends ${day(club.endsAt)}.`) : ''}
              {club.status === 'past_due' ? ' Payment failed: update your card.' : ''}
            </p>
            <button className="btn btn-ghost outline full" disabled={!!busy} onClick={() => run('portal', openBillingPortal)}>
              {busy === 'portal' ? 'Opening…' : 'Manage plan or renewal'}
            </button>
          </>
        )}
        {list && !club && (
          <>
            <p>Every league and tournament you organize, any size, for one yearly price.</p>
            <p className="muted small">
              {money(PRICES.clubYear)} a year. Founding price {money(PRICES.clubFoundingYear)} a year for the first 50 clubs. Plus sales tax where it applies. Paid for a full year: no cancelling or refunds during the year. Renews every year until you turn renewal off.
            </p>
            <button className="btn btn-primary full" disabled={!!busy} onClick={() => run('club', () => buy({ product: 'club' }))}>
              {busy === 'club' ? 'Opening checkout…' : 'Get the club plan'}
            </button>
          </>
        )}
      </section>}

      {list?.length > 0 && (
        <section className="card">
          <h3>What you’ve bought</h3>
          <ul className="plan-list">
            {list.map((p) => (
              <li key={p.id}>
                <span>
                  {WHAT[p.product] ?? p.product}
                  {p.product === 'rounds' ? ` (${p.rounds})` : ''}
                  <em className="muted small"> · {day(p.created_at)}</em>
                </span>
                <span>
                  {money(p.amount_cents)}
                  {p.status === 'refunded' ? ' · refunded' : p.status === 'canceled' ? ' · ended' : ''}
                </span>
              </li>
            ))}
          </ul>
          {canBuyHere() && (
            <button className="btn btn-ghost outline full" disabled={!!busy} onClick={() => run('portal2', openBillingPortal)}>
              {busy === 'portal2' ? 'Opening…' : 'Receipts and card'}
            </button>
          )}
        </section>
      )}
      {error && <p className="search-error center">{error}</p>}
      <p className="hint center">Payments are handled by Stripe. Scribble never sees your card. Players never pay to play.</p>
    </>
  );
}
