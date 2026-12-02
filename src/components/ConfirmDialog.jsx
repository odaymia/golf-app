import { useEffect, useRef } from 'react';

// A small "are you sure?" popup over the screen with two big buttons.
// danger: the yes button is red. Tapping outside or Escape counts as no.
export default function ConfirmDialog({ title, message, yes = 'Yes', no = 'No', danger = false, busy = false, onYes, onNo }) {
  const noRef = useRef(null);
  useEffect(() => {
    noRef.current?.focus();
    const key = (e) => e.key === 'Escape' && !busy && onNo();
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [busy, onNo]);

  return (
    <div className="confirm-backdrop" onClick={() => !busy && onNo()}>
      <div className="confirm-box" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" onClick={(e) => e.stopPropagation()}>
        <h3 id="confirm-title">{title}</h3>
        {message && <p>{message}</p>}
        <div className="confirm-actions">
          <button className={`btn full ${danger ? 'btn-danger' : 'btn-primary'}`} disabled={busy} onClick={onYes}>
            {busy ? 'Working…' : yes}
          </button>
          <button ref={noRef} className="btn btn-ghost outline full" disabled={busy} onClick={onNo}>
            {no}
          </button>
        </div>
      </div>
    </div>
  );
}
