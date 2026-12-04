import { useState } from 'react';
import { ActionButton } from './ui.jsx';

// "End this round?" for a casual round, opened from the top of any of its
// tabs. onEnd marks it final (it throws when the phone couldn't save it).
export default function EndRound({ complete, holes, finished, shared, onEnd, onClose }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function end() {
    setBusy(true);
    setError('');
    try {
      await onEnd();
    } catch (e) {
      console.error('Save failed', e);
      setError('This phone couldn’t save the round as final. Try again.');
      setBusy(false);
    }
  }
  return (
    <div className="sheet-backdrop" onClick={busy ? undefined : onClose} onKeyDown={(e) => e.key === 'Escape' && !busy && onClose()}>
      <div className="sheet end-sheet" role="dialog" aria-modal="true" aria-labelledby="end-title" onClick={(e) => e.stopPropagation()}>
        <h2 id="end-title">End this round?</h2>
        <p>
          {finished
            ? `All ${holes} holes are scored.`
            : complete
              ? `Only ${complete} of ${holes} holes have every score.`
              : 'No hole has every score yet.'}
          {shared && ' This ends it for everyone in the round.'} You can still fix a score after.
        </p>
        {error && (
          <p className="pad-note" role="alert">
            {error}
          </p>
        )}
        <ActionButton autoFocus disabled={busy} onClick={end}>
          {finished ? 'End round' : 'End round early'}
        </ActionButton>
        <button className="text-btn" disabled={busy} onClick={onClose}>
          Keep playing
        </button>
      </div>
    </div>
  );
}
