// Completed rounds, tournaments and leagues (Home → a dropdown → Completed …).
// Home's dropdowns list only what's on now or coming up (lib/competitions.js);
// this page lists the rest, and each one opens like it does on Home.
import { useEffect, useState } from 'react';
import { listRounds, deleteRound } from '../lib/storage.js';
import { removeSharedRound } from '../lib/casualRounds.js';
import { GAME_INFO } from '../lib/roundSetup.js';
import { describeLeague } from '../lib/league/format.js';
import { splitCasual, splitLeagues, todayString } from '../lib/competitions.js';
import { useMyLeagues } from './LeaguesSection.jsx';
import { AppHeader, Icon, PageTitle, StateNote, TextTabs } from './ui.jsx';

const PAST_TABS = [
  ['rounds', 'Rounds'],
  ['tournaments', 'Tournaments'],
  ['leagues', 'Leagues'],
];

// One casual round: course, day, how far, who, games; ✕ deletes it (or
// takes it off my list when someone else started it).
export function CasualRoundRow({ round: r, userId, onOpen, onRemoved }) {
  const done = r.players.length ? r.course.holes.filter((_, h) => r.players.every((p) => r.scores[p.id]?.[h] != null)).length : 0;
  async function remove() {
    if (r.shared) {
      const owner = r.ownerId === userId;
      if (!confirm(owner ? 'Delete this round for everyone in it? This cannot be undone.' : 'Remove this round from your list? It stays for the other players.'))
        return;
      try {
        await removeSharedRound(r, userId);
      } catch (e) {
        alert(e.message);
        return;
      }
    } else {
      if (!confirm('Delete this round? This cannot be undone.')) return;
      await deleteRound(r.id);
    }
    onRemoved();
  }
  return (
    <div className="hg-item-row">
      <button className="hg-item" onClick={() => onOpen(r.id)}>
        <span className="hg-item-text">
          <strong>{r.course.name}</strong>
          <span>
            {new Date(r.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })} ·{' '}
            {r.status === 'final' ? 'Final' : `Thru ${done}`} · {r.players.map((p) => p.name.split(' ')[0]).join(', ')}
          </span>
          <span>{r.games.map((g) => GAME_INFO[g.type]?.name).join(', ') || 'No games'}</span>
        </span>
      </button>
      <button className="hg-del" onClick={remove} aria-label={r.shared && r.ownerId !== userId ? 'Remove round from my list' : 'Delete round'}>
        ✕
      </button>
    </div>
  );
}

export function LeagueRow({ league: l, onOpen }) {
  return (
    <button className="hg-item" onClick={() => onOpen(l.id)}>
      <span className="hg-item-text">
        <strong>
          {l.name}
          {l.myRole === 'watching' && <span className="mini-badge">Watching</span>}
          {l.myRole === 'organizing' && <span className="mini-badge">Organizer</span>}
        </strong>
        <span>{describeLeague(l.s)}</span>
      </span>
      <Icon name="next" size={18} />
    </button>
  );
}

// The row at the bottom of a Home dropdown that opens this page.
export function CompletedLink({ label, count, onClick }) {
  if (!count) return null;
  return (
    <button className="hg-past" onClick={onClick}>
      <span>{label}</span>
      <em>{count}</em>
      <Icon name="next" size={18} />
    </button>
  );
}

// onTab: remembers the tab, so coming Back from a round opens the same one.
export default function PastCompetitions({ userId, start = 'rounds', onTab, onBack, onOpenRound, onOpenLeague }) {
  const [tab, setTabHere] = useState(start);
  const setTab = (t) => {
    setTabHere(t);
    onTab?.(t);
  };
  const [rounds, setRounds] = useState(null);
  const leagues = useMyLeagues();
  const [reloads, setReloads] = useState(0);
  const load = () => setReloads((n) => n + 1);
  useEffect(() => {
    listRounds()
      .then(setRounds)
      .catch(() => setRounds([]));
  }, [reloads]);

  const pastRounds = rounds && splitCasual(rounds).completed;
  const past = leagues && splitLeagues(leagues, todayString()).completed;
  const pastOf = (kind) => past?.filter((l) => (l.s.kind === 'tournament') === (kind === 'tournaments'));
  const list = tab === 'rounds' ? pastRounds : pastOf(tab);
  const empty = { rounds: 'No completed rounds yet.', tournaments: 'No completed tournaments yet.', leagues: 'No completed leagues yet.' }[tab];

  return (
    <div className="screen past">
      <AppHeader back={{ label: 'Home', onClick: onBack }} />
      <PageTitle sub="Finished rounds, tournaments and leagues. Tap one to see it.">Completed</PageTitle>
      <TextTabs tabs={PAST_TABS} value={tab} onChange={setTab} label="Completed" />
      <div className="past-list">
        {list == null && <StateNote kind="loading">Loading…</StateNote>}
        {list?.length === 0 && <StateNote>{empty}</StateNote>}
        {tab === 'rounds' && list?.map((r) => <CasualRoundRow key={r.id} round={r} userId={userId} onOpen={onOpenRound} onRemoved={load} />)}
        {tab !== 'rounds' && list?.map((l) => <LeagueRow key={l.id} league={l} onOpen={onOpenLeague} />)}
      </div>
    </div>
  );
}
