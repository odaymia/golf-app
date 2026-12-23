import { useEffect, useRef, useState } from 'react';
import { activeMention, insertMention, splitMentions } from '../../lib/mentions.js';
import { findProfileByUsername, mentionCandidates } from '../../lib/social.js';
import Avatar from './Avatar.jsx';

// Comments and captions with @mentions as links to the profile.
export function MentionText({ text, nav }) {
  async function open(e, username) {
    e.stopPropagation(); // a long caption folds when tapped
    try {
      const p = await findProfileByUsername(username);
      if (p) nav('user', { userId: p.id });
    } catch {
      // unknown name: nothing to open
    }
  }
  return splitMentions(text).map((part, i) =>
    part.mention ? (
      <button key={i} className="mention" onClick={(e) => open(e, part.mention)}>
        {part.text}
      </button>
    ) : (
      <span key={i}>{part.text}</span>
    ),
  );
}

// A text box that suggests people after "@" (friends first) and inserts
// the chosen @username.
// multiline = a text area (a post's caption).
export function MentionInput({ inputRef: given, meId, value, onChange, placeholder, multiline = false, maxLength = 1000, ...rest }) {
  const own = useRef(null);
  const inputRef = given ?? own;
  const Box = multiline ? 'textarea' : 'input';
  const [caret, setCaret] = useState(0);
  const [people, setPeople] = useState([]);
  const [focused, setFocused] = useState(false);
  const active = focused ? activeMention(value, caret) : null;
  const query = active?.query ?? null;

  useEffect(() => {
    if (query === null) return setPeople([]);
    let live = true;
    const t = setTimeout(() => mentionCandidates(meId, query).then((list) => live && setPeople(list)).catch(() => {}), query ? 200 : 0);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [query, meId]);

  function pick(p) {
    const next = insertMention(value, caret, p.username);
    onChange(next.text);
    setCaret(next.caret);
    requestAnimationFrame(() => {
      const el = inputRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(next.caret, next.caret);
    });
  }

  const track = (e) => setCaret(e.target.selectionStart ?? e.target.value.length);

  return (
    <div className="mention-box">
      {active && people.length > 0 && (
        <ul className="mention-menu" role="listbox" onMouseDown={(e) => e.preventDefault()}>
          {people.map((p) => (
            <li key={p.id}>
              <button type="button" role="option" onClick={() => pick(p)}>
                <Avatar profile={p} size={28} />
                <span>
                  <strong>{p.username}</strong>
                  {p.displayName && <em>{p.displayName}</em>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <Box
        {...rest}
        ref={inputRef}
        value={value}
        placeholder={placeholder}
        maxLength={maxLength}
        autoComplete="off"
        onChange={(e) => {
          onChange(e.target.value);
          track(e);
        }}
        onKeyUp={track}
        onClick={track}
        onFocus={(e) => {
          setFocused(true);
          track(e);
        }}
        onBlur={() => setTimeout(() => setFocused(false), 150)}
      />
    </div>
  );
}
