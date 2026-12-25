import { videoPreview } from '../../lib/upload.js';
import { forwardRef, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Capacitor, SystemBars } from '@capacitor/core';
import {
  chatSeenTimes,
  deleteCrewMessage,
  editCrewMessage,
  listCrewMessages,
  listPinned,
  loadCrew,
  markCrewRead,
  personName,
  pinMessage,
  reactMessage,
  sendCrewMessage,
  sendCrewPhoto,
  sendCrewVideo,
  subscribeCrewChat,
} from '../../lib/crews.js';
import {
  canDelete,
  canEdit,
  copyText,
  dayLabel,
  draftKey,
  durationText,
  groupMessages,
  isReplySwipe,
  mediaBox,
  memberColor,
  mergeMessages,
  nextReaction,
  pinText,
  prependMessages,
  reactionTally,
  seenBy,
  seenText,
} from '../../lib/crewChat.js';
import { blockUser } from '../../lib/social.js';
import { activeTag, findTags, insertTag, splitTags, tagMatches, tagName } from '../../lib/chatTags.js';
import { appLinkQuery, splitLinks } from '../../lib/linkify.js';
import { BannerArt } from '../golf/art.jsx';
import { StateNote } from '../ui.jsx';
import { CrewBadge } from './CrewsSection.jsx';
import { InviteCard, PollCard } from './CrewCards.jsx';
import { AddSheet, EventSheet, InviteSheet, MediaSheet, MessageMenu, PlanSheet, PollSheet, ReactorsSheet } from './CrewSheets.jsx';
import { ChatIcon, PlayIcon } from './chatIcons.jsx';

const timeOf = (iso) => new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
const LIVE_POLL_MS = 15000; // realtime on: a slow check in case an update was missed
const POLL_MS = 4000;
const AT_BOTTOM_PX = 90;

function readDraft(conversationId) {
  try {
    return localStorage.getItem(draftKey(conversationId)) ?? '';
  } catch {
    return '';
  }
}
function saveDraft(conversationId, text) {
  try {
    if (text) localStorage.setItem(draftKey(conversationId), text);
    else localStorage.removeItem(draftKey(conversationId));
  } catch {
    // private mode: drafts just aren't kept
  }
}

// The chat fills what's visible of the screen: above the keyboard when it's
// up (iPhone keeps the page the same height and slides the keyboard over it,
// so the header and composer would scroll away), above the bottom menu
// otherwise. --cc-top / --cc-h follow the visual viewport.
function useChatViewport(root) {
  const [keyboard, setKeyboard] = useState(false);
  useEffect(() => {
    const el = root.current;
    if (!el) return undefined;
    const vv = window.visualViewport;
    let frame = 0;
    const update = () => {
      frame = 0;
      const h = vv ? vv.height : window.innerHeight;
      const top = vv ? Math.max(0, vv.offsetTop) : 0;
      el.style.setProperty('--cc-h', `${Math.round(h)}px`);
      el.style.setProperty('--cc-top', `${Math.round(top)}px`);
      setKeyboard(document.documentElement.classList.contains('typing') || window.innerHeight - h > 120);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    vv?.addEventListener('resize', schedule);
    vv?.addEventListener('scroll', schedule);
    window.addEventListener('resize', schedule);
    const onFocus = () => setTimeout(schedule, 350);
    document.addEventListener('focusin', onFocus);
    document.addEventListener('focusout', onFocus);
    return () => {
      cancelAnimationFrame(frame);
      vv?.removeEventListener('resize', schedule);
      vv?.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      document.removeEventListener('focusin', onFocus);
      document.removeEventListener('focusout', onFocus);
    };
  }, [root]);
  return keyboard;
}

// White clock and battery over the dark header while the chat is open.
function useDarkStatusBar() {
  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    const before = meta?.getAttribute('content');
    meta?.setAttribute('content', '#102C24');
    const native = Capacitor.isNativePlatform?.();
    if (native) SystemBars.setStyle?.({ style: 'DARK', bar: 'StatusBar' })?.catch?.(() => {});
    return () => {
      if (meta && before) meta.setAttribute('content', before);
      if (native) SystemBars.setStyle?.({ style: 'LIGHT', bar: 'StatusBar' })?.catch?.(() => {});
    };
  }, []);
}

// A club's group chat: messages, photos, videos, polls, round plans and
// tournaments to sign up for. Live while open (Supabase Realtime, with a
// check every few seconds as well).
export default function CrewChat({ crewId, meId, profile, nav, back, onOpenLeague }) {
  const [crew, setCrew] = useState(undefined);
  const [messages, setMessages] = useState(null);
  const [quoted, setQuoted] = useState({}); // replied-to messages older than what's loaded
  const [more, setMore] = useState(false); // older messages on the server
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sheet, setSheet] = useState(null); // 'add' | 'poll' | 'plan' | 'tournament' | 'league' | 'invite'
  const [menuFor, setMenuFor] = useState(null); // message long-pressed
  const [reactorsFor, setReactorsFor] = useState(null); // message whose reaction pill was tapped
  const [media, setMedia] = useState(null); // { file, kind } picked, waiting for Send
  const [uploads, setUploads] = useState([]); // photos/videos on their way
  const [replyTo, setReplyTo] = useState(null);
  const [caret, setCaret] = useState(0);
  const [picked, setPicked] = useState([]); // people chosen after typing @
  const [tagAt, setTagAt] = useState(0); // highlighted suggestion (computer keyboard)
  const [tagShut, setTagShut] = useState(false); // Escape closed the suggestions
  const [editing, setEditing] = useState(null);
  const [pinned, setPinned] = useState([]);
  const [pinAt, setPinAt] = useState(0);
  const [seen, setSeen] = useState({});
  const [flash, setFlash] = useState(null);
  const [live, setLive] = useState(false);
  const [newCount, setNewCount] = useState(0);
  const root = useRef(null);
  const scroller = useRef(null);
  const input = useRef(null);
  const gallery = useRef(null);
  const camera = useRef(null);
  const atBottom = useRef(true);
  const lastId = useRef(null);
  const firstScroll = useRef(true);
  const keepAt = useRef(null);
  const pagedOnce = useRef(false); // "more" comes from the first page; later checks only refresh the latest // scroll height before older messages were added on top
  const keyboard = useChatViewport(root);
  useDarkStatusBar();

  useEffect(() => {
    loadCrew(crewId, meId).then(setCrew, (e) => {
      setError(e.message);
      setCrew(null);
    });
  }, [crewId, meId]);

  const conversationId = crew?.conversationId;

  // The unsent draft comes back when you return to the chat.
  useEffect(() => {
    if (conversationId) setText(readDraft(conversationId));
  }, [conversationId]);
  useEffect(() => {
    if (conversationId && !editing) saveDraft(conversationId, text);
  }, [conversationId, text, editing]);

  const load = useCallback(
    async (dropIds = []) => {
      if (!conversationId) return;
      try {
        const [page, pins, times] = await Promise.all([listCrewMessages(conversationId), listPinned(conversationId), chatSeenTimes(conversationId)]);
        setMessages((list) => mergeMessages((list ?? []).filter((m) => !dropIds.includes(m.id)), page.messages));
        if (!pagedOnce.current) {
          pagedOnce.current = true;
          setMore(page.more);
        }
        setQuoted((q) => ({ ...q, ...page.quoted }));
        setPinned(pins);
        setSeen(times);
        if (page.messages.at(-1)?.id !== lastId.current) markCrewRead(conversationId, meId).catch(() => {});
      } catch (e) {
        setError(e.message);
        setMessages((m) => m ?? []);
      }
    },
    [conversationId, meId],
  );

  useEffect(() => {
    load();
    const t = setInterval(load, live ? LIVE_POLL_MS : POLL_MS);
    return () => clearInterval(t);
  }, [load, live]);

  // Realtime: reload (once) whenever something changes in this chat.
  useEffect(() => {
    if (!conversationId) return undefined;
    let timer = 0;
    const changed = () => {
      clearTimeout(timer);
      timer = setTimeout(() => load(), 150);
    };
    const stop = subscribeCrewChat(conversationId, changed, setLive);
    return () => {
      clearTimeout(timer);
      stop();
      setLive(false);
    };
  }, [conversationId, load]);

  async function loadOlder() {
    if (loadingOlder || !more || !messages?.length) return;
    setLoadingOlder(true);
    try {
      const page = await listCrewMessages(conversationId, { before: messages[0].createdAt });
      keepAt.current = scroller.current?.scrollHeight ?? null;
      setMessages((list) => prependMessages(list ?? [], page.messages));
      setQuoted((q) => ({ ...q, ...page.quoted }));
      setMore(page.more);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoadingOlder(false);
    }
  }

  // Keep the reading spot when older messages go in on top; follow new ones
  // when at the bottom, else count them for the "new messages" pill.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el || !messages) return;
    if (keepAt.current != null) {
      el.scrollTop += el.scrollHeight - keepAt.current;
      keepAt.current = null;
      return;
    }
    const last = messages.at(-1);
    if (firstScroll.current && messages.length) {
      el.scrollTop = el.scrollHeight;
      firstScroll.current = false;
    } else if (last && last.id !== lastId.current && lastId.current !== null) {
      if (atBottom.current || last.senderId === meId) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
      else setNewCount((n) => n + messages.filter((m) => m.createdAt > (messages.find((x) => x.id === lastId.current)?.createdAt ?? '')).length || n + 1);
    }
    lastId.current = last?.id ?? null;
  }, [messages, meId]);

  // Photos and their layout settle after loading: stay at the bottom.
  useEffect(() => {
    const el = scroller.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => {
      if (atBottom.current) el.scrollTop = el.scrollHeight;
    });
    ro.observe(el); // the keyboard opening makes the list shorter
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => ro.disconnect();
  }, [crew]);

  function onScroll() {
    const el = scroller.current;
    if (!el) return;
    atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < AT_BOTTOM_PX;
    if (atBottom.current && newCount) setNewCount(0);
    if (el.scrollTop < 240) loadOlder();
  }
  const toBottom = () => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' });
    setNewCount(0);
  };

  // --- Sending ---------------------------------------------------------------

  async function send(kind, data = null, body = '') {
    setError('');
    await sendCrewMessage(conversationId, kind, data, body, replyTo?.id ?? null);
    setSheet(null);
    setReplyTo(null);
    await load();
  }

  async function sendText(e) {
    e?.preventDefault();
    const body = text.trim();
    if (!body || busy) return;
    if (editing) return saveEdit(body);
    const temp = {
      id: `tmp-${Date.now()}`,
      pending: true,
      senderId: meId,
      kind: 'text',
      body,
      data: null,
      createdAt: new Date().toISOString(),
      replyTo: replyTo?.id ?? null,
      reactions: [],
      votes: [],
    };
    const answering = replyTo;
    const chosen = picked;
    const tags = findTags(body, crew.members.filter((p) => p.id !== meId && !p.hidden), picked);
    const data = tags.length ? { tags } : null;
    temp.data = data;
    setText('');
    setPicked([]);
    setReplyTo(null);
    setMessages((list) => [...(list ?? []), temp]);
    atBottom.current = true;
    setBusy(true);
    try {
      await sendCrewMessage(conversationId, 'text', data, body, answering?.id ?? null);
      await load([temp.id]);
    } catch (err) {
      setError(err.message);
      setMessages((list) => list.filter((m) => m.id !== temp.id));
      setText(body);
      setPicked(chosen);
      setReplyTo(answering);
    } finally {
      setBusy(false);
    }
  }

  async function saveEdit(body) {
    const m = editing;
    setBusy(true);
    try {
      await editCrewMessage(m.id, body);
      setMessages((list) => list.map((x) => (x.id === m.id ? { ...x, body, editedAt: new Date().toISOString() } : x)));
      setEditing(null);
      setText(readDraft(conversationId));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function pickFile(f) {
    if (!f) return;
    const kind = f.type.startsWith('video/') || /\.(mov|mp4|m4v|webm|hevc)$/i.test(f.name) ? 'video' : 'photo';
    setMedia({ file: f, kind });
    if (gallery.current) gallery.current.value = '';
    if (camera.current) camera.current.value = '';
  }

  // A photo or video goes up with a progress bar in the chat; Cancel stops
  // it, Try again picks up from the shrunk copy.
  const runUpload = useCallback(
    async (up) => {
      const controller = new AbortController();
      const patch = (p) => setUploads((list) => list.map((u) => (u.id === up.id ? { ...u, ...p } : u)));
      patch({ controller, error: '', stage: up.kind === 'video' && !up.prepared ? 'shrinking' : 'uploading', fraction: 0 });
      try {
        if (up.kind === 'photo') {
          await sendCrewPhoto(conversationId, meId, up.file, up.caption, up.replyTo);
        } else {
          let prepared = up.prepared;
          if (!prepared) {
            const { prepareVideo } = await import('../../lib/media.js');
            prepared = await prepareVideo(up.file, { convert: true, signal: controller.signal, onShrink: (f) => patch({ stage: 'shrinking', fraction: f }) });
            patch({ prepared });
          }
          await sendCrewVideo(conversationId, meId, up.file, {
            caption: up.caption,
            replyTo: up.replyTo,
            prepared,
            signal: controller.signal,
            onProgress: ({ stage, fraction }) => patch({ stage, fraction }),
          });
        }
        setUploads((list) => list.filter((u) => u.id !== up.id));
        URL.revokeObjectURL(up.preview);
        atBottom.current = true;
        await load();
      } catch (err) {
        if (err?.name === 'AbortError') patch({ error: 'Cancelled', controller: null });
        else patch({ error: err.message || 'Couldn’t send it.', controller: null });
      }
    },
    [conversationId, meId, load],
  );

  function sendMedia(caption) {
    const up = {
      id: `up-${Date.now()}`,
      kind: media.kind,
      file: media.file,
      preview: URL.createObjectURL(media.file),
      caption,
      replyTo: replyTo?.id ?? null,
      stage: 'shrinking',
      fraction: 0,
      prepared: null,
      width: media.width,
      height: media.height,
    };
    setMedia(null);
    setReplyTo(null);
    setUploads((list) => [...list, up]);
    atBottom.current = true;
    requestAnimationFrame(toBottom);
    runUpload(up);
  }
  function dropUpload(up) {
    up.controller?.abort();
    URL.revokeObjectURL(up.preview);
    setUploads((list) => list.filter((u) => u.id !== up.id));
  }

  // --- Message actions --------------------------------------------------------

  async function react(m, emoji) {
    const mine = reactionTally(m.reactions, meId).mine;
    const next = nextReaction(mine, emoji);
    setMessages((list) =>
      list.map((x) =>
        x.id === m.id ? { ...x, reactions: [...x.reactions.filter((r) => r.userId !== meId), ...(next ? [{ userId: meId, reaction: next, at: new Date().toISOString() }] : [])] } : x,
      ),
    );
    try {
      await reactMessage(m.id, next);
    } catch (err) {
      setError(/reaction/i.test(err.message) ? 'Emoji reactions need the latest club chat update (supabase/chat_redesign.sql).' : err.message);
      load();
    }
  }
  const heart = (m) => reactionTally(m.reactions, meId).mine !== '❤️' && react(m, '❤️');

  async function remove(m) {
    if (!confirm('Delete this message for everyone?')) return;
    try {
      await deleteCrewMessage(m);
      setMessages((list) => list.filter((x) => x.id !== m.id));
    } catch (err) {
      setError(err.message);
    }
  }
  async function pin(m, on) {
    setError('');
    try {
      await pinMessage(m.id, on);
      setPinAt(0);
      await load();
    } catch (err) {
      setError(err.message);
    }
  }
  function startReply(m) {
    setEditing(null);
    setReplyTo(m);
    input.current?.focus();
  }
  function startEdit(m) {
    setReplyTo(null);
    saveDraft(conversationId, text);
    setEditing(m);
    setText(m.body);
    requestAnimationFrame(() => input.current?.focus());
  }
  function cancelEdit() {
    setEditing(null);
    setText(readDraft(conversationId));
  }
  async function copy(m) {
    try {
      await navigator.clipboard.writeText(copyText(m));
    } catch {
      setError('Couldn’t copy on this phone.');
    }
  }
  function report(m) {
    if (!confirm('Report this message to Scribble?')) return;
    const subject = encodeURIComponent('Report a club message');
    const body = encodeURIComponent(`Message ${m.id} in club ${crewId}:\n\n${m.body}\n\nWhy I'm reporting it:\n`);
    window.location.href = `mailto:support@scribblegolfclub.com?subject=${subject}&body=${body}`;
  }
  async function block(m) {
    const who = people.get(m.senderId);
    if (!confirm(`Block ${who ? personName(who) : 'this golfer'}? You won’t see each other’s messages or posts.`)) return;
    try {
      await blockUser(m.senderId);
      setCrew(await loadCrew(crewId, meId));
    } catch (err) {
      setError(err.message);
    }
  }
  function jumpTo(id) {
    const el = document.getElementById(`msg-${id}`);
    if (!el) return setError('That message is older than the ones loaded here. Scroll up to load more.');
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    setFlash(id);
    setTimeout(() => setFlash((x) => (x === id ? null : x)), 1600);
  }
  function openPin() {
    const p = pinned[pinAt % pinned.length];
    if (!p) return;
    jumpTo(p.id);
    setPinAt((i) => (i + 1) % pinned.length);
  }

  // --- Drawing ------------------------------------------------------------------

  if (crew === undefined || crew === null)
    return (
      <div className="cc" ref={root}>
        <header className="cc-head">
          <button className="hd-back cc-back" onClick={back} aria-label="Back">
            <ChatIcon name="back" size={26} strokeWidth={2.2} />
          </button>
        </header>
        <div className="cc-scroll">
          {crew === undefined ? (
            <StateNote title="Loading…" />
          ) : (
            <StateNote kind="error" title="Couldn’t open this club">
              {error || 'You may no longer be in it.'}
            </StateNote>
          )}
        </div>
      </div>
    );

  const people = new Map(crew.members.map((p) => [p.id, p]));
  const hidden = new Set(crew.members.filter((p) => p.hidden).map((p) => p.id));
  const firstName = (id) => (people.has(id) ? personName(people.get(id)).split(' ')[0] : 'Former member');
  const nameOf = (id) => (id === meId ? 'You' : firstName(id));
  const shown = (messages ?? []).filter((m) => !hidden.has(m.senderId));
  const byId = new Map([...Object.values(quoted), ...shown].map((m) => [m.id, m]));
  const openCourse = (course) => nav('course', { course });
  const openPerson = (userId) => people.has(userId) && nav('user', { userId });
  const shared = { meId, nameOf, onChanged: load, onOpenCourse: openCourse };
  const others = crew.members.filter((p) => p.id !== meId && !p.hidden).length;
  const lastMine = [...shown].reverse().find((m) => m.senderId === meId && !m.pending)?.id;
  const pinShown = pinned.length ? pinned[pinAt % pinned.length] : null;
  const count = crew.members.length;
  const canSend = !!text.trim() && !busy;

  // Typing "@": suggest people in the club (not while editing: a tag tells
  // people when the message is sent).
  const typingTag = editing || tagShut ? null : activeTag(text, Math.min(caret, text.length));
  const suggestions = typingTag ? tagMatches(crew.members.filter((p) => p.id !== meId && !p.hidden), typingTag.query) : [];
  const tagSel = suggestions.length ? Math.min(tagAt, suggestions.length - 1) : 0;
  function pickTag(p) {
    const next = insertTag(text, Math.min(caret, text.length), p);
    setText(next.text);
    setCaret(next.caret);
    setPicked((list) => [...list.filter((x) => x.id !== p.id), p]);
    setTagAt(0);
    requestAnimationFrame(() => {
      input.current?.focus();
      input.current?.setSelectionRange(next.caret, next.caret);
    });
  }
  function onTagKey(e) {
    if (!suggestions.length) return false;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') setTagAt((tagSel + (e.key === 'ArrowDown' ? 1 : suggestions.length - 1)) % suggestions.length);
    else if (e.key === 'Enter' || e.key === 'Tab') pickTag(suggestions[tagSel]);
    else if (e.key === 'Escape') setTagShut(true);
    else return false;
    e.preventDefault();
    return true;
  }

  return (
    <div className={`cc ${keyboard ? 'cc-kb' : ''}`} ref={root}>
      <header className="cc-head">
        <BannerArt />
        <button className="hd-back cc-back" onClick={back} aria-label="Back">
          <ChatIcon name="back" size={26} strokeWidth={2.2} />
        </button>
        <button className="cc-club" onClick={() => nav('crewInfo', { crewId })} aria-label={`${crew.name}, ${count} members. Club info`}>
          <CrewBadge crew={crew} size={44} />
          <span className="cc-club-text">
            <strong>
              <span>{crew.name}</span>
              <svg className="cc-chev" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                <path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </strong>
            <em>
              {count} {count === 1 ? 'member' : 'members'}
            </em>
          </span>
        </button>
        <button className="cc-invite" onClick={() => setSheet('invite')}>
          <ChatIcon name="userPlus" size={20} strokeWidth={2} />
          Invite
        </button>
      </header>
      {pinShown && (
        <button className="cc-pinbar" onClick={openPin} aria-label={`Pinned message${pinned.length > 1 ? `s, ${(pinAt % pinned.length) + 1} of ${pinned.length}` : ''}. Tap to see it.`}>
          <ChatIcon name="pin" size={16} />
          <span>
            <em>{pinned.length > 1 ? `Pinned · ${(pinAt % pinned.length) + 1} of ${pinned.length}` : 'Pinned'}</em>
            <strong>
              {nameOf(pinShown.senderId)}: {pinText(pinShown)}
            </strong>
          </span>
        </button>
      )}

      <div className="cc-scroll" ref={scroller} onScroll={onScroll}>
        <div className="cc-list">
          {more && (
            <button className="cc-older" onClick={loadOlder} disabled={loadingOlder}>
              {loadingOlder ? 'Loading…' : 'Load earlier messages'}
            </button>
          )}
          {messages === null && <p className="cc-note">Loading…</p>}
          {messages?.length === 0 && !uploads.length && (
            <StateNote title={`Welcome to ${crew.name}`}>Say hi, share a round with +, or send a tournament for everyone to sign up.</StateNote>
          )}
          {groupMessages(shown).map(({ m, newDay, first, last }) => (
            <MessageRow
              key={m.id}
              m={m}
              newDay={newDay}
              first={first}
              last={last}
              mine={m.senderId === meId}
              person={people.get(m.senderId)}
              name={firstName(m.senderId)}
              quote={m.replyTo ? byId.get(m.replyTo) ?? { missing: true } : null}
              quoteName={(id) => nameOf(id)}
              flash={flash === m.id}
              meId={meId}
              hidden={hidden}
              shared={shared}
              profile={profile}
              onOpenLeague={onOpenLeague}
              onOpenPerson={openPerson}
              onMenu={() => setMenuFor(m)}
              onHeart={() => heart(m)}
              onReply={() => startReply(m)}
              onReactors={() => setReactorsFor(m)}
              onJump={jumpTo}
              seenLine={
                m.id === lastMine && seenBy(m, seen, meId, hidden).length > 0 ? seenText(seenBy(m, seen, meId, hidden), nameOf, others) : ''
              }
            />
          ))}
          {uploads.map((u) => (
            <UploadRow key={u.id} up={u} onCancel={() => dropUpload(u)} onRetry={() => runUpload(u)} />
          ))}
        </div>
      </div>

      <div className="cc-bottom">
        {newCount > 0 && (
          <button className="cc-newpill" onClick={toBottom}>
            <ChatIcon name="down" size={16} strokeWidth={2.2} />
            {newCount === 1 ? '1 new message' : `${newCount} new messages`}
          </button>
        )}
        {error && (
          <p className="cc-error" role="alert">
            {error}
            <button className="link" onClick={() => setError('')} aria-label="Dismiss">
              <ChatIcon name="close" size={16} />
            </button>
          </p>
        )}
        {(replyTo || editing) && (
          <div className="cc-replying">
            <span>
              <em>{editing ? 'Editing your message' : `Replying to ${nameOf(replyTo.senderId)}`}</em>
              <strong>{pinText(editing ?? replyTo)}</strong>
            </span>
            <button onClick={editing ? cancelEdit : () => setReplyTo(null)} aria-label={editing ? 'Stop editing' : 'Stop replying'}>
              <ChatIcon name="close" size={18} />
            </button>
          </div>
        )}
        {suggestions.length > 0 && (
          <ul className="cc-tags" role="listbox" aria-label="Tag someone" onMouseDown={(e) => e.preventDefault()}>
            {suggestions.map((p, i) => (
              <li key={p.id}>
                <button type="button" role="option" aria-selected={i === tagSel} onClick={() => pickTag(p)}>
                  <MemberAvatar person={p} id={p.id} />
                  <span>
                    <strong>{tagName(p)}</strong>
                    {p.username && p.displayName && <em>@{p.username}</em>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <form className="cc-compose" onSubmit={sendText}>
          <button type="button" className="cc-plus" onClick={() => setSheet('add')} aria-label="Share a photo, video, round, tournament, league or poll">
            <ChatIcon name="plus" size={24} strokeWidth={2} />
          </button>
          <div className="cc-field">
            <AutoGrow
              ref={input}
              value={text}
              onChange={(v) => {
                setText(v);
                setTagShut(false);
                setTagAt(0);
              }}
              onCaret={setCaret}
              onKey={onTagKey}
              onEnter={sendText}
              placeholder={editing ? 'Edit your message…' : 'Message… @ to tag'}
            />
            {!editing && (
              <button type="button" className="cc-gallery" onClick={() => gallery.current?.click()} aria-label="Send a photo or video">
                <ChatIcon name="gallery" size={23} strokeWidth={1.8} />
              </button>
            )}
            <button className="cc-send" disabled={!canSend} aria-label={editing ? 'Save' : 'Send'}>
              <ChatIcon name={editing ? 'check' : 'up'} size={20} strokeWidth={2.4} />
            </button>
          </div>
          <input ref={gallery} type="file" accept="image/*,video/*" hidden onChange={(e) => pickFile(e.target.files?.[0])} />
          <input ref={camera} type="file" accept="image/*,video/*" capture="environment" hidden onChange={(e) => pickFile(e.target.files?.[0])} />
        </form>
      </div>

      {portal(
        <>
          {sheet === 'add' && (
            <AddSheet
              onClose={() => setSheet(null)}
              onPick={(k) => {
                if (k === 'camera' || k === 'library') {
                  setSheet(null);
                  (k === 'camera' ? camera : gallery).current?.click();
                } else setSheet(k);
              }}
            />
          )}
          {sheet === 'poll' && <PollSheet onSend={send} onClose={() => setSheet(null)} />}
          {sheet === 'plan' && <PlanSheet onSend={send} onClose={() => setSheet(null)} />}
          {(sheet === 'tournament' || sheet === 'league') && <EventSheet kind={sheet} meId={meId} onSend={send} onClose={() => setSheet(null)} />}
          {sheet === 'invite' && <InviteSheet crew={crew} meId={meId} onClose={() => setSheet(null)} onAdded={() => loadCrew(crewId, meId).then(setCrew)} />}
          {media && <MediaSheet media={media} onReady={(w, h) => setMedia((x) => x && { ...x, width: w, height: h })} onSend={sendMedia} onClose={() => setMedia(null)} />}
          {menuFor && (
            <MessageMenu
              m={menuFor}
              meId={meId}
              mine={menuFor.senderId === meId}
              mineReaction={reactionTally(menuFor.reactions, meId).mine}
              seenLine={menuFor.senderId === meId ? seenText(seenBy(menuFor, seen, meId, hidden), nameOf, others) || 'Not seen yet' : ''}
              canEdit={canEdit(menuFor, meId)}
              canDelete={canDelete(menuFor, meId)}
              canCopy={!!copyText(menuFor)}
              pinFull={!menuFor.pinnedAt && pinned.length >= 3}
              name={firstName(menuFor.senderId)}
              onClose={() => setMenuFor(null)}
              onReact={(e) => react(menuFor, e)}
              onReply={() => startReply(menuFor)}
              onCopy={() => copy(menuFor)}
              onEdit={() => startEdit(menuFor)}
              onDelete={() => remove(menuFor)}
              onPin={() => pin(menuFor, !menuFor.pinnedAt)}
              onReport={() => report(menuFor)}
              onBlock={() => block(menuFor)}
            />
          )}
          {reactorsFor && (
            <ReactorsSheet
              m={shown.find((x) => x.id === reactorsFor.id) ?? reactorsFor}
              meId={meId}
              hidden={hidden}
              people={people}
              onRemove={(m) => react(m, reactionTally(m.reactions, meId).mine)}
              onClose={() => setReactorsFor(null)}
            />
          )}
        </>,
      )}
    </div>
  );
}

// Sheets are drawn on the page itself, over the bottom menu.
const portal = (node) => (typeof document === 'undefined' ? node : createPortal(node, document.body));

// The message box: grows with the text (up to about 6 lines). On a computer
// Enter sends and Shift+Enter starts a new line; on a phone Return is a new line.
const AutoGrow = forwardRef(function AutoGrow({ value, onChange, onEnter, onCaret, onKey, placeholder }, ref) {
  const own = useRef(null);
  const el = ref ?? own;
  useLayoutEffect(() => {
    const t = el.current;
    if (!t) return;
    t.style.height = 'auto';
    t.style.height = `${Math.min(t.scrollHeight, 132)}px`;
    t.style.overflowY = t.scrollHeight > 132 ? 'auto' : 'hidden';
  }, [value, el]);
  const fine = typeof window !== 'undefined' && window.matchMedia?.('(pointer: fine)').matches;
  return (
    <textarea
      ref={el}
      rows={1}
      value={value}
      maxLength={2000}
      placeholder={placeholder}
      aria-label="Message"
      onChange={(e) => {
        onChange(e.target.value);
        onCaret?.(e.target.selectionStart ?? e.target.value.length);
      }}
      onSelect={(e) => onCaret?.(e.target.selectionStart ?? e.target.value.length)}
      onKeyDown={(e) => {
        if (!e.nativeEvent.isComposing && onKey?.(e)) return;
        if (fine && e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
          e.preventDefault();
          onEnter();
        }
      }}
    />
  );
});

// One message: the date line over a day's first, avatar + name + time on the
// first of a group, the bubble (or photo, video, card), its quote when it's a
// reply, and the reaction pills. Long press = menu, double tap = heart,
// swipe right = reply.
function MessageRow(props) {
  const { m, newDay, first, last, mine, person, name, quote, quoteName, flash, meId, hidden, shared, profile, onOpenLeague, seenLine } = props;
  const { onMenu, onHeart, onReply, onReactors, onJump, onOpenPerson } = props;
  const row = useRef(null);
  const g = useRef(null);
  const lastTap = useRef(0);
  const [dx, setDx] = useState(0);

  // Gestures start anywhere on the message except its buttons, links and videos.
  const skip = (t) => t.closest('button, a, input, textarea, video, .cc-noges');
  function down(e) {
    if (m.pending || skip(e.target) || (e.pointerType === 'mouse' && e.button !== 0)) return;
    g.current = { x: e.clientX, y: e.clientY, dx: 0, dy: 0, long: false, moved: false, id: e.pointerId };
    g.current.timer = setTimeout(() => {
      if (!g.current || g.current.moved) return;
      g.current.long = true;
      navigator.vibrate?.(10);
      onMenu();
    }, 450);
  }
  function move(e) {
    const s = g.current;
    if (!s || s.id !== e.pointerId) return;
    s.dx = e.clientX - s.x;
    s.dy = e.clientY - s.y;
    if (Math.abs(s.dx) > 8 || Math.abs(s.dy) > 8) {
      s.moved = true;
      clearTimeout(s.timer);
    }
    if (s.dx > 0 && Math.abs(s.dx) > Math.abs(s.dy)) setDx(Math.min(80, s.dx * 0.8));
  }
  function up(e) {
    const s = g.current;
    g.current = null;
    if (!s) return;
    clearTimeout(s.timer);
    setDx(0);
    if (s.long) return;
    if (isReplySwipe(s.dx, s.dy)) return onReply();
    if (s.moved || e.type === 'pointercancel') return;
    const now = Date.now();
    if (now - lastTap.current < 320) {
      lastTap.current = 0;
      onHeart();
    } else lastTap.current = now;
  }

  const card = m.kind === 'plan' || m.kind === 'event' || m.kind === 'poll';
  const text = !card && m.kind !== 'photo' && m.kind !== 'video';
  const tally = reactionTally((m.reactions ?? []).filter((r) => !hidden.has(r.userId)), meId);
  const color = memberColor(m.senderId);

  return (
    <div
      id={`msg-${m.id}`}
      ref={row}
      className={`cc-row ${mine ? 'mine' : 'theirs'} ${first ? 'first' : ''} ${last ? 'last' : ''} ${flash ? 'flash' : ''} ${m.pending ? 'pending' : ''}`}
    >
      {newDay && (
        <div className="cc-day" role="separator">
          <span>{dayLabel(m.createdAt)}</span>
        </div>
      )}
      {first && !mine && (
        <p className="cc-from">
          <strong style={{ color }}>{name}</strong>
          <time>{timeOf(m.createdAt)}</time>
        </p>
      )}
      <div className="cc-line">
        {!mine && <span className="cc-avatar-slot">{first && <MemberAvatar person={person} id={m.senderId} />}</span>}
        <div
          className={`cc-msg ${card ? 'is-card' : ''} ${m.kind}`}
          style={dx ? { transform: `translateX(${dx}px)` } : undefined}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          onContextMenu={(e) => {
            if (!skip(e.target)) {
              e.preventDefault();
              onMenu();
            }
          }}
        >
          {dx > 0 && (
            <span className="cc-swipe-hint" style={{ opacity: Math.min(1, dx / 56) }} aria-hidden="true">
              <ChatIcon name="reply" size={18} />
            </span>
          )}
          {m.pinnedAt && (
            <span className="cc-pinned-tag">
              <ChatIcon name="pin" size={13} /> Pinned
            </span>
          )}
          {quote && !text && <Quote quote={quote} name={quoteName} onJump={onJump} mine={false} />}
          {m.kind === 'photo' && <ChatPhoto m={m} />}
          {m.kind === 'video' && <ChatVideo m={m} />}
          {m.kind === 'poll' && <PollCard m={m} {...shared} />}
          {(m.kind === 'plan' || m.kind === 'event') && <InviteCard m={m} {...shared} profile={profile} onOpenLeague={onOpenLeague} />}
          {text && (
            <div className="cc-bubble">
              {quote && <Quote quote={quote} name={quoteName} onJump={onJump} mine={mine} />}
              <p>
                {splitTags(m.body, m.data?.tags).map((p, i) =>
                  p.id ? (
                    <button key={i} className={`cc-tag ${p.id === meId ? 'me' : ''}`} onClick={() => onOpenPerson(p.id)}>
                      {p.text}
                    </button>
                  ) : (
                    <LinkedText key={i} text={p.text} />
                  ),
                )}
                {m.editedAt && <span className="cc-edited"> · Edited</span>}
              </p>
            </div>
          )}
          {(m.kind === 'photo' || m.kind === 'video') && caption(m) && (
            <div className="cc-bubble cc-caption">
              <p>
                <LinkedText text={caption(m)} />
              </p>
            </div>
          )}
          {tally.list.length > 0 && (
            <div className="cc-reacts">
              {tally.list.map((r) => (
                <button key={r.key} className={r.mine ? 'mine' : ''} onClick={onReactors} aria-label={`${r.key} ${r.count}. See who reacted`}>
                  <span className="cc-emoji">{r.key}</span>
                  {r.count > 1 && <span>{r.count}</span>}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      {seenLine && <p className="cc-seen">{seenLine}</p>}
    </div>
  );
}

const caption = (m) => (m.kind === 'video' ? m.data?.caption ?? '' : m.body && m.body !== 'Photo' ? m.body : '');

// Avatar beside someone else's messages: their photo, or their initials in
// their color.
function MemberAvatar({ person, id }) {
  const color = memberColor(id);
  const label = person ? personName(person) : '?';
  if (person?.avatarUrl) return <img className="cc-avatar" src={person.avatarUrl} alt="" />;
  const letters = label
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
  return (
    <span className="cc-avatar" style={{ color, background: `${color}1F` }} aria-hidden="true">
      {letters || '?'}
    </span>
  );
}

// The message a reply answers, inside the reply's bubble. Tap to jump to it.
function Quote({ quote, name, onJump, mine }) {
  if (quote.missing)
    return (
      <span className={`cc-quote ${mine ? 'on-dark' : ''}`}>
        <em>Original message deleted</em>
      </span>
    );
  return (
    <button className={`cc-quote ${mine ? 'on-dark' : ''}`} onClick={() => onJump(quote.id)}>
      <strong style={mine ? undefined : { color: memberColor(quote.senderId) }}>{name(quote.senderId)}</strong>
      <span>{pinText(quote)}</span>
    </button>
  );
}

function ChatPhoto({ m }) {
  const box = mediaBox(m.data?.width, m.data?.height);
  return (
    <figure className="cc-photo" style={{ width: box.width, aspectRatio: `${box.width} / ${box.height}` }}>
      {m.photoUrl ? <img src={m.photoUrl} alt="Photo" loading="lazy" /> : <span className="cc-media-missing">Photo</span>}
    </figure>
  );
}

// Only one video plays at a time.
let playing = null;

// A video: its cover with a play button and the length; tapping loads and
// plays it (never on its own). It pauses when scrolled away or when another
// starts; the player's own controls go full screen.
function ChatVideo({ m }) {
  const [on, setOn] = useState(false);
  const video = useRef(null);
  const wrap = useRef(null);
  const box = mediaBox(m.data?.width, m.data?.height);
  useEffect(() => {
    if (!on || !wrap.current || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) video.current?.pause();
    });
    io.observe(wrap.current);
    return () => io.disconnect();
  }, [on]);
  const onPlay = () => {
    if (playing && playing !== video.current) playing.pause();
    playing = video.current;
  };
  return (
    <figure ref={wrap} className="cc-video cc-noges" style={{ width: box.width, aspectRatio: `${box.width} / ${box.height}` }}>
      {on && m.videoUrl ? (
        <video ref={video} src={m.videoUrl} poster={m.posterUrl ?? undefined} controls autoPlay playsInline preload="auto" onPlay={onPlay} />
      ) : (
        <button className="cc-video-cover" onClick={() => m.videoUrl && setOn(true)} aria-label={`Play video, ${durationText(m.data?.duration)}`} disabled={!m.videoUrl}>
          {m.posterUrl ? <img src={m.posterUrl} alt="" loading="lazy" /> : <span className="cc-media-missing" />}
          <PlayIcon />
          {m.data?.duration > 0 && <span className="cc-duration">{durationText(m.data.duration)}</span>}
        </button>
      )}
    </figure>
  );
}

// A photo or video being sent: progress, Cancel, and Try again after a failure.
function UploadRow({ up, onCancel, onRetry }) {
  const box = mediaBox(up.width, up.height);
  const pct = Math.round((up.fraction ?? 0) * 100);
  const label = up.error ? up.error : up.stage === 'shrinking' ? `Getting the video ready… ${pct}%` : `Sending… ${pct}%`;
  return (
    <div className="cc-row mine first last pending">
      <div className="cc-line">
        <div className="cc-msg">
          <figure className="cc-upload" style={{ width: box.width, aspectRatio: `${box.width} / ${box.height}` }}>
            {up.kind === 'photo' ? <img src={up.preview} alt="" /> : <video src={videoPreview(up.preview)} muted playsInline preload="metadata" />}
            <span className="cc-upload-bar" aria-hidden="true">
              <i style={{ width: `${up.error ? 0 : pct}%` }} />
            </span>
          </figure>
          <p className="cc-upload-state" role="status">
            {label}
            {up.error ? (
              <>
                <button className="link" onClick={onRetry}>
                  Try again
                </button>
                <button className="link" onClick={onCancel}>
                  Remove
                </button>
              </>
            ) : (
              <button className="link" onClick={onCancel}>
                Cancel
              </button>
            )}
          </p>
        </div>
      </div>
    </div>
  );
}

// Message text with its links tappable. A link into Scribble (a sign-up or
// invite) opens right here in the app; anything else opens in the browser.
function LinkedText({ text }) {
  return splitLinks(text ?? '').map((p, i) => {
    if (!p.href) return p.text;
    const query = appLinkQuery(p.href);
    const open = (e) => {
      e.stopPropagation();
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
