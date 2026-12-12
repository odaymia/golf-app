import { useState } from 'react';
import AddRound from './AddRound.jsx';
import { PayoutsBoard, PayoutsEditor } from './Payouts.jsx';
import { ActionButton, Disclosure, SectionHead, StateNote, StatusChip } from './ui.jsx';
import { loadFees, updateLeague } from '../lib/leagueApi.js';
import { feeRows, feeTotals, leagueFeeCents } from '../lib/league/fees.js';
import { computePayouts, normalizePayouts, ordinal, purseCents } from '../lib/league/payouts.js';
import { bracketMatchText, byeCount, describePlayoffs, eliminationPlan, playoffRoundSetup, seedsFrom } from '../lib/league/playoffs.js';
import { formatMoney } from '../lib/games/money.js';
import { pointsText, toParText } from '../lib/display.js';

// The league's playoffs (league/playoffs.js): who's in, the bracket or the
// cut rounds, the champion and the playoff payouts. Organizers start them,
// set up each round (course and day; matches and groups come from the
// bracket) and tap extra-hole winners.
export default function Playoffs({ data, computed, me, isAdmin, reload, onOpenEvent }) {
  const { settings, standings } = computed;
  const p = settings.playoffs;
  const state = computed.playoffs;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(null); // round index being set up
  const meKey = settings.unit === 'individual' ? me?.id : data.members.find((m) => m.id === me?.id)?.team;

  async function save(patch) {
    setBusy(true);
    setError('');
    try {
      await updateLeague(data.league.id, { settings: { ...data.league.settings, playoffs: { ...p, ...patch } } });
      await reload();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (!state) {
    const seeds = seedsFrom(standings, p.qualifiers);
    const name = (k) => standings.find((r) => r.key === k)?.name ?? '?';
    const byes = p.format === 'bracket' ? 0 : p.byes;
    return (
      <section className="playoffs">
        <SectionHead sub={describePlayoffs(p)}>Playoffs</SectionHead>
        {seeds.length < 2 ? (
          <StateNote title="Not enough players yet">The playoff field comes from the season standings.</StateNote>
        ) : (
          <>
            <p className="hint">If the season ended now:</p>
            <ol className="po-seeds">
              {seeds.map((k, i) => (
                <li key={k} className={k === meKey ? 'mine' : ''}>
                  <span className="po-seed">{i + 1}</span>
                  <span>{name(k)}</span>
                  {p.format === 'bracket' && byeCount(seeds.length) > i && <em>Bye</em>}
                  {byes > i && <em>Skips round 1</em>}
                </li>
              ))}
            </ol>
          </>
        )}
        {isAdmin && seeds.length >= 2 && (
          <>
            <p className="hint">Start once every regular-season round is final. The seeds are locked from the standings at that moment.</p>
            <ActionButton
              disabled={busy}
              onClick={() => confirm(`Start the playoffs with these ${seeds.length}? The seeds are locked from today’s standings.`) && save({ seeds, rounds: [], decisions: {} })}
            >
              Start playoffs
            </ActionButton>
          </>
        )}
        {error && <p className="search-error">{error}</p>}
        <PlayoffPayouts data={data} p={p} state={null} entrants={Math.min(p.qualifiers, standings.length)} isAdmin={isAdmin} people={settings.unit === 'individual'} meKey={meKey} save={save} busy={busy} />
      </section>
    );
  }

  const { name } = state;
  const plan = p.format === 'elimination' ? eliminationPlan(p) : null;
  const pick = (decisionKey, key, spots) => {
    const now = p.decisions[decisionKey] ?? [];
    const next = now.includes(key) ? now.filter((k) => k !== key) : [...now, key].slice(-spots);
    save({ decisions: { ...p.decisions, [decisionKey]: next } });
  };

  return (
    <section className="playoffs">
      <SectionHead sub={describePlayoffs(p)}>Playoffs</SectionHead>
      {state.champion && (
        <div className="panel on-pine po-champion">
          <p className="eyebrow">{state.final ? 'Champion' : 'Champion if it ended now'}</p>
          <h2>{name(state.champion)}</h2>
        </div>
      )}
      {state.rounds.map((r) => (
        <div key={r.index} className="po-round">
          <div className="po-round-head">
            <h3>{r.name}</h3>
            {r.final ? <StatusChip tone="good">Final</StatusChip> : r.eventId ? <StatusChip>Set up</StatusChip> : null}
          </div>
          {p.format === 'bracket' ? (
            <ul className="po-matches">
              {r.matches.map((m) => (
                <li key={m.slot} className="po-match">
                  {m.keys.map((k, side) => (
                    <div key={side} className={`po-side ${m.winner && m.winner === k ? 'won' : ''} ${k && k === meKey ? 'mine' : ''}`}>
                      <span className="po-seed">{k ? state.seedOf(k) : ''}</span>
                      <span>{k ? name(k) : m.status === 'waiting' ? 'To be decided' : 'Bye'}</span>
                    </div>
                  ))}
                  {m.status !== 'bye' && <p className="po-status">{bracketMatchText(m, name, p.tiebreak)}</p>}
                  {m.status === 'tied' && isAdmin && (
                    <div className="po-pick">
                      <span>Who won the extra holes?</span>
                      {m.keys.map((k) => (
                        <button key={k} className="btn btn-ghost btn-small" disabled={busy} onClick={() => pick(m.decisionKey, k, 1)}>
                          {name(k)}
                        </button>
                      ))}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <EliminationRound r={r} plan={plan[r.index]} p={p} state={state} meKey={meKey} isAdmin={isAdmin} busy={busy} pick={pick} last={r.index === plan.length - 1} />
          )}
          {r.eventId ? (
            <button className="btn btn-ghost outline full" onClick={() => onOpenEvent(r.eventId)}>
              Open {r.name}
            </button>
          ) : r.ready && isAdmin ? (
            adding === r.index ? (
              <AddRound
                data={data}
                settings={settings}
                title={`Set up ${r.name}`}
                name={`Playoffs · ${r.name}`}
                extra={playoffRoundSetup(settings, data.members, state, r.index)}
                onCancel={() => setAdding(null)}
                onDone={async (ev) => {
                  const rounds = [...p.rounds];
                  rounds[r.index] = ev.id;
                  await save({ rounds });
                  setAdding(null);
                }}
              />
            ) : (
              <ActionButton tone="outline" onClick={() => setAdding(r.index)}>
                Set up {r.name}
              </ActionButton>
            )
          ) : !r.ready ? (
            <p className="muted small">Fills in when the round before is done.</p>
          ) : null}
        </div>
      ))}
      {isAdmin && p.rounds.every((id) => !id || !data.events.some((e) => e.id === id)) && (
        <button className="link small-link" disabled={busy} onClick={() => confirm('Undo the start? The seeds unlock and follow the standings again.') && save({ seeds: null, rounds: [], decisions: {} })}>
          Undo start of playoffs
        </button>
      )}
      {error && <p className="search-error">{error}</p>}
      <PlayoffPayouts data={data} p={p} state={state} entrants={state.seeds.length} isAdmin={isAdmin} people={settings.unit === 'individual'} meKey={meKey} save={save} busy={busy} />
    </section>
  );
}

function EliminationRound({ r, plan, p, state, meKey, isAdmin, busy, pick, last }) {
  const { name } = state;
  const stableford = p.scoring === 'stableford';
  if (!r.field)
    return (
      <p className="hint">
        {plan.plays} play{last ? ' for the title' : `, top ${plan.advance} move on`}.
      </p>
    );
  const scored = new Map(r.board.map((e) => [e.key, e]));
  const order = [...r.field].sort((a, b) => {
    const x = scored.get(a);
    const y = scored.get(b);
    if (x && y) return x.position - y.position;
    return (y ? 1 : 0) - (x ? 1 : 0) || state.seedOf(a) - state.seedOf(b);
  });
  return (
    <>
      <p className="hint">
        {r.byes.length > 0 && `${r.byes.map((k) => name(k)).join(', ')} skip this round. `}
        {last ? 'Best score wins the title.' : `Top ${plan.advance} move on.`} {stableford ? 'Stableford points' : 'Stroke play'}, scores start fresh.
      </p>
      <ol className="po-board">
        {order.map((k, i) => {
          const e = scored.get(k);
          const through = r.done ? r.advancing.includes(k) : null;
          return (
            <li key={k} className={`${k === meKey ? 'mine' : ''} ${through === true ? 'won' : ''} ${!last && r.done && i === plan.advance - 1 ? 'cut-after' : ''}`}>
              <span className="po-seed">{state.seedOf(k)}</span>
              <span className="po-name">{name(k)}</span>
              <span className="po-score">{e ? (stableford ? pointsText(e.value) : toParText(e.toPar)) : '–'}</span>
              <span className="po-thru">{e ? (e.complete ? 'F' : e.thru) : ''}</span>
              {through != null && <em>{through ? (last ? 'Champion' : 'Moves on') : 'Out'}</em>}
            </li>
          );
        })}
      </ol>
      {r.tie && !r.done && (
        <div className="po-pick">
          <span>
            Tied: {r.tie.keys.map((k) => name(k)).join(', ')} for {r.tie.spots === 1 ? (last ? 'the title' : 'the last spot') : `${r.tie.spots} spots`}.{' '}
            {isAdmin ? (r.tie.spots === 1 ? 'Who won the extra holes?' : `Tap the ${r.tie.spots} who won the extra holes.`) : 'Extra holes decide it.'}
          </span>
          {isAdmin &&
            r.tie.keys.map((k) => (
              <button key={k} className={`btn btn-small ${r.tie.picked.includes(k) ? 'btn-primary' : 'btn-ghost'}`} disabled={busy} onClick={() => pick(r.tie.decisionKey, k, r.tie.spots)}>
                {name(k)}
              </button>
            ))}
        </div>
      )}
    </>
  );
}

// Playoff payouts: champion, runner-up and the rest by place.
function PlayoffPayouts({ data, p, state, entrants, isAdmin, people, meKey, save, busy }) {
  const cfg = normalizePayouts(p.payouts);
  const [draft, setDraft] = useState(null);
  const [fees, setFees] = useState(null);
  const [error, setError] = useState('');
  if (!cfg.on && !isAdmin) return null;
  const purse = purseCents(cfg, entrants);
  const planned = cfg.on ? computePayouts(cfg, Array.from({ length: entrants }, (_, i) => ({ key: String(i), position: i + 1 }))).amounts : [];
  const useFees = async () => {
    setError('');
    try {
      const r = await loadFees(data.league.id);
      if (!r.ready) return setError('Fee tracking needs supabase/league_fees.sql run first.');
      const t = feeTotals(feeRows(data.members, r.entries, leagueFeeCents(data.league.settings)));
      setFees(t.collectedCents);
      setDraft({ ...(draft ?? cfg), on: true, purse: (t.collectedCents / 100).toFixed(2).replace(/\.00$/, '') });
    } catch (e) {
      setError(e.message);
    }
  };
  return (
    <Disclosure className="payouts-row" title="Playoff payouts" defaultOpen={!!state?.positions && cfg.on} value={cfg.on ? `${formatMoney(purse)} purse` : 'Off'}>
      {cfg.on &&
        (state?.positions ? (
          <PayoutsBoard title={null} config={cfg} rows={state.positions} final={state.final} people={people} settle={false} meKey={meKey} />
        ) : (
          <>
            <p className="hint">Paid by playoff finish once the champion is decided.</p>
            <ol className="payout-lines">
              {planned.map((c, i) => (
                <li key={i}>
                  <span className="payout-pos">{ordinal(i + 1)}</span>
                  <span className="payout-name">{i === 0 ? 'Champion' : i === 1 ? 'Runner-up' : ''}</span>
                  <strong>{formatMoney(c)}</strong>
                </li>
              ))}
            </ol>
          </>
        ))}
      {isAdmin && (
        <section className="card side-games-edit">
          <PayoutsEditor title="Playoff payouts" cfg={draft ?? cfg} entrants={entrants} onChange={setDraft} />
          {(draft ?? cfg).on && (
            <button className="btn btn-ghost outline full" onClick={useFees}>
              Purse = league fees collected{fees != null ? ` (${formatMoney(fees)})` : ''}
            </button>
          )}
          {p.format === 'bracket' && <p className="hint">Bracket places: semifinal losers tie for 3rd (they share 3rd + 4th), quarterfinal losers for 5th.</p>}
          {error && <p className="search-error">{error}</p>}
          {draft && (
            <button
              className="btn btn-primary full"
              disabled={busy}
              onClick={async () => {
                await save({ payouts: draft });
                setDraft(null);
              }}
            >
              Save playoff payouts
            </button>
          )}
        </section>
      )}
    </Disclosure>
  );
}
