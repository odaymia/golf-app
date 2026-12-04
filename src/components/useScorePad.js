import { useState } from 'react';
import { nextRow } from '../lib/scorePad.js';

// Which row the score buttons write to (every score entry screen).
// const scorePad = useScorePad(hole);  ...later...
// const pad = scorePad(keys, setScore, { hasScore, needsMine });
// keys: one per row on this hole, in order; setScore(key, value|null).
// A hole opens on the first row without a score; a score moves on to the next
// one that needs one. needsMine: rows I haven't entered myself (a second
// scorekeeper confirming someone else's numbers).
export function useScorePad(hole) {
  const [cursor, setCursor] = useState(null); // { hole, key, more }
  return (keys, setScore, { hasScore, needsMine = (k) => !hasScore(k) }) => {
    const here = cursor && cursor.hole === hole ? cursor : null;
    const key = here ? here.key : keys.find((k) => !hasScore(k));
    const activeKey = keys.includes(key) ? key : null;
    const put = (k, more = false) => setCursor({ hole, key: k, more });
    return {
      activeKey,
      more: !!here?.more,
      focus: (k) => put(k, here?.key === k && here.more),
      toggleMore: () => put(activeKey, !here?.more),
      close: () => put(null),
      reset: () => setCursor(null), // back to the first row without a score
      press(n) {
        if (activeKey == null) return;
        setScore(activeKey, n);
        put(nextRow(keys, activeKey, (k) => k !== activeKey && needsMine(k)));
      },
      clear() {
        if (activeKey == null) return;
        setScore(activeKey, null);
        put(activeKey);
      },
    };
  };
}
