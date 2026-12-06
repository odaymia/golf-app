import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createClub, deleteClub, inviteStaff, loadClub, openClubLeague, removeStaff, respondClubInvite, saveClub, setClubLogo, setLeagueClub,
} from '../lib/clubs.js';
import { shortFormat } from '../lib/league/format.js';
import { shortDate } from '../lib/display.js';
import { findGolfers } from '../lib/social.js';
import Avatar from './social/Avatar.jsx';
import ConfirmDialog from './ConfirmDialog.jsx';
import { ActionButton, AppHeader, Icon, PageTitle, SectionHead, StateNote, TextTabs } from './ui.jsx';

// The club's logo, or its first letter when there's none (or it won't load).
export function ClubLogo({ club, size = 44 }) {
  const [broken, setBroken] = useState(null);
  const show = club?.logoUrl && broken !== club.logoUrl;
  return (
    <span className={`club-logo ${show ? '' : 'letter'}`} style={{ width: size, height: size, fontSize: size * 0.46 }} aria-hidden="true">
      {show ? <img src={club.logoUrl} alt="" onError={() => setBroken(club.logoUrl)} /> : (club?.name ?? '?').trim().charAt(0).toUpperCase()}
    </span>
  );
}

// Home: clubs asking me to join their staff.
export function ClubInvites({ invites, onAnswered }) {
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState('');
  if (!invites?.length) return null;
  async function answer(c, yes) {
    if (!yes && !confirm(`Decline ${c.name}?`)) return;
    setBusy(c.id);
    setError('');
    try {
      await respondClubInvite(c.id, yes);
      onAnswered(c, yes);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  }
  return (
    <div className="hm-invites">
      {invites.map((c) => (
        <div key={c.id} className="hm-invite">
          <p>
            <strong>{c.name}</strong> (course account) wants you on its staff. You’d help run all of its leagues and tournaments.
          </p>
          <div className="hm-answers">
            <button className="btn btn-primary" disabled={busy === c.id} onClick={() => answer(c, true)}>
              Accept
            </button>
            <button className="btn outline" disabled={busy === c.id} onClick={() => answer(c, false)}>
              Decline
            </button>
          </div>
        </div>
      ))}
      {error && <p className="search-error">{error}</p>}
    </div>
  );
}

export function NewClub({ onBack, onCreated }) {
  const [name, setName] = useState('');
  const [city, setCity] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function create(e) {
    e.preventDefault();
    if (name.trim().length < 2) return setError('Type the club’s name.');
    setBusy(true);
    setError('');
    try {
      onCreated(await createClub({ name: name.trim(), city: city.trim() }));
    } catch (err) {
      setError(/create_club|schema cache/i.test(err.message) ? 'Course accounts aren’t open yet. Try again soon.' : err.message);
      setBusy(false);
    }
  }
  return (
    <div className="screen club">
      <AppHeader layout="split" back={{ label: 'Back', onClick: onBack }} />
      <PageTitle sub="For golf courses and their staff. Your whole staff runs the course’s leagues and tournaments together, with your name and logo on them. (For a private group of friends, start a Club on the Golf tab instead.)">
        Set up a course account
      </PageTitle>
      <form className="club-form" onSubmit={create}>
        <label className="field">
          <span>Course or club name</span>
          <input value={name} maxLength={60} placeholder="e.g. Oak Hills Golf Club" onChange={(e) => setName(e.target.value)} autoFocus />
        </label>
        <label className="field">
          <span>City (optional)</span>
          <input value={city} maxLength={60} placeholder="e.g. Jamul, CA" onChange={(e) => setCity(e.target.value)} />
        </label>
        {error && <p className="search-error" role="alert">{error}</p>}
        <ActionButton type="submit" arrow disabled={busy}>
          {busy ? 'Creating…' : 'Create course account'}
        </ActionButton>
        <p className="hint">You’ll be the owner. Next you can add your logo and your staff.</p>
      </form>
    </div>
  );
}

// One club: its leagues and tournaments, staff and details. fetchClub:
// the database, overridable for previews.
export default function ClubPage({ clubId, userId, onBack, onOpenLeague, onCreateLeague, fetchClub = loadClub }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('events');
  const reload = useCallback(
    () =>
      fetchClub(clubId, userId).then(
        (d) => {
          setData(d);
          setError('');
        },
        (e) => setError(e.message),
      ),
    [clubId, userId, fetchClub],
  );
  useEffect(() => {
    reload();
  }, [reload]);

  const header = <AppHeader layout="split" back={{ label: 'Golf', onClick: onBack }} />;
  if (!data)
    return (
      <div className="screen club">
        {header}
        {error ? (
          <StateNote kind="error" title="Couldn’t open the course account" action={{ label: 'Try again', onClick: reload }}>
            {error}
          </StateNote>
        ) : (
          <p className="muted center">Loading…</p>
        )}
      </div>
    );

  const { club, staff } = data;
  const owner = staff.some((s) => s.userId === userId && s.role === 'owner');
  return (
    <div className="screen club">
      {header}
      <div className="club-head">
        <ClubLogo club={club} size={76} />
        <PageTitle stop={false} sub={club.city}>
          {club.name}
        </PageTitle>
      </div>
      <TextTabs
        label="Course account"
        tabs={[
          ['events', 'Events'],
          ['staff', 'Staff'],
          ['details', 'Details'],
        ]}
        value={tab}
        onChange={setTab}
      />
      {error && <p className="search-error" role="alert">{error}</p>}
      {tab === 'events' && <Events data={data} onOpenLeague={onOpenLeague} onCreateLeague={onCreateLeague} reload={reload} />}
      {tab === 'staff' && <Staff data={data} owner={owner} userId={userId} reload={reload} onLeft={onBack} />}
      {tab === 'details' && <Details key={club.id} data={data} owner={owner} reload={reload} onDeleted={onBack} />}
    </div>
  );
}

function Events({ data, onOpenLeague, onCreateLeague, reload }) {
  const { club, events, mine } = data;
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState('');
  const [moving, setMoving] = useState(false);

  async function run(key, fn) {
    setBusy(key);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  }
  const open = (e) => run(e.id, async () => {
    await openClubLeague(e.id);
    onOpenLeague(e.id);
  });
  const list = (kind, title, empty) => {
    const items = events.filter((e) => e.kind === kind);
    return (
      <section className="club-col">
        <SectionHead
          action={
            <button className="text-btn" onClick={() => onCreateLeague(kind, club)}>
              + New {kind}
            </button>
          }
        >
          {title}
        </SectionHead>
        {!items.length && <p className="club-empty">{empty}</p>}
        <ul className="club-list">
          {items.map((e) => (
            <li key={e.id}>
              <button className="club-row" disabled={busy === e.id} onClick={() => open(e)}>
                <span>
                  <strong>{e.name}</strong>
                  <em>{shortFormat(e.settings)}</em>
                  <em>{e.next ? `Next: ${e.next.name}, ${shortDate(e.next.date)}` : e.state === 'done' ? 'Finished' : 'Nothing scheduled'}</em>
                </span>
                <Icon name="next" size={20} />
              </button>
            </li>
          ))}
        </ul>
      </section>
    );
  };
  return (
    <>
      <div className="club-cols">
        {list('league', 'Leagues', 'No leagues yet.')}
        {list('tournament', 'Tournaments', 'No tournaments yet.')}
      </div>
      {error && <p className="search-error" role="alert">{error}</p>}
      {mine.length > 0 && (
        <section className="club-move">
          <button className="text-btn" onClick={() => setMoving(!moving)} aria-expanded={moving}>
            Move in one you already run
          </button>
          {moving && (
            <>
              <p className="hint">All of {club.name}’s staff will be able to run it, and players will see the club’s name and logo.</p>
              <ul className="club-list">
                {mine.map((l) => (
                  <li key={l.id} className="club-person">
                    <strong>{l.name}</strong>
                    <button
                      className="btn outline btn-small"
                      disabled={!!busy}
                      onClick={() =>
                        run(l.id, async () => {
                          await setLeagueClub(l.id, club.id);
                          await reload();
                        })
                      }
                    >
                      {busy === l.id ? 'Moving…' : 'Move in'}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}
    </>
  );
}

function Staff({ data, owner, userId, reload, onLeft }) {
  const { club, staff } = data;
  const [ask, setAsk] = useState(null); // the person being taken off
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const me = ask?.userId === userId;

  async function remove() {
    setBusy(true);
    setError('');
    try {
      await removeStaff(club.id, ask.userId);
      if (me) return onLeft();
      await reload();
    } catch (e) {
      setError(e.message);
    }
    setBusy(false);
    setAsk(null);
  }
  return (
    <section>
      <p className="hint">Everyone on the staff can create and run all of the club’s leagues and tournaments. Only the owner changes the staff and the club’s details.</p>
      <ul className="club-list">
        {staff.map((s) => (
          <li key={s.userId} className="club-person">
            <Avatar profile={s} size={42} />
            <span>
              <strong>
                {s.displayName}
                {s.userId === userId ? ' (you)' : ''}
              </strong>
              <em>{s.pending ? 'Invited. They’ll see it when they open Scribble.' : s.role === 'owner' ? 'Owner' : 'Staff'}</em>
            </span>
            {s.role !== 'owner' && (owner || s.userId === userId) && (
              <button className="text-btn danger" onClick={() => setAsk(s)}>
                {s.userId === userId ? 'Leave' : s.pending ? 'Cancel' : 'Remove'}
              </button>
            )}
          </li>
        ))}
      </ul>
      {error && <p className="search-error" role="alert">{error}</p>}
      {owner && <AddStaff club={club} staff={staff} userId={userId} reload={reload} />}
      {ask && (
        <ConfirmDialog
          title={me ? `Leave ${club.name}?` : ask.pending ? `Cancel ${ask.displayName}’s invite?` : `Remove ${ask.displayName}?`}
          message={ask.pending ? null : `${me ? 'You' : 'They'} won’t be able to run any of the club’s leagues or tournaments. Where ${me ? 'you’re' : 'they’re'} playing, ${me ? 'you' : 'they'} stay in as a player.`}
          yes={me ? 'Leave' : ask.pending ? 'Cancel invite' : 'Remove'}
          no="Keep"
          danger
          busy={busy}
          onYes={remove}
          onNo={() => setAsk(null)}
        />
      )}
    </section>
  );
}

function AddStaff({ club, staff, userId, reload }) {
  const [q, setQ] = useState('');
  const [list, setList] = useState(null);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    const t = setTimeout(
      () =>
        findGolfers(userId, q).then(
          (g) => live && setList(g),
          (e) => live && (setError(e.message), setList([])),
        ),
      q.trim() ? 250 : 0,
    );
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [q, userId]);
  const on = new Set(staff.map((s) => s.userId));
  const shown = (list ?? []).filter((g) => g.id !== userId && !on.has(g.id));
  async function add(g) {
    setBusy(g.id);
    setError('');
    try {
      await inviteStaff(club.id, g.id);
      await reload();
    } catch (e) {
      setError(e.message);
    }
    setBusy(null);
  }
  return (
    <div className="club-add">
      <SectionHead>Add staff</SectionHead>
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name or username" aria-label="Search golfers to add" />
      {list && !shown.length && (
        <p className="hint">{q.trim().length >= 2 ? 'Nobody found. They need a free Scribble account first.' : 'Type a name. They need a free Scribble account.'}</p>
      )}
      <ul className="club-list">
        {shown.map((g) => (
          <li key={g.id} className="club-person">
            <Avatar profile={g} size={42} />
            <span>
              <strong>{g.name}</strong>
              {g.username && <em>@{g.username}</em>}
            </span>
            <button className="btn outline btn-small" disabled={!!busy} onClick={() => add(g)} aria-label={`Invite ${g.name}`}>
              {busy === g.id ? 'Inviting…' : 'Invite'}
            </button>
          </li>
        ))}
      </ul>
      {error && <p className="search-error" role="alert">{error}</p>}
    </div>
  );
}

function Details({ data, owner, reload, onDeleted }) {
  const { club } = data;
  const [name, setName] = useState(club.name);
  const [city, setCity] = useState(club.city);
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [ask, setAsk] = useState(false);
  const file = useRef(null);

  async function run(key, fn, done = '') {
    setBusy(key);
    setError('');
    setNote('');
    try {
      await fn();
      setNote(done);
    } catch (e) {
      setError(e.message);
    }
    setBusy('');
  }
  if (!owner) return <p className="hint">Only the owner can change the club’s name, city and logo.</p>;
  const changed = name.trim() !== club.name || city.trim() !== club.city;
  return (
    <section className="club-form">
      <div className="club-logo-edit">
        <ClubLogo club={club} size={96} />
        <div>
          <button className="btn outline" disabled={!!busy} onClick={() => file.current?.click()}>
            {busy === 'logo' ? 'Saving…' : club.logoUrl ? 'Change logo' : 'Add logo'}
          </button>
          {club.logoUrl && (
            <button
              className="text-btn danger"
              disabled={!!busy}
              onClick={() =>
                run('logo', async () => {
                  await setClubLogo(club, null);
                  await reload();
                })
              }
            >
              Remove
            </button>
          )}
          <p className="hint">Players see it on every league and tournament the club runs.</p>
        </div>
        <input
          ref={file}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f)
              run(
                'logo',
                async () => {
                  await setClubLogo(club, f);
                  await reload();
                },
                'Logo saved.',
              );
          }}
        />
      </div>
      <label className="field">
        <span>Club name</span>
        <input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="field">
        <span>City</span>
        <input value={city} maxLength={60} onChange={(e) => setCity(e.target.value)} />
      </label>
      <ActionButton
        disabled={!!busy || !changed || name.trim().length < 2}
        onClick={() =>
          run(
            'save',
            async () => {
              await saveClub(club.id, { name, city });
              await reload();
            },
            'Saved.',
          )
        }
      >
        {busy === 'save' ? 'Saving…' : 'Save'}
      </ActionButton>
      <p className="club-note" role="status">{note}</p>
      {error && <p className="search-error" role="alert">{error}</p>}
      <button className="text-btn danger club-delete" onClick={() => setAsk(true)}>
        Delete course account
      </button>
      {ask && (
        <ConfirmDialog
          title={`Delete ${club.name}?`}
          message="Its leagues and tournaments stay, and everyone running them now still can. The club’s name and logo come off them. This can’t be undone."
          yes="Delete course account"
          no="Keep it"
          danger
          busy={busy === 'delete'}
          onNo={() => setAsk(false)}
          onYes={async () => {
            await run('delete', async () => {
              await deleteClub(club.id);
              onDeleted();
            });
            setAsk(false);
          }}
        />
      )}
    </section>
  );
}
