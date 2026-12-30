// Right after the first sign-in, before the app opens: name and username are
// required, so Feed, Clubs and Profile work from the start. The username is
// saved first: if that fails they're still on this screen (App lets someone
// in once their golf profile has a name).
import { useEffect, useRef, useState } from 'react';
import { saveProfile } from '../lib/account.js';
import { parseIndex } from '../lib/roundSetup.js';
import { getPublicProfile, savePublicProfile, uploadAvatar } from '../lib/social.js';
import Avatar from './social/Avatar.jsx';
import HomeCoursePicker from './HomeCoursePicker.jsx';
import UsernameField, { useUsername } from './UsernameField.jsx';
import { Logo } from './ui.jsx';

export default function CreateProfile({ user, profile, onSaved }) {
  const [before, setBefore] = useState(undefined); // saved by an earlier try (undefined = checking)
  useEffect(() => {
    getPublicProfile(user.id).then(setBefore, () => setBefore(null));
  }, [user.id]);
  if (before === undefined) return <div className="screen" />;
  return <Form user={user} profile={profile} before={before} onSaved={onSaved} />;
}

function Form({ user, profile, before, onSaved }) {
  const [name, setName] = useState(before?.displayName ?? '');
  const [indexText, setIndexText] = useState('');
  const [home, setHome] = useState(before?.homeCourse ? { name: before.homeCourse, key: before.homeCourseKey, place: before.homeCoursePlace } : null);
  const [photo, setPhoto] = useState({ path: before?.avatarPath ?? null, url: before?.avatarUrl ?? null });
  const [busy, setBusy] = useState(''); // '' | 'photo' | 'save'
  const [error, setError] = useState('');
  const file = useRef(null);
  const username = useUsername({ meId: user.id, name, current: before?.username });

  async function pickPhoto(f) {
    if (!f) return;
    setBusy('photo');
    setError('');
    try {
      const path = await uploadAvatar(user.id, f);
      setPhoto({ path, url: URL.createObjectURL(f) });
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy('');
    }
  }

  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    if (!name.trim()) return setError('Enter your name.');
    const wrong = username.problem();
    if (wrong) return setError(wrong);
    const index = parseIndex(indexText);
    if (index === null) return setError('Handicap index should be a number like 12.4, or +2.1 for a plus.');
    setBusy('save');
    setError('');
    try {
      await savePublicProfile(user.id, {
        username: username.value,
        displayName: name,
        bio: before?.bio ?? '',
        avatarPath: photo.path,
        homeCourse: home?.name ?? '',
        homeCourseKey: home?.key ?? null,
        homeCoursePlace: home?.place ?? '',
      });
      onSaved(
        await saveProfile(user, {
          name,
          ghinNumber: profile?.ghinNumber ?? '',
          homeCourse: home?.name ?? '',
          index: indexText.trim() === '' ? null : index,
        }),
      );
    } catch (err) {
      if (/is taken/.test(err.message)) username.markTaken();
      setError(err.message);
      setBusy('');
    }
  }

  return (
    <div className="screen onb">
      <header className="onb-top">
        <span />
        <Logo />
        <span />
      </header>
      <h1 className="onb-title">Create your profile</h1>
      <p className="onb-sub">This is how your friends see you on scorecards, leaderboards and the feed.</p>
      <form className="onb-form" onSubmit={submit} noValidate>
        <div className="onb-photo">
          <Avatar profile={{ avatarUrl: photo.url, displayName: name }} size={60} />
          <input ref={file} type="file" accept="image/*" hidden onChange={(e) => pickPhoto(e.target.files[0])} />
          <button type="button" className="btn btn-ghost" onClick={() => file.current.click()} disabled={!!busy}>
            {busy === 'photo' ? 'Adding…' : photo.url ? 'Change photo' : 'Add a photo'}
          </button>
        </div>
        <label className="field">
          <span>Name</span>
          <input value={name} placeholder="First and last" autoComplete="name" autoCapitalize="words" onChange={(e) => setName(e.target.value)} />
        </label>
        <UsernameField username={username} disabled={busy === 'save'} />
        <h2 className="onb-optional">Optional</h2>
        <label className="field">
          <span>Handicap index</span>
          <input inputMode="decimal" value={indexText} placeholder="e.g. 12.4" onChange={(e) => setIndexText(e.target.value)} />
        </label>
        <div className="field">
          <span>Home course</span>
          <HomeCoursePicker value={home} onChange={setHome} disabled={busy === 'save'} />
        </div>
        {error && (
          <p className="search-error" role="alert">
            {error}
          </p>
        )}
        <button className="act act-pine" disabled={!!busy || username.status === 'checking'}>
          <span>{busy === 'save' ? 'Saving…' : 'Create my profile'}</span>
        </button>
      </form>
    </div>
  );
}
