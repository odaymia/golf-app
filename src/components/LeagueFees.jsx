import { useCallback, useEffect, useState } from 'react';
import { loadFees, saveFee, updateLeague } from '../lib/leagueApi.js';
import { feeEntry, feeRows, feeStatusText, feeTotals, leagueFeeCents, sortFeeRows } from '../lib/league/fees.js';
import { formatMoney } from '../lib/games/money.js';
import { Disclosure, StateNote, StatRow, StatusChip } from './ui.jsx';

const dollars = (cents) => (cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2));
const todayText = () => new Date().toLocaleDateString('en-CA');
const TONES = { paid: 'good', part: 'warn', unpaid: 'bad', none: 'quiet' };
const WORDS = { paid: 'Paid', part: 'Part paid', unpaid: 'Not paid', none: 'No fee' };

// Organizer only: each player's season fee, paid or not. Tracking only;
// Scribble never holds or moves the money. Rows in league_fees (only
// commissioners can read them); the usual fee is settings.fee.
// open: start opened (the desktop console's own section).
export default function LeagueFees({ data, reload, open = false }) {
  const { league, members } = data;
  const [state, setState] = useState({ loading: true, ready: true, entries: {} });
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);
  const [feeText, setFeeText] = useState(league.settings?.fee ?? '');

  const load = useCallback(async () => {
    try {
      const r = await loadFees(league.id);
      setState({ loading: false, ...r });
      setError('');
    } catch (e) {
      setState((s) => ({ ...s, loading: false }));
      setError(e.message);
    }
  }, [league.id]);
  useEffect(() => {
    load();
  }, [load]);

  const usual = leagueFeeCents(league.settings);
  const rows = feeRows(members, state.entries, usual);
  const totals = feeTotals(rows);
  const feeChanged = String(feeText).trim() !== String(league.settings?.fee ?? '').trim();

  async function run(fn) {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const saveUsual = () =>
    run(async () => {
      await updateLeague(league.id, { settings: { ...league.settings, fee: String(feeText).trim() } });
      await reload();
    });
  const saveRow = (memberId, form) =>
    run(async () => {
      await saveFee(league.id, memberId, feeEntry(form));
      setEditing(null);
      await load();
    });

  return (
    <Disclosure
      className="fees-row"
      title="League fees"
      sub="Only organizers see this"
      defaultOpen={open}
      value={state.ready && totals.count ? `${formatMoney(totals.collectedCents)} of ${formatMoney(totals.dueCents)}` : null}
    >
      {!state.ready ? (
        <StateNote title="One-time setup needed">
          Fee tracking needs supabase/league_fees.sql run once in the Supabase SQL Editor.
        </StateNote>
      ) : (
        <div className="fees">
          <p className="hint">Keep track of who has paid. Scribble never holds or moves the money: players pay you directly.</p>
          <div className="fee-usual">
            <label className="field money">
              <span>Season fee per player</span>
              <div className="money-input">
                <span>$</span>
                <input inputMode="decimal" placeholder="0" value={feeText} onChange={(e) => setFeeText(e.target.value)} />
              </div>
            </label>
            {feeChanged && (
              <button className="btn btn-primary" disabled={busy} onClick={saveUsual}>
                Save fee
              </button>
            )}
          </div>
          {totals.count > 0 && (
            <StatRow
              items={[
                { label: 'Collected', value: formatMoney(totals.collectedCents) },
                { label: 'Still owed', value: formatMoney(totals.owedCents) },
                { label: 'Paid', value: `${totals.paid} of ${totals.count}` },
              ]}
            />
          )}
          {state.loading ? (
            <p className="muted">Loading…</p>
          ) : (
            <ul className="fee-list">
              {sortFeeRows(rows).map((r) =>
                editing === r.memberId ? (
                  <li key={r.memberId}>
                    <FeeEditor row={r} usual={usual} busy={busy} onCancel={() => setEditing(null)} onSave={(form) => saveRow(r.memberId, form)} />
                  </li>
                ) : (
                  <li key={r.memberId}>
                    <button className="fee-line" onClick={() => setEditing(r.memberId)} aria-label={`${r.name}: ${feeStatusText(r)}. Edit`}>
                      <span>
                        <strong>{r.name}</strong>
                        <em>
                          {feeStatusText(r)}
                          {r.custom ? ' · own fee' : ''}
                          {r.note ? ` · ${r.note}` : ''}
                        </em>
                      </span>
                      <StatusChip tone={TONES[r.status]}>{WORDS[r.status]}</StatusChip>
                    </button>
                  </li>
                ),
              )}
            </ul>
          )}
          {members.length === 0 && <p className="muted">Add players first.</p>}
        </div>
      )}
      {error && <p className="search-error">{error}</p>}
    </Disclosure>
  );
}

function FeeEditor({ row, usual, busy, onCancel, onSave }) {
  const [form, setForm] = useState({
    feeText: row.custom ? dollars(row.dueCents) : '',
    paidText: row.paidCents ? dollars(row.paidCents) : '',
    paidOn: row.paidOn ?? todayText(),
    note: row.note,
  });
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const due = feeEntry({ ...form, paidText: '' })?.feeCents ?? usual;
  return (
    <div className="card fee-edit">
      <h3>{row.name}</h3>
      <div className="row2">
        <label className="field money">
          <span>Their fee</span>
          <div className="money-input">
            <span>$</span>
            <input inputMode="decimal" placeholder={dollars(usual)} value={form.feeText} onChange={(e) => set({ feeText: e.target.value })} />
          </div>
        </label>
        <label className="field money">
          <span>Paid so far</span>
          <div className="money-input">
            <span>$</span>
            <input inputMode="decimal" placeholder="0" value={form.paidText} onChange={(e) => set({ paidText: e.target.value })} />
          </div>
        </label>
      </div>
      <div className="row2">
        <label className="field">
          <span>Date paid</span>
          <input type="date" value={form.paidOn ?? ''} onChange={(e) => set({ paidOn: e.target.value })} />
        </label>
        <label className="field">
          <span>Note</span>
          <input maxLength={200} placeholder="e.g. Venmo" value={form.note} onChange={(e) => set({ note: e.target.value })} />
        </label>
      </div>
      <p className="hint">Leave their fee blank to use the season fee ({formatMoney(usual)}).</p>
      {due > 0 && (
        <button className="btn btn-ghost outline full" disabled={busy} onClick={() => onSave({ ...form, paidText: dollars(due), paidOn: form.paidOn || todayText() })}>
          Paid in full ({formatMoney(due)})
        </button>
      )}
      <div className="row2">
        <button className="btn btn-ghost" onClick={onCancel}>
          Cancel
        </button>
        <button className="btn btn-primary" disabled={busy} onClick={() => onSave(form)}>
          {busy ? 'Saving…' : 'Save'}
        </button>
      </div>
    </div>
  );
}
