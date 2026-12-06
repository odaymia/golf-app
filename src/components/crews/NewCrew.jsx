import { useState } from 'react';
import { createCrew } from '../../lib/crews.js';
import PeoplePicker from './PeoplePicker.jsx';
import { ActionButton, AppHeader, PageTitle, StateNote } from '../ui.jsx';

// Start a club: a name and the friends in it. Free.
export default function NewCrew({ meId, back, onCreated }) {
  const [name, setName] = useState('');
  const [picked, setPicked] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function create() {
    setBusy(true);
    setError('');
    try {
      onCreated(await createCrew(name.trim(), picked.map((p) => p.id)));
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }

  return (
    <div className="screen crew-new-screen">
      <AppHeader back={{ label: 'Back', onClick: back }} />
      <PageTitle sub="A private group for your golf friends, with its own chat. Only people in the club see it.">New club</PageTitle>
      <label className="field">
        <span>Club name</span>
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="e.g. Saturday Crew" autoFocus />
      </label>
      <h2 className="crew-h">Who’s in it?</h2>
      <PeoplePicker meId={meId} picked={picked} onChange={setPicked} />
      {error && <StateNote kind="error">{error}</StateNote>}
      {/* In the page, held just above the bottom menu (a .dock would sit under it). */}
      <div className="crew-go">
        <ActionButton onClick={create} disabled={busy || !name.trim()}>
          {busy ? 'Making it…' : !name.trim() ? 'Give the club a name first' : picked.length ? `Make the club with ${picked.length} ${picked.length === 1 ? 'friend' : 'friends'}` : 'Make the club'}
        </ActionButton>
      </div>
    </div>
  );
}
