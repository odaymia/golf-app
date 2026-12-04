import { useMemo, useState } from 'react';
import { formatMoney } from '../lib/games/money.js';
import { GameBreakdown, MyResult, Payments, Totals } from './MoneyView.jsx';
import { gameTitle, nameMap } from './gameSummary.js';
import { saveRound } from '../lib/storage.js';
import { trackLocal } from '../lib/casualRounds.js';
import { casualRecapFacts } from '../lib/roundRecap.js';
import { RoundRecap, PlayerRecaps, RateCourse } from './RoundRecap.jsx';
import { AddToTab } from './RunningTabs.jsx';
import { tabLabel, tabRows } from '../lib/tab.js';
import { ActionButton, PageTitle, SectionHead, StateNote } from './ui.jsx';

// The Money view of a casual round: where everyone stands while it's being
// played, and the settle-up once it's done. Done only closes the round;
// paying each other happens outside Scribble (running tabs keep track).
export default function Settle({ round, setRound, computed, meId, onScores, onCard, onHome }) {
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const names = nameMap(round.players);
  const final = round.status === 'final';
  const holes = round.course.holes.length;
  const done = computed.finished;
  const me = round.players.find((p) => p.userId && p.userId === meId);
  const facts = useMemo(() => (done ? casualRecapFacts(round, computed, gameTitle) : null), [round, computed, done]);

  function summaryText() {
    const lines = [`${round.course.name} – ${new Date(round.createdAt).toLocaleDateString()}`];
    if (!done) lines.push(`(thru ${computed.holesComplete} holes)`);
    for (const g of computed.games) {
      lines.push(`${gameTitle(g.game)}: ` + round.players.map((p) => `${p.name} ${formatMoney(g.balances[p.id], { signed: true })}`).join(', '));
    }
    lines.push('');
    if (!computed.payments.length) lines.push('All square.');
    for (const p of computed.payments) lines.push(`${names[p.from]} pays ${names[p.to]} ${formatMoney(p.cents)}`);
    return lines.join('\n');
  }

  async function share() {
    const text = summaryText();
    try {
      if (navigator.share) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        setCopied(true);
      }
    } catch {
      // user cancelled the share sheet
    }
  }

  async function finish() {
    // Save before leaving: going home clears the round from state.
    const finished = { ...round, status: 'final' };
    setError('');
    try {
      await saveRound(finished);
    } catch (e) {
      console.error('Save failed', e);
      return setError('This phone couldn’t save the round as final. Try again.');
    }
    trackLocal(finished); // shared round: Final goes to every player's phone
    setRound(finished);
    if (done || !round.shared || !computed.payments.length) onHome(); // ended early: stay, so it can go on the running tab
  }

  const status = done
    ? `Round complete · ${holes} holes`
    : final
      ? `Marked final with ${computed.holesComplete} of ${holes} holes scored`
      : computed.holesComplete
        ? `In progress · ${computed.holesComplete} of ${holes} holes have every score`
        : 'In progress · no hole has every score yet';

  return (
    <div className="money">
      <PageTitle
        sub={
          <>
            {status}
            <br />
            {round.course.name}
          </>
        }
      >
        {done || final ? 'Settle up' : 'Money so far'}
      </PageTitle>

      {computed.games.length === 0 ? (
        <StateNote title="No side games in this round">Just scores this time, so there’s nothing to settle.</StateNote>
      ) : (
        <>
          {me && (
            <MyResult
              name={me.name}
              cents={computed.totals[me.id]}
              parts={computed.games.map((g) => ({ label: gameTitle(g.game), cents: g.balances[me.id] }))}
              final={done || final}
            />
          )}
          <Totals players={round.players} totals={computed.totals} />

          <SectionHead sub={done ? 'Final settlement' : final ? 'From the holes that were scored' : 'If the round stopped now'}>Who pays whom</SectionHead>
          <Payments players={round.players} payments={computed.payments} />
          <p className="hint">Fewest payments to square everyone up. Scribble never moves money, so pay each other however you like.</p>

          {/* Running tab: shared rounds, once every hole is in or it's marked final. */}
          {round.shared && (done || final) && (
            <AddToTab
              early={!done}
              me={meId}
              items={[
                {
                  source: `casual:${round.id}`,
                  label: tabLabel(
                    [round.course.name, new Date(round.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })],
                    computed.holesComplete,
                    holes,
                  ),
                  rows: tabRows(computed.payments, round.players),
                },
              ]}
            />
          )}

          <SectionHead>Game breakdown</SectionHead>
          <GameBreakdown round={round} computed={computed} meId={me?.id ?? null} />
        </>
      )}

      {facts && <RoundRecap facts={facts} recap={round.recap} onRecap={(recap) => setRound((r) => ({ ...r, recap }))} />}
      {facts && (
        <PlayerRecaps
          facts={facts}
          saved={round.playerRecaps}
          onSaved={(name, text) => setRound((r) => ({ ...r, playerRecaps: { ...r.playerRecaps, [name]: text } }))}
        />
      )}
      {done && <RateCourse course={{ key: round.course.id, name: round.course.name }} rated={round.rated} onRated={() => setRound((r) => ({ ...r, rated: true }))} />}

      <div className="money-links">
        <button className="text-btn" onClick={onCard}>
          {done ? 'View final scorecard' : 'View scorecard'}
        </button>
        <button className="text-btn" onClick={share}>
          {copied ? 'Copied' : 'Share results'}
        </button>
      </div>
      {error && (
        <div className="card error-box" role="alert">
          {error}
        </div>
      )}
      {final ? (
        <ActionButton onClick={onHome}>Done</ActionButton>
      ) : done ? (
        <ActionButton onClick={finish}>Mark round final</ActionButton>
      ) : (
        <>
          <ActionButton arrow onClick={onScores}>
            Back to scores
          </ActionButton>
          <button className="text-btn end-early" onClick={() => confirm(`Only ${computed.holesComplete} of ${holes} holes have every score. Mark the round final anyway?`) && finish()}>
            End the round early
          </button>
        </>
      )}
    </div>
  );
}
