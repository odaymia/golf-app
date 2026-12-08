import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { deleteCrewMessage, listCrewMessages, loadCrew, markCrewRead, personName, sendCrewMessage, sendCrewPhoto } from '../../lib/crews.js';
import { dayLabel, sameDay } from '../../lib/crewChat.js';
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
  const [picked, setPicked] = useState(null); // message tapped (Delete mine; Report / Block someone else's)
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
      const list = await listCrewMessages(conversationId);
      setMessages(list);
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
  const shared = { meId, nameOf, onChanged: load };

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
            <li key={m.id} className={`${mine ? 'mine' : ''} ${firstOfRun ? 'run' : ''}`}>
              {newDay && <span className="crew-day">{dayLabel(m.createdAt)}</span>}
              {firstOfRun && !mine && (
                <span className="crew-from">
                  <Avatar profile={people.get(m.senderId) ?? { displayName: '?' }} size={20} />
                  {nameOf(m.senderId)} · {timeOf(m.createdAt)}
                </span>
              )}
              {firstOfRun && mine && <span className="crew-from">{timeOf(m.createdAt)}</span>}
              <div className="crew-msg" onClick={(e) => !e.target.closest('button') && setPicked((x) => (x === m.id ? null : m.id))}>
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
              {mine && picked === m.id && (
                <button className="link small-link unsend" onClick={() => remove(m)}>
                  Delete
                </button>
              )}
              {!mine && picked === m.id && (
                <span className="crew-msg-actions">
                  <button className="link small-link" onClick={() => report(m)}>
                    Report
                  </button>
                  <button className="link small-link unsend" onClick={() => block(m)}>
                    Block {nameOf(m.senderId)}
                  </button>
                </span>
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
