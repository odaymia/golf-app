import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { chatSeenTimes, deleteCrewMessage, listCrewMessages, listPinned, loadCrew, markCrewRead, personName, pinMessage, reactMessage, sendCrewMessage, sendCrewPhoto } from '../../lib/crews.js';
import { MAX_PINS, REACTIONS, dayLabel, namesText, nextReaction, pinText, reactionTally, sameDay, seenBy, seenText } from '../../lib/crewChat.js';
import { blockUser } from '../../lib/social.js';
import { appLinkQuery, splitLinks } from '../../lib/linkify.js';
import Avatar from '../social/Avatar.jsx';
import { Icon, StateNote } from '../ui.jsx';
import { CrewBadge } from './CrewsSection.jsx';
import { EventCard, PlanCard, PollCard } from './CrewCards.jsx';
import { AddSheet, EventSheet, PlanSheet, PollSheet } from './CrewSheets.jsx';

const timeOf = (iso) => new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

// A club's group chat: messages, photos, polls, round plans and tournaments
// to sign up for. New messages show up every few seconds while it's open.
export default function CrewChat({ crewId, meId, profile, nav, back, onOpenLeague }) {
  const [crew, setCrew] = useState(undefined);
  const [messages, setMessages] = useState(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sheet, setSheet] = useState(null); // 'add' | 'poll' | 'plan' | 'event'
  const [picked, setPicked] = useState(null); // message tapped: reactions, Pin, Seen by, Delete mine / Report / Block someone else's
  const [pinned, setPinned] = useState([]);
  const [pinAt, setPinAt] = useState(0); // which pin the bar shows
  const [seen, setSeen] = useState({}); // { userId: when they last opened the chat }
  const [flash, setFlash] = useState(null); // a message scrolled to from the pinned bar
  const lastTap = useRef({ id: null, at: 0 });
  const end = useRef(null);
  const lastId = useRef(null);
  const file = useRef(null);

  useEffect(() => {
    loadCrew(crewId, meId).then(setCrew, (e) => {
      setError(e.message);
      setCrew(null);
    });
  }, [crewId, meId]);

  const conversationId = crew?.conversationId;
  const load = useCallback(async () => {
    if (!conversationId) return;
    try {
      const [list, pins, times] = await Promise.all([listCrewMessages(conversationId), listPinned(conversationId), chatSeenTimes(conversationId)]);
      setMessages(list);
      setPinned(pins);
      setSeen(times);
      if (list.at(-1)?.id !== lastId.current) markCrewRead(conversationId, meId).catch(() => {});
    } catch (e) {
      setError(e.message);
      setMessages((m) => m ?? []);
    }
  }, [conversationId, meId]);

  useEffect(() => {
    load();
    const t = setInterval(load, 4000);
    return () => clearInterval(t);
  }, [load]);

  useLayoutEffect(() => {
    const last = messages?.at(-1)?.id ?? null;
    if (last && last !== lastId.current) end.current?.scrollIntoView({ block: 'end' });
    lastId.current = last;
  }, [messages]);

  async function send(kind, data = null, body = '') {
    setError('');
    await sendCrewMessage(conversationId, kind, data, body);
    setSheet(null);
    await load();
  }
  async function sendText(e) {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    try {
      await send('text', null, text);
      setText('');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  async function sendPhoto(f) {
    if (!f) return;
    setBusy(true);
    setError('');
    try {
      await sendCrewPhoto(conversationId, meId, f, text);
      setText('');
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
      if (file.current) file.current.value = '';
    }
  }
  async function remove(m) {
    if (!confirm('Delete this message for everyone?')) return;
    try {
      await deleteCrewMessage(m.id);
      setMessages((list) => list.filter((x) => x.id !== m.id));
    } catch (err) {
      setError(err.message);
    }
  }

  async function react(m, key) {
    const mine = reactionTally(m.reactions, meId).mine;
    const next = nextReaction(mine, key);
    // Show it right away; the next load brings everyone's.
    setMessages((list) =>
      list.map((x) =>
        x.id === m.id ? { ...x, reactions: [...x.reactions.filter((r) => r.userId !== meId), ...(next ? [{ userId: meId, reaction: next, at: new Date().toISOString() }] : [])] } : x,
      ),
    );
    try {
      await reactMessage(m.id, next);
    } catch (err) {
      setError(err.message);
      load();
    }
  }
  async function pin(m, on) {
    setError('');
    try {
      await pinMessage(m.id, on);
      setPicked(null);
      setPinAt(0);
      await load();
    } catch (err) {
      setError(err.message);
    }
  }
  // Tap: show what you can do with it. Double tap: like it.
  function tapMessage(m) {
    const now = Date.now();
    if (lastTap.current.id === m.id && now - lastTap.current.at < 320) {
      lastTap.current = { id: null, at: 0 };
      setPicked(null);
      if (reactionTally(m.reactions, meId).mine !== 'like') react(m, 'like');
      return;
    }
    lastTap.current = { id: m.id, at: now };
    setPicked((x) => (x === m.id ? null : m.id));
  }
  function openPin() {
    const p = pinned[pinAt % pinned.length];
    if (!p) return;
    const el = document.getElementById(`msg-${p.id}`);
    if (el) {
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      setFlash(p.id);
      setTimeout(() => setFlash((x) => (x === p.id ? null : x)), 1600);
    } else setError('That message is older than the ones loaded here.');
    setPinAt((i) => (i + 1) % pinned.length);
  }

  // Report goes to Scribble support by email (reviewed within 24 hours, as the terms promise).
  function report(m) {
    if (!confirm('Report this message to Scribble?')) return;
    const subject = encodeURIComponent('Report a club message');
    const body = encodeURIComponent(`Message ${m.id} in club ${crewId}:\n\n${m.body}\n\nWhy I'm reporting it:\n`);
    window.location.href = `mailto:support@scribblegolfclub.com?subject=${subject}&body=${body}`;
    setPicked(null);
  }
  async function block(m) {
    const who = people.get(m.senderId);
    if (!confirm(`Block ${who ? personName(who) : 'this golfer'}? You won’t see each other’s messages or posts.`)) return;
    try {
      await blockUser(m.senderId);
      setCrew(await loadCrew(crewId, meId));
      setPicked(null);
    } catch (err) {
      setError(err.message);
    }
  }

  if (crew === undefined)
    return (
      <div className="screen crew-chat">
        <ChatTop back={back} />
        <StateNote title="Loading…" />
      </div>
    );
  if (crew === null)
    return (
      <div className="screen crew-chat">
        <ChatTop back={back} />
        <StateNote kind="error" title="Couldn’t open this club">
          {error || 'You may no longer be in it.'}
        </StateNote>
      </div>
    );

  const people = new Map(crew.members.map((p) => [p.id, p]));
  const hidden = new Set(crew.members.filter((p) => p.hidden).map((p) => p.id));
  const nameOf = (id) => (id === meId ? 'You' : people.has(id) ? personName(people.get(id)).split(' ')[0] : 'Former member');
  const shown = (messages ?? []).filter((m) => !hidden.has(m.senderId));
  const openCourse = (course) => nav('course', { course });
  const shared = { meId, nameOf, onChanged: load, onOpenCourse: openCourse };
  const others = crew.members.filter((p) => p.id !== meId && !p.hidden).length;
  const lastMine = [...shown].reverse().find((m) => m.senderId === meId)?.id;
  const pinShown = pinned.length ? pinned[pinAt % pinned.length] : null;

  return (
    <div className="screen crew-chat">
      <ChatTop back={back}>
        <button className="crew-head" onClick={() => nav('crewInfo', { crewId })}>
          <CrewBadge crew={crew} size={34} />
          <span>
            <h1>{crew.name}</h1>
            <em>
              {crew.members.length} {crew.members.length === 1 ? 'member' : 'members'} · tap for info
            </em>
          </span>
        </button>
      </ChatTop>
      {pinShown && (
        <button className="crew-pinbar" onClick={openPin} aria-label={`Pinned message${pinned.length > 1 ? `s, ${pinAt % pinned.length + 1} of ${pinned.length}` : ''}. Tap to see it.`}>
          <PinIcon />
          <span>
            <em>{pinned.length > 1 ? `Pinned · ${(pinAt % pinned.length) + 1} of ${pinned.length}` : 'Pinned'}</em>
            <strong>
              {nameOf(pinShown.senderId)}: {pinText(pinShown)}
            </strong>
          </span>
        </button>
      )}
      {messages === null && <p className="muted center">Loading…</p>}
      {messages?.length === 0 && (
        <StateNote title={`Welcome to ${crew.name}`}>Say hi, plan a round with +, or send a tournament for everyone to sign up.</StateNote>
      )}
      <ul className="bubbles crew-bubbles">
        {shown.map((m, i) => {
          const prev = shown[i - 1];
          const mine = m.senderId === meId;
          const newDay = !prev || !sameDay(prev.createdAt, m.createdAt);
          const firstOfRun = newDay || prev.senderId !== m.senderId || new Date(m.createdAt) - new Date(prev.createdAt) > 10 * 60 * 1000;
          const card = m.kind === 'poll' || m.kind === 'plan' || m.kind === 'event';
          return (
            <li key={m.id} id={`msg-${m.id}`} className={`${mine ? 'mine' : ''} ${firstOfRun ? 'run' : ''} ${flash === m.id ? 'flash' : ''}`}>
              {newDay && <span className="crew-day">{dayLabel(m.createdAt)}</span>}
              {firstOfRun && !mine && (
                <span className="crew-from">
                  <Avatar profile={people.get(m.senderId) ?? { displayName: '?' }} size={20} />
                  {nameOf(m.senderId)} · {timeOf(m.createdAt)}
                </span>
              )}
              {firstOfRun && mine && <span className="crew-from">{timeOf(m.createdAt)}</span>}
              {m.pinnedAt && (
                <span className="crew-pinned-tag">
                  <PinIcon /> Pinned
                </span>
              )}
              <div className="crew-msg" onClick={(e) => !e.target.closest('button') && tapMessage(m)}>
                {m.kind === 'photo' && (
                  <figure className="crew-photo">
                    {m.photoUrl && <img src={m.photoUrl} alt="" loading="lazy" style={m.data?.width ? { aspectRatio: `${m.data.width} / ${m.data.height}` } : undefined} />}
                    {m.body && m.body !== 'Photo' && <figcaption className="bubble"><LinkedText text={m.body} /></figcaption>}
                  </figure>
                )}
                {m.kind === 'poll' && <PollCard m={m} {...shared} />}
                {m.kind === 'plan' && <PlanCard m={m} {...shared} />}
                {m.kind === 'event' && <EventCard m={m} {...shared} profile={profile} onOpenLeague={onOpenLeague} />}
                {!card && m.kind !== 'photo' && <p className="bubble"><LinkedText text={m.body} /></p>}
              </div>
              <Reactions m={m} meId={meId} hidden={hidden} onReact={(key) => react(m, key)} />
              {picked === m.id && (
                <div className="crew-picked">
                  <div className="crew-react-bar" role="group" aria-label="React">
                    {REACTIONS.map((r) => {
                      const on = reactionTally(m.reactions, meId).mine === r.key;
                      return (
                        <button key={r.key} className={on ? 'on' : ''} aria-pressed={on} aria-label={r.label} onClick={() => react(m, r.key).then(() => setPicked(null))}>
                          <ReactionIcon kind={r.key} />
                        </button>
                      );
                    })}
                  </div>
                  <ReactedBy m={m} meId={meId} hidden={hidden} nameOf={nameOf} />
                  {mine && <p className="crew-seen">{seenText(seenBy(m, seen, meId, hidden), nameOf, others) || 'Not seen yet'}</p>}
                  <span className="crew-msg-actions">
                    <button className="link small-link" onClick={() => pin(m, !m.pinnedAt)} disabled={!m.pinnedAt && pinned.length >= MAX_PINS} title={!m.pinnedAt && pinned.length >= MAX_PINS ? 'Three are pinned. Unpin one first.' : undefined}>
                      {m.pinnedAt ? 'Unpin' : 'Pin'}
                    </button>
                    {mine ? (
                      <button className="link small-link unsend" onClick={() => remove(m)}>
                        Delete
                      </button>
                    ) : (
                      <>
                        <button className="link small-link" onClick={() => report(m)}>
                          Report
                        </button>
                        <button className="link small-link unsend" onClick={() => block(m)}>
                          Block {nameOf(m.senderId)}
                        </button>
                      </>
                    )}
                  </span>
                </div>
              )}
              {mine && picked !== m.id && m.id === lastMine && seenBy(m, seen, meId, hidden).length > 0 && (
                <p className="crew-seen">{seenText(seenBy(m, seen, meId, hidden), nameOf, others)}</p>
              )}
            </li>
          );
        })}
      </ul>
      <div ref={end} className="crew-end" />
      {error && <p className="search-error center">{error}</p>}
      <form className="thread-compose crew-compose" onSubmit={sendText}>
        <button type="button" className="crew-plus" onClick={() => setSheet('add')} aria-label="Send a photo, round plan, poll or tournament" disabled={busy}>
          <Icon name="plus" />
        </button>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Message the club…" maxLength={2000} />
        <button className="btn btn-primary" disabled={busy || !text.trim()}>
          Send
        </button>
        <input ref={file} type="file" accept="image/*" hidden onChange={(e) => sendPhoto(e.target.files?.[0])} />
      </form>
      {sheet === 'add' && (
        <AddSheet
          onClose={() => setSheet(null)}
          onPick={(k) => {
            if (k === 'photo') {
              setSheet(null);
              file.current?.click();
            } else setSheet(k);
          }}
        />
      )}
      {sheet === 'poll' && <PollSheet onSend={send} onClose={() => setSheet(null)} />}
      {sheet === 'plan' && <PlanSheet onSend={send} onClose={() => setSheet(null)} />}
      {sheet === 'event' && <EventSheet meId={meId} onSend={send} onClose={() => setSheet(null)} />}
    </div>
  );
}

// Message text with its links tappable. A link into Scribble (a sign-up or
// invite) opens right here in the app; anything else opens in the browser.
function LinkedText({ text }) {
  return splitLinks(text).map((p, i) => {
    if (!p.href) return p.text;
    const query = appLinkQuery(p.href);
    const open = (e) => {
      e.stopPropagation(); // not a tap on the message (Delete / Report)
      if (query == null) return;
      e.preventDefault();
      window.location.href = (location.pathname.startsWith('/app') ? '/app/' : '/') + query;
    };
    return (
      <a key={i} className="chat-link" href={p.href} target="_blank" rel="noopener noreferrer" onClick={open}>
        {p.text}
      </a>
    );
  });
}

// The reactions under a message: one chip per kind with its count; tap to
// give (or take back) that one.
function Reactions({ m, meId, hidden, onReact }) {
  const { list } = reactionTally(
    (m.reactions ?? []).filter((r) => !hidden.has(r.userId)),
    meId,
  );
  if (!list.length) return null;
  return (
    <div className="crew-reacts">
      {list.map((r) => (
        <button key={r.key} className={r.mine ? 'mine' : ''} aria-pressed={r.mine} aria-label={`${r.label}: ${r.count}`} onClick={() => onReact(r.key)}>
          <ReactionIcon kind={r.key} />
          {r.count > 1 && <span>{r.count}</span>}
        </button>
      ))}
    </div>
  );
}

// Who reacted, when a message is tapped: "♥ Mike and you".
function ReactedBy({ m, meId, hidden, nameOf }) {
  const { list } = reactionTally(
    (m.reactions ?? []).filter((r) => !hidden.has(r.userId)),
    meId,
  );
  if (!list.length) return null;
  return (
    <ul className="crew-reacted">
      {list.map((r) => (
        <li key={r.key}>
          <ReactionIcon kind={r.key} /> {namesText(r.users, (id) => (id === meId ? 'you' : nameOf(id)), meId)}
        </li>
      ))}
    </ul>
  );
}

// A heart, "!!" and "HA" (drawn, no emoji).
export function ReactionIcon({ kind }) {
  if (kind === 'like')
    return (
      <svg className="react-icon like" viewBox="0 0 32 32" width="16" height="16" aria-hidden="true">
        <path d="M16 27.5S3.4 20.2 3 11.8C2.8 7.6 5.6 4.5 9.4 4.5c2.9 0 5 1.7 6.6 4 1.6-2.3 3.7-4 6.6-4 3.8 0 6.6 3.1 6.4 7.3C28.6 20.2 16 27.5 16 27.5z" />
      </svg>
    );
  return (
    <span className={`react-icon ${kind}`} aria-hidden="true">
      {kind === 'wow' ? '!!' : 'HA'}
    </span>
  );
}

function PinIcon() {
  return (
    <svg className="pin-icon" viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
      <path d="M9 3h6l-1 6 3 3v2H7v-2l3-3zM12 14v7" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ChatTop({ back, children }) {
  return (
    <div className="topbar crew-top">
      <button className="hd-back" onClick={back} aria-label="Back">
        <Icon name="back" />
      </button>
      {children ?? <span />}
      <span />
    </div>
  );
}
