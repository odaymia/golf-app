import { useCallback, useEffect, useState } from 'react';
import Dropdown from './Dropdown.jsx';
import { formatMoney } from '../lib/games/money.js';
import { owedToMe } from '../lib/lifetime.js';
import { parsePaid, tabSummary, tabText, towardMe } from '../lib/tab.js';
import { addToTab, loadTab, markPaid, sourcesAdded, tabChanged, undoPaid } from '../lib/moneyTab.js';
import { Icon } from './ui.jsx';

// My running tabs (lib/tab.js), refreshed when one changes anywhere.
export function useTabs(me) {
  const [entries, setEntries] = useState(null);
  const [error, setError] = useState('');
  const reload = useCallback(() => {
    if (!me) return;
    loadTab(me)
      .then((rows) => {
        setEntries(rows);
        setError('');
      })
      .catch((e) => {
        setError(e.message);
        setEntries((x) => x ?? []);
      });
  }, [me]);
  useEffect(() => {
    reload();
    window.addEventListener('scribble:tab-changed', reload);
    return () => window.removeEventListener('scribble:tab-changed', reload);
  }, [reload]);
  return { entries, tabs: entries ? tabSummary(entries, me) : null, error, reload };
}

const day = (iso) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: '2-digit' });

// Home: "Running tabs" dropdown. Tap a friend for the history and, when they
// owe you, Mark paid (all or part). Only the person getting paid marks it.
export default function RunningTabs({ me, myName }) {
  const { tabs, error, reload } = useTabs(me);
  const [open, setOpen] = useState(null);
  if (!tabs?.length) return null; // nothing yet (or not set up): stay out of the way
  const owedToMe = tabs.reduce((s, t) => s + Math.max(0, t.cents), 0);
  return (
    <Dropdown id="tabs" title="Running tabs" count={tabs.filter((t) => t.cents !== 0).length}>
      {error && <p className="hg-empty">{error}</p>}
      {owedToMe > 0 && <p className="hg-empty">Owed to you: {formatMoney(owedToMe)}</p>}
      {tabs.map((t) => (
        <div key={t.userId} className="tab-item">
          <button className="hg-item" onClick={() => setOpen(open === t.userId ? null : t.userId)} aria-expanded={open === t.userId}>
            <span className="hg-item-text">
              <strong>{t.name}</strong>
              <span>
                {t.entries.filter((e) => e.kind === 'round').length} rounds · last {day(t.entries[0].created_at)}
              </span>
            </span>
            <span className={`tab-amount ${t.cents > 0 ? 'plus' : t.cents < 0 ? 'minus' : ''}`}>
              {t.cents === 0 ? 'Square' : formatMoney(t.cents, { signed: true })}
            </span>
          </button>
          {open === t.userId && <TabDetail tab={t} me={me} myName={myName} onChanged={reload} />}
        </div>
      ))}
    </Dropdown>
  );
}

// "Got paid $__": all or part of what this friend owes me.
function GotPaid({ tab, myName, onChanged }) {
  const [amount, setAmount] = useState(() => (tab.cents / 100).toFixed(2).replace(/\.00$/, ''));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const first = tab.name.split(' ')[0];

  async function pay() {
    const cents = parsePaid(amount, tab.cents);
    if (cents == null) return setMsg(`Enter an amount up to ${formatMoney(tab.cents)}.`);
    if (!confirm(`Mark ${formatMoney(cents)} from ${first} as paid?`)) return;
    setBusy(true);
    setMsg('');
    try {
      await markPaid(tab.userId, cents, tab.name, myName);
      tabChanged();
      onChanged?.();
    } catch (e) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="tab-pay">
        <label className="field">
          <span>Got paid</span>
          <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label={`Amount ${first} paid`} />
        </label>
        <button className="btn btn-primary" disabled={busy} onClick={pay}>
          {busy ? 'Saving…' : 'Mark paid'}
        </button>
      </div>
      {msg && <p className="search-error">{msg}</p>}
    </>
  );
}

function TabDetail({ tab, me, myName, onChanged }) {
  const [msg, setMsg] = useState('');
  const first = tab.name.split(' ')[0];

  async function undo(id) {
    if (!confirm('Take back this payment? It goes back on the tab.')) return;
    try {
      await undoPaid(id);
      tabChanged();
      onChanged();
    } catch (e) {
      setMsg(e.message);
    }
  }

  return (
    <div className="tab-detail">
      <p className="tab-headline">{tabText(tab, formatMoney)}</p>
      {tab.cents > 0 && <GotPaid key={tab.cents} tab={tab} myName={myName} onChanged={onChanged} />}
      {tab.cents < 0 && <p className="hint">When you pay {first}, {first} marks it paid here.</p>}
      {msg && <p className="search-error">{msg}</p>}
      <ul className="tab-history">
        {tab.entries.map((e) => {
          const v = towardMe(e, me);
          return (
            <li key={e.id}>
              <span className="grow">
                <strong>{e.kind === 'paid' ? (e.to_user === me ? `${first} paid you` : `You paid ${first}`) : e.label || 'Round'}</strong>
                {e.kind === 'paid' && <span className="muted small"> · {day(e.created_at)}</span>}
                {e.kind === 'paid' && e.to_user === me && (
                  <button className="link small-link" onClick={() => undo(e.id)}>
                    Undo
                  </button>
                )}
              </span>
              <span className={v > 0 ? 'plus' : 'minus'}>{formatMoney(v, { signed: true })}</span>
            </li>
          );
        })}
      </ul>
      <p className="hint">Scribble keeps the tab; you pay each other however you like.</p>
    </div>
  );
}

// Settle screens: "Add to running tab" for a round (or each side-games set).
// items: [{ source, label, rows }] (rows from tabRows; null = someone has no
// account, so it can't go on a tab). me: my account; shows my new totals.
// early: the round ended before every hole was scored, so ask first (a round
// goes on once, and later score changes don't move the tab).
// Paid part of it on the spot? I type what each person who owes me paid now;
// the whole round goes on the tab, then that payment, so the rest is left.
export function AddToTab({ items, me, early = false }) {
  const usable = items.filter((x) => x.rows?.length);
  const sourceKey = usable.map((x) => x.source).join('|');
  const [added, setAdded] = useState(null); // Set of sources on the tab
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [paidNow, setPaidNow] = useState({}); // userId -> typed dollars
  const [paying, setPaying] = useState(null); // whose Got paid box is open, once it's on the tab
  const { tabs } = useTabs(me);

  useEffect(() => {
    if (!sourceKey) return;
    sourcesAdded(sourceKey.split('|'))
      .then(setAdded)
      .catch(() => setAdded(new Set()));
  }, [sourceKey]);

  if (!usable.length) return null;
  const todo = usable.filter((x) => !added?.has(x.source));
  const people = new Set(usable.flatMap((x) => x.rows.flatMap((r) => [r.from_user, r.to_user])).filter((id) => id !== me));

  const owed = added ? owedToMe(todo, tabs, me) : [];
  const myName = usable.flatMap((x) => x.rows.flatMap((r) => [r.from_user === me && r.from_name, r.to_user === me && r.to_name])).find(Boolean) || '';
  const typed = (x) => (paidNow[x.userId] ?? '').trim();

  async function add() {
    const payments = owed.filter(typed).map((x) => ({ ...x, paid: Number(typed(x)) === 0 ? 0 : parsePaid(typed(x), x.max) }));
    const bad = payments.find((x) => x.paid == null);
    if (bad) return setMsg(`${bad.name.split(' ')[0]}: enter an amount up to ${formatMoney(bad.max)}, or leave it blank.`);
    if (early && !confirm('Not every hole was scored. Add the money as it stands now? A round goes on the tab once, so scores changed later won’t update it.')) return;
    setBusy(true);
    setMsg('');
    try {
      // Someone else may have added it since this screen opened.
      const already = await sourcesAdded(todo.map((x) => x.source));
      for (const x of todo) if (!already.has(x.source)) await addToTab(x.source, x.label, x.rows);
      setAdded(new Set(usable.map((x) => x.source)));
      try {
        for (const x of payments) if (x.paid) await markPaid(x.userId, x.paid, x.name, myName);
      } catch (e) {
        setMsg(`It’s on the tab, but what you were paid now didn’t save: ${e.message} Use Mark paid below.`);
      }
      tabChanged();
    } catch (e) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card add-tab">
      {added === null ? null : todo.length ? (
        <>
          {owed.length > 0 && (
            <div className="paid-now">
              <p className="paid-now-head">Did anyone pay you already?</p>
              {owed.map((x) => {
                const first = x.name.split(' ')[0];
                const cents = parsePaid(typed(x), x.max) ?? 0;
                return (
                  <label key={x.userId} className="paid-now-row">
                    <span className="grow">
                      <strong>
                        {first} owes you {formatMoney(x.cents)}
                      </strong>
                      <em>{cents === x.cents ? 'All paid, nothing left on the tab' : `${formatMoney(x.cents - cents)} goes on the tab`}</em>
                    </span>
                    <span className="paid-now-box">
                      <span>Paid now</span>
                      <input
                        inputMode="decimal"
                        placeholder="$0"
                        value={paidNow[x.userId] ?? ''}
                        onChange={(e) => setPaidNow((p) => ({ ...p, [x.userId]: e.target.value }))}
                        aria-label={`How much ${first} paid you now`}
                      />
                    </span>
                  </label>
                );
              })}
            </div>
          )}
          <button className="btn btn-ghost outline full" disabled={busy} onClick={add}>
            {busy ? 'Adding…' : '+ Add to running tab'}
          </button>
          <p className="hint">
            Keep a running total with these players across rounds instead of paying every round. Whoever’s owed marks it paid
            when you cash out (Home → Running tabs).
          </p>
        </>
      ) : (
        <>
          <p className="tab-on"><Icon name="check" size={18} /> On the running tab</p>
          {tabs
            ?.filter((t) => people.has(t.userId))
            .map((t) => (
              <div key={t.userId}>
                <p className="hint">
                  Overall: {tabText(t, formatMoney)}
                  {t.cents > 0 && (
                    <button className="link small-link" onClick={() => setPaying(paying === t.userId ? null : t.userId)} aria-expanded={paying === t.userId}>
                      Mark paid
                    </button>
                  )}
                </p>
                {paying === t.userId && t.cents > 0 && <GotPaid key={t.cents} tab={t} myName={myName} onChanged={() => setPaying(null)} />}
              </div>
            ))}
        </>
      )}
      {msg && <p className="search-error">{msg}</p>}
    </section>
  );
}
