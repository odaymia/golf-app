// A small card on Golf when a newer iPhone version is in the App Store
// (lib/newVersion.js). They can close it; it never blocks anything. Home leaves
// it out while there's a round today, so nobody updates on the first tee.
import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { APP_STORE_URL } from '../lib/appLinks.js';
import { closeNewVersion, newVersion } from '../lib/newVersion.js';
import { Icon } from './ui.jsx';

const check = async () => (Capacitor.getPlatform() === 'ios' ? newVersion() : null);

export default function NewVersion({ load = check }) {
  const [version, setVersion] = useState(null);
  useEffect(() => {
    let live = true;
    const run = () => load().then((v) => live && setVersion(v));
    run();
    const onShow = () => document.visibilityState === 'visible' && run();
    document.addEventListener('visibilitychange', onShow);
    return () => {
      live = false;
      document.removeEventListener('visibilitychange', onShow);
    };
  }, [load]);
  if (!version) return null;
  return (
    <section className="new-version" aria-label="New version">
      <div>
        <strong>A new version of Scribble is ready</strong>
        <a href={APP_STORE_URL} target="_blank" rel="noreferrer">
          Update in the App Store
        </a>
      </div>
      <button
        onClick={() => {
          closeNewVersion(version);
          setVersion(null);
        }}
        aria-label="Not now"
      >
        <Icon name="close" size={20} />
      </button>
    </section>
  );
}
