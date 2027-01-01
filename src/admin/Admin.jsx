import { useCallback, useEffect, useState } from 'react';
import { getSession, onAuthChange, signOut } from '../lib/account.js';
import { amIAdmin, deleteCasualRound, deleteCompetition, deleteLeagueRound, loadAdminStats, loadAdminUsers, loadFreeAccess, loadLive, loadUserDetail, loadUserMinutes, loadAppVersions, setFreeAccess } from '../lib/adminStats.js';
import { appLabel } from '../lib/appVersion.js';
import SignIn from '../components/SignIn.jsx';
import { BarChart, LineChart, Sparkline } from './charts.jsx';
import { agoText, cumulative, deleteWarning, fillDays, fillWeeks, filterUsers, inAppNow, retentionPct, shortDate, sortUsers, minutesText, perSession, statsCsv, stickiness, userRounds, usersCsv, weekOf, weekOverWeek } from './metrics.js';

const fmt = (n) => (n == null ? '–' : Number(n).toLocaleString());

// Owner dashboard: users, growth, engagement and activity. Only accounts in
// public.app_admins (supabase/admin_stats.sql) can load the numbers.
export default function Admin() {
  const [session, setSession] = useState(undefined);
  const [state, setState] = useState({ status: 'loading' }); // loading | denied | error | ready
  const [stats, setStats] = useState(null);

  useEffect(() => {
    getSession().then(setSession);
    return onAuthChange(setSession);
  }, []);

  const load = useCallback(async () => {
    setState({ status: 'loading' });
    try {
      if (!(await amIAdmin())) return setState({ status: 'denied' });
      setStats(await loadAdminStats());
      setState({ status: 'ready' });
    } catch (e) {
      setState({ status: 'error', message: e.message });
    }
  }, []);

  useEffect(() => {
    if (session) load();
  }, [session, load]);

  if (session === undefined) return <p className="ad-center">Loading…</p>;
  if (!session)
    return (
      <div className="ad-signin">
        <SignIn />
      </div>
    );

  return (
    <div className="ad">
      <header className="ad-top">
        <div>
          <img src="/logo.png" alt="Scribble Golf Club" className="ad-logo" />
          <h1>Dashboard</h1>
        </div>
        <div className="ad-top-actions">
          {stats && <span className="ad-muted">Updated {new Date(stats.generated_at).toLocaleString()}</span>}
          <button className="ad-btn" onClick={load} disabled={state.status === 'loading'}>
            Refresh
          </button>
          {stats && (
            <button className="ad-btn" onClick={() => download(stats)}>
              Download CSV
            </button>
          )}
          <button className="ad-btn ghost" onClick={signOut}>
            Sign out
          </button>
        </div>
      </header>
      {state.status === 'loading' && !stats && <p className="ad-center">Loading the numbers…</p>}
      {state.status === 'denied' && (
        <div className="ad-card ad-note">
          <h2>This account isn’t an owner</h2>
          <p>Add it as an owner once in the Supabase SQL Editor (see the top of supabase/admin_stats.sql), then refresh.</p>
        </div>
      )}
      {state.status === 'error' && (
        <div className="ad-card ad-note">
          <h2>Couldn’t load the numbers</h2>
          <p>{state.message}</p>
        </div>
      )}
      {stats && <LiveNow />}
      {stats && <Dashboard stats={stats} />}
      {stats && <UsersTable key={stats.generated_at} />}
    </div>
  );
}

function saveCsv(text, filename) {
  const blob = new Blob([text], { type: 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

const download = (stats) => saveCsv(statsCsv(stats), `scribble-stats-${stats.today}.csv`);

function Tile({ label, value, sub, trend }) {
  return (
    <div className="ad-card ad-tile">
      <span className="ad-tile-label">{label}</span>
      <strong className="ad-tile-value">{value}</strong>
      <span className="ad-tile-sub">
        {trend != null && <em className={trend >= 0 ? 'up' : 'down'}>{trend >= 0 ? '▲' : '▼'} {Math.abs(trend)}% vs last week</em>}
        {sub}
      </span>
    </div>
  );
}

export function Dashboard({ stats }) {
  const thisWeek = weekOf(stats.today);
  const signups = fillWeeks(stats.signups_weekly, thisWeek, 26);
  const users = cumulative(signups, stats.users_before_window ?? 0);
  const activeDaily = fillDays(stats.active_daily, stats.today, 90);
  const activeWeekly = fillWeeks(stats.active_weekly, thisWeek, 26);
  const t = stats.totals ?? {};
  const weekLabel = (p) => `Week of ${shortDate(p.x)}`;
  const activity = stats.activity_weekly ?? [];
  const series = (key) => activity.map((w) => ({ x: w.week, y: Number(w[key] ?? 0) }));
  const rows = [
    ['Casual rounds started', 'casual_rounds', t.casual_rounds],
    ['League/tournament score cards', 'league_cards', t.score_cards],
    ['Posts', 'posts', t.posts],
    ['Likes', 'likes', t.likes],
    ['Comments', 'comments', t.comments],
    ['Messages', 'messages', t.messages],
  ];
  const stick = stickiness(stats.dau, stats.mau);
  return (
    <>
      <section className="ad-tiles">
        <Tile label="Total users" value={fmt(stats.users)} sub={`+${fmt(stats.users_7d)} this week · +${fmt(stats.users_30d)} in 30 days`} />
        <Tile label="Daily active" value={fmt(stats.dau)} sub="opened the app today" />
        <Tile label="Weekly active" value={fmt(stats.wau)} trend={weekOverWeek(activeWeekly)} sub="" />
        <Tile label="Monthly active" value={fmt(stats.mau)} sub={stick == null ? '' : `${stick}% open it daily (DAU/MAU)`} />
        <Tile label="Leagues & tournaments" value={fmt((t.leagues ?? 0) + (t.tournaments ?? 0))} sub={`${fmt(t.leagues)} leagues · ${fmt(t.tournaments)} tournaments`} />
        <Tile label="Rounds played" value={fmt((t.league_rounds_scored ?? 0) + (t.casual_rounds ?? 0))} sub={`${fmt(t.league_rounds_scored)} league/tournament · ${fmt(t.casual_rounds)} casual`} />
      </section>

      <section className="ad-grid2">
        <div className="ad-card">
          <h2>Total users</h2>
          <p className="ad-muted">Accounts at the end of each week, last 26 weeks</p>
          <LineChart points={users} label="Total users by week" format={weekLabel} />
        </div>
        <div className="ad-card">
          <h2>New users per week</h2>
          <p className="ad-muted">Sign-ups, last 26 weeks</p>
          <BarChart points={signups} label="New users per week" format={weekLabel} />
        </div>
        <div className="ad-card">
          <h2>Daily active users</h2>
          <p className="ad-muted">People who opened the app each day, last 90 days{stats.tracking_since ? ` · tracked since ${shortDate(stats.tracking_since)}` : ''}</p>
          <LineChart points={activeDaily} label="Daily active users" format={(p) => shortDate(p.x)} />
        </div>
        <div className="ad-card">
          <h2>Weekly active users</h2>
          <p className="ad-muted">People who opened the app at least once that week</p>
          <BarChart points={activeWeekly} label="Weekly active users" format={weekLabel} />
        </div>
      </section>

      <section className="ad-card">
        <h2>Retention</h2>
        <p className="ad-muted">Of the people who joined each week, the share who opened the app again in each week after</p>
        <Retention cohorts={stats.retention ?? []} />
      </section>

      <section className="ad-grid2">
        <div className="ad-card">
          <h2>Activity</h2>
          <p className="ad-muted">Last 26 weeks</p>
          <table className="ad-table">
            <thead>
              <tr>
                <th>What</th>
                <th>Trend</th>
                <th className="num">This week</th>
                <th className="num">All time</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(([name, key, total]) => {
                const s = series(key);
                return (
                  <tr key={key}>
                    <td>{name}</td>
                    <td>
                      <Sparkline points={s} />
                    </td>
                    <td className="num">{fmt(s.at(-1)?.y ?? 0)}</td>
                    <td className="num">{fmt(total)}</td>
                  </tr>
                );
              })}
              <tr>
                <td>Players in leagues/tournaments</td>
                <td />
                <td className="num" />
                <td className="num">{fmt(t.players_in_leagues)}</td>
              </tr>
              <tr>
                <td>Follows</td>
                <td />
                <td className="num" />
                <td className="num">{fmt(t.follows)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div className="ad-card">
          <h2>Most active players</h2>
          <p className="ad-muted">Days they opened the app, last 30 days</p>
          <table className="ad-table">
            <thead>
              <tr>
                <th>Player</th>
                <th className="num">Days</th>
                <th className="num">Last seen</th>
              </tr>
            </thead>
            <tbody>
              {(stats.top_users ?? []).map((u, i) => (
                <tr key={i}>
                  <td>{u.name}</td>
                  <td className="num">{u.days}</td>
                  <td className="num">{shortDate(u.last)}</td>
                </tr>
              ))}
              {!stats.top_users?.length && (
                <tr>
                  <td colSpan={3} className="ad-muted">
                    Visits are counted from now on.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          <h2 className="ad-sub">Top courses</h2>
          <table className="ad-table">
            <tbody>
              {(stats.top_courses ?? []).map((c) => (
                <tr key={c.name}>
                  <td>{c.name}</td>
                  <td className="num">
                    {c.rounds} round{c.rounds === 1 ? '' : 's'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

function Retention({ cohorts }) {
  if (!cohorts.length) return <p className="ad-muted">No sign-ups in the last 12 weeks yet.</p>;
  return (
    <div className="ad-scroll">
      <table className="ad-table ad-ret">
        <thead>
          <tr>
            <th>Joined week of</th>
            <th className="num">People</th>
            {Array.from({ length: 8 }, (_, k) => (
              <th key={k} className="num">
                Wk {k + 1}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {cohorts.map((c) => (
            <tr key={c.week}>
              <td>{shortDate(c.week)}</td>
              <td className="num">{c.size}</td>
              {Array.from({ length: 8 }, (_, k) => {
                const pct = retentionPct(c, k);
                return (
                  <td key={k} className="num ad-heat" style={pct == null ? undefined : { '--heat': pct / 100, color: pct >= 55 ? '#fff' : undefined }} title={pct == null ? 'Not reached yet' : `${c.back[k]} of ${c.size}`}>
                    {pct == null ? '' : `${pct}%`}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Every account: name, username, email, joined, last opened, activity.
// Search, click a column to sort, download as CSV. Owners only.
const USER_COLS = [
  ['name', 'Name', 'asc'],
  ['email', 'Email', 'asc'],
  ['joined', 'Joined', 'desc'],
  ['last_seen', 'Last opened', 'desc'],
  ['active_days_30', 'Active days (30)', 'desc'],
  ['leagues', 'Leagues & tournaments', 'desc', 'How many leagues and tournaments they’re in or run, ever, including ones they only watch'],
  ['minutes_30', 'Time in app (30)', 'desc'],
  ['app', 'App', 'asc'],
  ['free_since', 'Free for life', 'desc'],
];

// Apps too old to say their version, with what each one means (hover).
const OLD_APP = {
  'Old version': 'An app from before 1.0.7',
  'iPhone, old version': 'The iPhone app, 1.0.6 or older: needs updating in the App Store',
  'Android, old version': 'The Android app, from before 1.0.7',
  'Web page, not refreshed': 'Scribble in a browser that hasn\u2019t reloaded since the update; it updates itself next time it opens',
};

export function UsersTable({ load = loadAdminUsers, loadFree = loadFreeAccess, setFree = setFreeAccess, loadMinutes = loadUserMinutes, loadDetail = loadUserDetail, loadApps = loadAppVersions, every = 30_000 }) {
  const [list, setUsers] = useState(null);
  const [free, setFreeMap] = useState(null); // { userId: { note, since } }; null = not loaded
  const [freeError, setFreeError] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState({ key: 'joined', dir: 'desc' });
  const [minutes, setMinutes] = useState(null); // { userId: { minutes_30, … } }; null = not loaded
  const [open, setOpen] = useState(null); // the user whose detail is showing
  const [apps, setApps] = useState({}); // { userId: { app, at } }

  // Everyone, and when each was last in the app (the green dot): again every
  // 30 s while the page is on screen, like Right now.
  useEffect(() => {
    let gone = false;
    const get = () => {
      if (document.visibilityState !== 'visible') return;
      load()
        .then((d) => !gone && (setUsers(d), setError('')))
        .catch((e) => !gone && setError(e.message));
      loadMinutes()
        .then((d) => !gone && setMinutes(d))
        .catch(() => !gone && setMinutes((m) => m ?? {})); // admin_detail.sql not run yet: blank column
    };
    get();
    const t = setInterval(get, every);
    document.addEventListener('visibilitychange', get);
    return () => {
      gone = true;
      clearInterval(t);
      document.removeEventListener('visibilitychange', get);
    };
  }, [load, loadMinutes, every]);
  useEffect(() => {
    loadApps()
      .then(setApps)
      .catch(() => {});
  }, [loadApps]);
  useEffect(() => {
    loadFree()
      .then(setFreeMap)
      .catch((e) => setFreeError(e.message));
  }, [loadFree]);

  // Free use for life: everything they organize is covered once plans cost money.
  async function toggleFree(u) {
    const who = u.name || u.email;
    let note = '';
    if (u.free_since) {
      if (!confirm(`Take back free access from ${who}? Once plans are on, they'd pay like anyone else.`)) return;
    } else {
      note = prompt(`Give ${who} free use of Scribble for life?\n\nNote to yourself (optional):`, '');
      if (note === null) return;
    }
    setBusy(u.user_id);
    setFreeError('');
    try {
      await setFree(u.user_id, !u.free_since, note);
      setFreeMap(await loadFree());
    } catch (e) {
      setFreeError(e.message);
    } finally {
      setBusy('');
    }
  }

  const users = list?.map((u) => ({
    ...u,
    free_since: free?.[u.user_id]?.since ?? '',
    free_note: free?.[u.user_id]?.note ?? '',
    minutes_30: minutes ? Number(minutes[u.user_id]?.minutes_30 ?? 0) : null,
    app: appLabel(apps?.[u.user_id]?.app),
    live: inAppNow(minutes?.[u.user_id]?.seen_at),
  }));
  const shown = users ? sortUsers(filterUsers(users, q), sort.key, sort.dir) : [];
  const sortBy = (key, firstDir) => setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: firstDir }));
  return (
    <section className="ad-card">
      <div className="ad-users-head">
        <div>
          <h2>Users{users ? ` · ${users.length.toLocaleString()}` : ''}</h2>
          <p className="ad-muted">Everyone with an account. Click someone for their rounds and time in the app. <span className="ad-live-dot" aria-hidden="true" /> = in the app now. Private: only owners can see this.</p>
        </div>
        <div className="ad-users-tools">
          <input className="ad-search" placeholder="Search name, username or email" value={q} onChange={(e) => setQ(e.target.value)} />
          {users && (
            <button className="ad-btn" onClick={() => saveCsv(usersCsv(shown), `scribble-users-${new Date().toISOString().slice(0, 10)}.csv`)}>
              Download CSV
            </button>
          )}
        </div>
      </div>
      {error && <p className="ad-muted">{error}</p>}
      {freeError && <p className="ad-muted" role="alert">{freeError}</p>}
      {!users && !error && <p className="ad-muted">Loading users…</p>}
      {users && (
        <div className="ad-scroll ad-users">
          <table className="ad-table">
            <thead>
              <tr>
                {USER_COLS.map(([key, label, firstDir, about]) => (
                  <th key={key} title={about} className={key === 'name' || key === 'email' ? '' : 'num'}>
                    <button className="ad-sort" onClick={() => sortBy(key, firstDir)}>
                      {label}
                      {sort.key === key ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : ''}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((u) => (
                <tr key={u.user_id} className="ad-row" onClick={() => setOpen(u)}>
                  <td>
                    {u.live && <span className="ad-live-dot" role="img" aria-label="In the app now" title="In the app now" />}
                    <button className="ad-link" onClick={(e) => (e.stopPropagation(), setOpen(u))}>
                      {u.name || <span className="ad-muted">No name yet</span>}
                    </button>
                    {u.username && <span className="ad-muted"> @{u.username}</span>}
                  </td>
                  <td>{u.email}</td>
                  <td className="num">{u.joined ? shortDate(u.joined.slice(0, 10)) : ''}</td>
                  <td className="num">{u.last_seen ? shortDate(u.last_seen) : '–'}</td>
                  <td className="num">{u.active_days_30 ?? 0}</td>
                  <td className="num">{u.leagues ?? 0}</td>
                  <td className="num">{u.minutes_30 == null ? '–' : minutesText(u.minutes_30)}</td>
                  <td className="ad-app">
                    {OLD_APP[u.app] ? (
                      <span className="ad-warn" title={OLD_APP[u.app]}>{u.app}</span>
                    ) : (
                      u.app || <span className="ad-muted" title="Hasn't opened Scribble since app versions were added (Dec 19)">Not yet</span>
                    )}
                  </td>
                  <td className="num" onClick={(e) => e.stopPropagation()}>
                    {u.free_since && <span title={u.free_note || undefined}>Since {shortDate(u.free_since.slice(0, 10))}{u.free_note ? ` · ${u.free_note}` : ''} </span>}
                    {free && (
                      <button className="ad-btn ad-mini" disabled={!!busy} onClick={() => toggleFree(u)} aria-label={`${u.free_since ? 'Take back free access from' : 'Give free access to'} ${u.name || u.email}`}>
                        {busy === u.user_id ? 'Saving…' : u.free_since ? 'Take back' : 'Give'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {!shown.length && (
                <tr>
                  <td colSpan={USER_COLS.length} className="ad-muted">
                    No one matches “{q}”.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      {open && <UserDetail user={open} load={loadDetail} onClose={() => setOpen(null)} />}
    </section>
  );
}

// Right now: people in the app (last 2 minutes) and rounds being scored
// (a score in the last 15 minutes). Refreshes every 30 s while on screen.
export function LiveNow({ load = loadLive, every = 30_000 }) {
  const [live, setLive] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let gone = false;
    const get = () => {
      if (document.visibilityState !== 'visible') return;
      load()
        .then((d) => !gone && (setLive(d), setError('')))
        .catch((e) => !gone && setError(e.message));
    };
    get();
    const t = setInterval(get, every);
    document.addEventListener('visibilitychange', get);
    return () => {
      gone = true;
      clearInterval(t);
      document.removeEventListener('visibilitychange', get);
    };
  }, [load, every]);
  const rounds = live?.rounds ?? [];
  return (
    <section className="ad-card ad-live">
      <div className="ad-live-head">
        <h2>
          <span className="ad-live-dot" aria-hidden="true" /> Right now
        </h2>
        <span className="ad-muted">{live ? `Updates every 30 seconds · ${new Date(live.generated_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : error || 'Loading…'}</span>
      </div>
      {live && (
        <>
          <div className="ad-live-nums">
            <div>
              <strong>{fmt(live.in_app)}</strong>
              <span>in the app now</span>
            </div>
            <div>
              <strong>{fmt(live.playing)}</strong>
              <span>playing a round</span>
            </div>
            <div>
              <strong>{fmt(rounds.length)}</strong>
              <span>round{rounds.length === 1 ? '' : 's'} being scored</span>
            </div>
            <div>
              <strong>{minutesText(live.minutes_today)}</strong>
              <span>spent in the app today</span>
            </div>
          </div>
          {rounds.length > 0 && (
            <table className="ad-table">
              <thead>
                <tr>
                  <th>Round</th>
                  <th>Course</th>
                  <th className="num">Players</th>
                  <th className="num">Holes</th>
                  <th className="num">Last score</th>
                </tr>
              </thead>
              <tbody>
                {rounds.map((r, i) => (
                  <tr key={i}>
                    <td>{r.name}</td>
                    <td>{r.course || '–'}</td>
                    <td className="num">{r.players}</td>
                    <td className="num">{r.holes}</td>
                    <td className="num">{agoText(r.last_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {!rounds.length && <p className="ad-muted">No one is scoring a round right now (a score in the last 15 minutes).</p>}
        </>
      )}
    </section>
  );
}

// One person: time in the app and every round they've played.
const DELETES = { casual: deleteCasualRound, round: deleteLeagueRound, competition: deleteCompetition };

export function UserDetail({ user, load = loadUserDetail, onClose, remove = DELETES, ask = (t) => window.confirm(t) }) {
  const [detail, setDetail] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(''); // key of the row being deleted
  const [note, setNote] = useState('');
  const reload = useCallback(
    () =>
      load(user.user_id)
        .then(setDetail)
        .catch((e) => setError(e.message)),
    [user.user_id, load],
  );
  useEffect(() => {
    setDetail(null);
    setError('');
    setNote('');
    reload();
  }, [reload]);

  // Delete a round, or the whole tournament/league it's in, for everyone.
  async function del(r, what) {
    if (!ask(deleteWarning(r, what))) return;
    setBusy(r.key + what);
    setNote('');
    try {
      await (r.type === 'Casual' ? remove.casual : remove[what])(r.id);
      setNote(what === 'competition' ? `Deleted ${r.competition}.` : `Deleted the round at ${r.course}.`);
      await reload();
    } catch (e) {
      setNote(e.message);
    } finally {
      setBusy('');
    }
  }
  useEffect(() => {
    const esc = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  const u = detail?.usage ?? {};
  const rounds = userRounds(detail);
  const each = perSession(u.minutes_30, u.sessions_30);
  const onPhoneOnly = Math.max(0, (detail?.casual_started ?? 0) - (detail?.casual?.length ?? 0));
  return (
    <div className="ad-overlay" onClick={onClose}>
      <aside className="ad-drawer" role="dialog" aria-label={`${user.name || user.email} details`} onClick={(e) => e.stopPropagation()}>
        <div className="ad-drawer-head">
          <div>
            <h2>{user.name || 'No name yet'}</h2>
            <p className="ad-muted">
              {user.username ? `@${user.username} · ` : ''}
              {user.email}
              {user.joined ? ` · joined ${shortDate(user.joined.slice(0, 10))}` : ''}
            </p>
          </div>
          <button className="ad-btn ghost" onClick={onClose}>
            Close
          </button>
        </div>
        {error && <p className="ad-muted" role="alert">{error}</p>}
        {!detail && !error && <p className="ad-muted">Loading…</p>}
        {detail && (
          <>
            <h3>Time in the app</h3>
            <div className="ad-live-nums ad-small">
              <div>
                <strong>{minutesText(u.minutes_7)}</strong>
                <span>last 7 days</span>
              </div>
              <div>
                <strong>{minutesText(u.minutes_30)}</strong>
                <span>last 30 days</span>
              </div>
              <div>
                <strong>{minutesText(u.minutes_total)}</strong>
                <span>all time</span>
              </div>
              <div>
                <strong>{fmt(u.sessions_30)}</strong>
                <span>visits in 30 days{each != null ? ` · about ${minutesText(each)} each` : ''}</span>
              </div>
            </div>
            <p className="ad-muted">
              {u.seen_at ? `Last in the app ${agoText(u.seen_at)}` : u.last_visit ? `Last opened ${shortDate(u.last_visit)}` : 'Hasn’t opened the app since time tracking started'}
              {u.days_30 ? ` · opened it on ${u.days_30} day${u.days_30 === 1 ? '' : 's'} in the last 30` : ''}
              {u.tracking_since ? ` · time counted since ${shortDate(u.tracking_since)}` : ''}
            </p>
            {(u.daily ?? []).length > 0 && <BarChart points={fillDays(u.daily, todayPacific(), 30)} label="Minutes in the app per day" format={(p) => shortDate(p.x)} />}

            <h3>Rounds · {rounds.length}</h3>
            {note && (
              <p className="ad-note-line" role="status">
                {note}
              </p>
            )}
            {rounds.length > 0 ? (
              <div className="ad-scroll">
                <table className="ad-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Type</th>
                      <th>Round</th>
                      <th>Course</th>
                      <th className="num">Holes</th>
                      <th className="num">Status</th>
                      <th className="num">Delete</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rounds.map((r) => (
                      <tr key={r.key}>
                        <td>{r.date ? shortDate(r.date) : '–'}</td>
                        <td>{r.type}</td>
                        <td>{r.name}</td>
                        <td>{r.course}</td>
                        <td className="num">{r.holes}</td>
                        <td className="num">{r.final ? 'Final' : r.holes >= 18 ? 'Done' : 'In progress'}</td>
                        <td className="num ad-del">
                          <button className="ad-btn ad-mini ad-danger" disabled={!!busy} onClick={() => del(r, 'round')} aria-label={`Delete the round at ${r.course} on ${r.date}`}>
                            {busy === r.key + 'round' ? 'Deleting…' : 'Round'}
                          </button>
                          {r.type !== 'Casual' && (
                            <button className="ad-btn ad-mini ad-danger" disabled={!!busy} onClick={() => del(r, 'competition')} aria-label={`Delete the whole ${r.type.toLowerCase()} ${r.competition}`}>
                              {busy === r.key + 'competition' ? 'Deleting…' : `Whole ${r.type.toLowerCase()}`}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="ad-muted">No rounds on the server yet.</p>
            )}
            {onPhoneOnly > 0 && (
              <p className="ad-muted">
                Plus {onPhoneOnly} casual round{onPhoneOnly === 1 ? '' : 's'} started on their phone before rounds were shared (details stay on the phone).
              </p>
            )}
          </>
        )}
      </aside>
    </div>
  );
}

const todayPacific = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' });
