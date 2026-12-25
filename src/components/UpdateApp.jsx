// "Update Scribble": this app is below the lowest version the owner allows
// (app_config 'min_app', supabase/app_version.sql). Checked at start, when the
// app comes back on screen, and every 30 minutes; it covers the whole app.
import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { supabase } from '../lib/supabase.js';
import { APP_STORE_URL, PLAY_STORE_URL } from '../lib/appLinks.js';
import { tooOld } from '../lib/appVersion.js';

async function loadMin() {
  const { data } = await supabase.from('app_config').select('value').eq('key', 'min_app').maybeSingle();
  return data?.value ?? null;
}

// Signed-out phones can't read app_config, so the check quietly finds nothing
// until sign-in (then the next check, at most 30 minutes or one reopen away).
export default function UpdateApp({ load = loadMin }) {
  const [old, setOld] = useState(false);
  useEffect(() => {
    let live = true;
    const check = () =>
      load()
        .then((min) => live && setOld(tooOld(min)))
        .catch(() => {}); // no signal: keep scoring
    check();
    const onShow = () => document.visibilityState === 'visible' && check();
    document.addEventListener('visibilitychange', onShow);
    const timer = setInterval(check, 30 * 60_000);
    return () => {
      live = false;
      document.removeEventListener('visibilitychange', onShow);
      clearInterval(timer);
    };
  }, [load]);
  if (!old) return null;
  const platform = Capacitor.getPlatform();
  const store = platform === 'ios' ? APP_STORE_URL : platform === 'android' ? PLAY_STORE_URL : null;
  return (
    <div className="update-app" role="alertdialog" aria-modal="true" aria-labelledby="update-app-h">
      <div className="update-app-card">
        <h2 id="update-app-h">Update Scribble</h2>
        <p>This version of Scribble is out of date, so it can't score everything right. Update to keep playing; your rounds and scores are saved.</p>
        {store ? (
          <a className="btn btn-primary btn-xl" href={store} target="_blank" rel="noreferrer">
            {platform === 'ios' ? 'Update in the App Store' : 'Update in Google Play'}
          </a>
        ) : (
          <button className="btn btn-primary btn-xl" onClick={() => location.reload()}>
            Get the latest version
          </button>
        )}
        {store && <p className="hint">Or use scribblegolfclub.com/app in {platform === 'ios' ? 'Safari' : 'Chrome'} until it's updated.</p>}
      </div>
    </div>
  );
}
