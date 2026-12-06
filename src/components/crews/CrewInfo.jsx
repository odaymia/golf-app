import { useCallback, useEffect, useRef, useState } from 'react';
import { addCrewMembers, deleteCrew, loadCrew, personName, removeCrewMember, updateCrew } from '../../lib/crews.js';
import Avatar from '../social/Avatar.jsx';
import PeoplePicker from './PeoplePicker.jsx';
import { CrewBadge } from './CrewsSection.jsx';
import { ActionButton, AppHeader, PageTitle, SectionHead, StateNote, YouChip } from '../ui.jsx';

// A club's people and settings. Anyone in it can add friends; the owner can
// rename it, change its picture, take people out and delete it.
export default function CrewInfo({ crewId, meId, nav, back, onGone }) {
  const [crew, setCrew] = useState(undefined);
  const [adding, setAdding] = useState(false);
  const [picked, setPicked] = useState([]);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const photo = useRef(null);

  const load = useCallback(
    () =>
      loadCrew(crewId, meId).then(
        (c) => {
          setCrew(c);
          setName(c?.name ?? '');
        },
        (e) => {
          setError(e.message);
          setCrew((c) => c ?? null);
        },
      ),
    [crewId, meId],
  );
  useEffect(() => {
    load();
  }, [load]);

  async function run(fn) {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (crew === undefined) return <div className="screen"><AppHeader back={{ label: 'Chat', onClick: back }} /><StateNote title="Loading…" /></div>;
  if (crew === null)
    return (
      <div className="screen">
        <AppHeader back={{ label: 'Back', onClick: back }} />
        <StateNote kind="error" title="Couldn’t open this club">{error || 'You may no longer be in it.'}</StateNote>
      </div>
    );

  const owner = crew.myRole === 'owner';
  const add = () =>
    run(async () => {
      await addCrewMembers(crew.id, picked.map((p) => p.id));
      setPicked([]);
      setAdding(false);
      await load();
    });
  const takeOut = (p) =>
    confirm(`Take ${personName(p)} out of ${crew.name}?`) &&
    run(async () => {
      await removeCrewMember(crew.id, p.id);
      await load();
    });
  const leave = () =>
    confirm(`Leave ${crew.name}? You won’t see its chat any more.`) &&
    run(async () => {
      await removeCrewMember(crew.id, meId);
      onGone();
    });
  const remove = () =>
    confirm(`Delete ${crew.name} and its whole chat for everyone? This can’t be undone.`) &&
    run(async () => {
      await deleteCrew(crew.id);
      onGone();
    });
  const rename = () => run(async () => {
    await updateCrew(crew, { name: name.trim(), meId });
    await load();
  });
  const newPhoto = (f) =>
    f &&
    run(async () => {
      await updateCrew(crew, { name: crew.name, photoFile: f, meId });
      await load();
    });

  return (
    <div className="screen crew-info">
      <AppHeader back={{ label: 'Chat', onClick: back }} />
      <div className="crew-info-top">
        <CrewBadge crew={crew} size={72} />
        <PageTitle stop={false} sub={`Private club · ${crew.members.length} ${crew.members.length === 1 ? 'member' : 'members'}`}>
          {crew.name}
        </PageTitle>
      </div>

      <SectionHead
        action={
          <button className="btn btn-ghost outline" onClick={() => setAdding((a) => !a)}>
            {adding ? 'Cancel' : '+ Add people'}
          </button>
        }
      >
        Members
      </SectionHead>
      {adding && (
        <div className="crew-adding">
          <PeoplePicker meId={meId} picked={picked} onChange={setPicked} skip={crew.members.map((p) => p.id)} />
          <ActionButton onClick={add} disabled={busy || !picked.length}>
            {picked.length ? `Add ${picked.length} to the club` : 'Pick people to add'}
          </ActionButton>
        </div>
      )}
      <ul className="crew-members">
        {crew.members.map((p) => (
          <li key={p.id}>
            <button className="crew-member" onClick={() => p.id !== meId && nav('user', { userId: p.id })}>
              <Avatar profile={p} size={40} />
              <span>
                <strong>
                  {personName(p)} {p.id === meId && <YouChip />}
                </strong>
                {p.role === 'owner' && <em>Started the club</em>}
              </span>
            </button>
            {owner && p.id !== meId && (
              <button className="link small-link" onClick={() => takeOut(p)} disabled={busy}>
                Remove
              </button>
            )}
          </li>
        ))}
      </ul>

      {owner && (
        <>
          <SectionHead>Club details</SectionHead>
          <label className="field">
            <span>Name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
          </label>
          {name.trim() && name.trim() !== crew.name && (
            <button className="btn btn-primary" onClick={rename} disabled={busy}>
              Save name
            </button>
          )}
          <button className="btn btn-ghost outline crew-photo-btn" onClick={() => photo.current?.click()} disabled={busy}>
            {crew.photoUrl ? 'Change picture' : 'Add a picture'}
          </button>
          <input ref={photo} type="file" accept="image/*" hidden onChange={(e) => newPhoto(e.target.files?.[0])} />
        </>
      )}

      {error && <StateNote kind="error">{error}</StateNote>}
      <div className="crew-leave">
        <button className="btn btn-ghost outline danger" onClick={leave} disabled={busy}>
          Leave the club
        </button>
        {owner && (
          <button className="btn btn-ghost outline danger" onClick={remove} disabled={busy}>
            Delete the club
          </button>
        )}
      </div>
    </div>
  );
}
