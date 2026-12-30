import { clubsReady } from '../../lib/clubs.js';
import { Icon } from '../ui.jsx';
import { useEffect, useState } from 'react';
import { signOut } from '../../lib/account.js';
import { DEFAULT_PRIVACY, getPrivacy, savePrivacy } from '../../lib/social.js';
import { clearRecent } from '../../lib/searchHistory.js';
import Profile, { BlockedAccounts, DeleteAccount, SavedPlayers } from '../Profile.jsx';
import { Switch } from '../controls.jsx';
import { aiRecapAllowed, setAiRecapAllowed } from '../../lib/aiConsent.js';
import BillingSettings from './BillingSettings.jsx';
import { plansLive } from '../../lib/plans.js';
import { NOTIFY_GROUPS, notifySummary } from '../../lib/notifySettings.js';
import { pushState, startPush } from '../../lib/pushNotifications.js';
import { openTour } from '../../lib/tour.js';
import { openGuide } from '../../lib/guides.js';

// The settings menu (on your profile): sections of rows like other social
// apps; each row opens its own page.
export default function Settings({ user, profile, onSaved, onBack, onOpenSocial, onNewClub }) {
  // Offered only once club accounts are in the database (clubs.sql).
  const [clubsOn, setClubsOn] = useState(false);
  useEffect(() => {
    clubsReady().then(setClubsOn, () => {});
  }, []);
  const [page, setPage] = useState('menu');
  const [privacy, setPrivacy] = useState(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [aiOk, setAiOk] = useState(aiRecapAllowed);

  useEffect(() => {
    getPrivacy(user.id)
      .then(setPrivacy)
      .catch(() => setPrivacy({ ...DEFAULT_PRIVACY, unavailable: true }));
  }, [user.id]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [page]);

  // Save one setting right away; undo the switch if it fails.
  async function change(patch) {
    const before = privacy;
    setPrivacy((p) => ({ ...p, ...patch }));
    setError('');
    try {
      await savePrivacy(user.id, patch);
    } catch (e) {
      setPrivacy(before);
      setError(e.message);
    }
  }

  const back = () => {
    setError('');
    setPage('menu');
  };

  if (page === 'golf')
    return <Profile user={user} profile={profile} onSaved={onSaved} onBack={back} golfOnly />;
  if (page !== 'menu') {
    const titles = {
      privacy: 'Account privacy',
      messages: 'Messages',
      comments: 'Comments',
      likes: 'Likes',
      handicap: 'Handicap index',
    stats: 'Stats',
      notifications: 'Notifications',
      blocked: 'Blocked accounts',
      players: 'My players',
      delete: 'Delete account',
      billing: 'Plan & billing',
    };
    return (
      <div className="screen settings">
        <div className="topbar">
          <button className="btn btn-ghost" onClick={back}>
            ‹ Settings
          </button>
          <h1>{titles[page]}</h1>
          <span />
        </div>
        {error && <div className="card error-box">{error}</div>}
        {privacy?.unavailable && ['privacy', 'messages', 'comments', 'likes', 'notifications', 'handicap', 'stats'].includes(page) && (
          <div className="card warn-box">These settings aren&apos;t available yet. Try again later.</div>
        )}
        {page === 'billing' ? <BillingSettings /> : privacy && <SettingsPage page={page} privacy={privacy} change={change} user={user} />}
      </div>
    );
  }

  const label = {
    everyone: 'Everyone',
    following: 'People you follow',
    followers: 'Your followers',
    none: 'No one',
  };

  return (
    <div className="screen settings">
      <div className="topbar">
        <button className="btn btn-ghost" onClick={onBack}>
          ‹ Back
        </button>
        <h1>Settings</h1>
        <span />
      </div>

      <Group title="How others see you">
        <Row label="Account privacy" value={privacy ? (privacy.isPrivate ? 'Private' : 'Public') : ''} onClick={() => setPage('privacy')} />
        <Row label="Messages" value={privacy ? label[privacy.allowMessages] : ''} onClick={() => setPage('messages')} />
        <Row label="Comments" value={privacy ? label[privacy.allowComments] : ''} onClick={() => setPage('comments')} />
        <Row label="Handicap index" value={privacy ? (privacy.shareHandicap ? 'Shared' : 'Hidden') : ''} onClick={() => setPage('handicap')} />
        <Row label="Stats" value={privacy ? (privacy.shareStats ? 'Shared' : 'Hidden') : ''} onClick={() => setPage('stats')} />
        <Row label="Likes" value={privacy ? (privacy.hideLikeCounts ? 'Counts hidden' : 'Counts shown') : ''} onClick={() => setPage('likes')} />
        <Row label="Blocked accounts" onClick={() => setPage('blocked')} />
      </Group>

      <Group title="Notifications">
        <Row label="Notifications" value={privacy ? notifySummary(privacy.notify) : ''} onClick={() => setPage('notifications')} />
      </Group>

      <Group title="Golf">
        <Row label="Golf profile" value="Name, handicap, home course" onClick={() => setPage('golf')} />
        <Row label="My players" value="People you play with" onClick={() => setPage('players')} />
        <Row
          label="AI round recaps"
          value={aiOk ? 'Allowed' : 'Ask first'}
          onClick={() => {
            if (aiOk) {
              if (!confirm('Stop sending rounds to the AI for recaps? You’ll be asked again after your next round.')) return;
              setAiRecapAllowed(false);
              setAiOk(false);
              setNote('AI round recaps will ask first.');
            } else setNote('After your next round, the recap card asks before anything is sent to the AI.');
          }}
        />
        {onNewClub && clubsOn && <Row label="Set up a course account" value="For golf course staff" onClick={onNewClub} />}
        {plansLive() && <Row label="Plan & billing" value="Club plan, receipts" onClick={() => setPage('billing')} />}
      </Group>

      <Group title="Your activity">
        <Row label="Saved" onClick={() => onOpenSocial('saved')} />
        <Row
          label="Clear search history"
          onClick={() => {
            if (!confirm('Clear your search history?')) return;
            clearRecent(user.id);
            setNote('Search history cleared.');
          }}
        />
      </Group>

      <Group title="Support and about">
        <Row label="How-to guides" value="Rounds, tournaments, leagues" onClick={() => openGuide()} />
        <Row label="Take the tour" value="A quick look at what's here" onClick={openTour} />
        <Row label="Report a problem" href="mailto:support@scribblegolfclub.com?subject=Problem%20in%20Scribble%20Golf%20Club" />
        <Row label="Terms of use" href="https://scribblegolfclub.com/terms/" />
        <Row label="Privacy policy" href="https://scribblegolfclub.com/privacy/" />
      </Group>

      <Group title="Account">
        <p className="settings-signed-in muted small">Signed in as {user.email}</p>
        <Row label="Sign out" onClick={() => confirm('Sign out of Scribble Golf Club?') && signOut()} />
        <Row label="Delete account" danger onClick={() => setPage('delete')} />
      </Group>
      {note && <p className="share-status">{note}</p>}
      <p className="muted small center settings-version">Scribble Golf Club</p>
    </div>
  );
}

function Group({ title, children }) {
  return (
    <section className="settings-group">
      <h3>{title}</h3>
      <div className="settings-list">{children}</div>
    </section>
  );
}

function Row({ label, value, onClick, href, danger }) {
  const inner = (
    <>
      <span className="settings-label">{label}</span>
      {value && <span className="settings-value">{value}</span>}
      <Icon name="next" size={18} className="settings-chev" />
    </>
  );
  return href ? (
    <a className={`settings-row ${danger ? 'danger' : ''}`} href={href} target={href.startsWith('http') ? '_blank' : undefined} rel="noreferrer">
      {inner}
    </a>
  ) : (
    <button className={`settings-row ${danger ? 'danger' : ''}`} onClick={onClick}>
      {inner}
    </button>
  );
}

function Choice({ value, options, onChange, disabled }) {
  return (
    <div className="settings-list">
      {options.map(([v, label, help]) => (
        <button key={v} className="settings-row choice" onClick={() => onChange(v)} disabled={disabled} aria-pressed={value === v}>
          <span className="settings-label">
            {label}
            {help && <em>{help}</em>}
          </span>
          <i className={`pick-dot ${value === v ? 'on' : ''}`} aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}

function Toggle({ label, help, checked, onChange, disabled }) {
  return (
    <div className="settings-row toggle-row">
      <span className="settings-label">
        {label}
        {help && <em>{help}</em>}
      </span>
      <Switch checked={checked} onChange={onChange} disabled={disabled} label={label} />
    </div>
  );
}

function SettingsPage({ page, privacy, change, user }) {
  const off = !!privacy.unavailable;
  switch (page) {
    case 'privacy':
      return (
        <section className="settings-group">
          <div className="settings-list">
            <Toggle label="Private account" checked={privacy.isPrivate} disabled={off} onChange={(v) => change({ isPrivate: v })} />
          </div>
          <p className="settings-help">
            {privacy.isPrivate
              ? 'Only followers you approve can see your photos and videos. New followers send a request you can confirm or delete in Notifications. Your profile name, photo and bio are still visible.'
              : 'Anyone on Scribble can see your photos and videos. Turn this on to approve who follows you.'}
          </p>
          {privacy.isPrivate && (
            <p className="settings-help">Switching back to public automatically accepts everyone who has asked to follow you.</p>
          )}
        </section>
      );
    case 'messages':
      return (
        <section className="settings-group">
          <h3>Who can send you new messages</h3>
          <Choice
            value={privacy.allowMessages}
            disabled={off}
            onChange={(v) => change({ allowMessages: v })}
            options={[
              ['everyone', 'Everyone'],
              ['following', 'Only people you follow'],
              ['none', 'No one', 'You can still message others.'],
            ]}
          />
          <p className="settings-help">Blocked accounts can never message you.</p>
          <div className="settings-list settings-gap">
            <Toggle
              label="Read receipts"
              help="Let people see when you’ve read their messages."
              checked={privacy.readReceipts}
              disabled={off}
              onChange={(v) => change({ readReceipts: v })}
            />
          </div>
          <p className="settings-help">
            {privacy.readReceipts
              ? 'People see “Seen” once you’ve read their messages.'
              : 'People won’t see when you’ve read their messages, and you won’t see when they’ve read yours.'}
          </p>
        </section>
      );
    case 'comments':
      return (
        <section className="settings-group">
          <h3>Who can comment on your posts</h3>
          <Choice
            value={privacy.allowComments}
            disabled={off}
            onChange={(v) => change({ allowComments: v })}
            options={[
              ['everyone', 'Everyone'],
              ['followers', 'Your followers'],
              ['none', 'No one', 'Turns comments off on all your posts.'],
            ]}
          />
        </section>
      );
    case 'likes':
      return (
        <section className="settings-group">
          <div className="settings-list">
            <Toggle
              label="Hide like counts"
              help="Others won’t see how many likes your posts get. You still will."
              checked={privacy.hideLikeCounts}
              disabled={off}
              onChange={(v) => change({ hideLikeCounts: v })}
            />
          </div>
        </section>
      );
    case 'handicap':
      return (
        <section className="settings-group">
          <div className="settings-list">
            <Toggle
              label="Share my handicap index"
              checked={privacy.shareHandicap}
              disabled={off}
              onChange={(v) => change({ shareHandicap: v })}
            />
          </div>
          <p className="settings-help">
            {privacy.shareHandicap
              ? 'When a friend adds you to a round, your handicap index fills in automatically. Your GHIN number is never shared.'
              : 'Friends adding you to a round will type your index themselves.'}
          </p>
        </section>
      );
    case 'stats':
      return (
        <section className="settings-group">
          <div className="settings-list">
            <Toggle label="Show my stats on my profile" checked={privacy.shareStats} disabled={off} onChange={(v) => change({ shareStats: v })} />
          </div>
          <p className="settings-help">
            {privacy.shareStats
              ? 'Golfers who can see your profile also see your stats, your latest rounds (course, date and score) and your career accolades. If your account is private, only your followers do.'
              : 'Only you can see your stats, latest rounds and accolades.'}
          </p>
        </section>
      );
    case 'notifications':
      return <NotificationSettings privacy={privacy} change={change} off={off} />;
    case 'blocked':
      return <BlockedAccounts meId={user.id} />;
    case 'players':
      return <SavedPlayers />;
    case 'delete':
      return <DeleteAccount userId={user.id} />;
    default:
      return null;
  }
}

// A switch for each kind of notification. They count for the app and for
// phone alerts alike.
function NotificationSettings({ privacy, change, off }) {
  const [phone, setPhone] = useState('none'); // this iPhone's own switch (pushState)
  useEffect(() => {
    pushState().then(setPhone);
  }, []);
  return (
    <>
      {phone === 'prompt' && (
        <div className="card">
          <p>Alerts aren’t on for this iPhone yet.</p>
          <button className="btn btn-primary full" onClick={() => startPush().then(pushState).then(setPhone)}>
            Turn on alerts
          </button>
        </div>
      )}
      {phone === 'denied' && (
        <div className="card warn-box">
          Alerts are turned off for Scribble on this iPhone. To get them, open your iPhone’s Settings → Apps → Scribble → Notifications and turn on Allow
          Notifications.
        </div>
      )}
      {NOTIFY_GROUPS.map((g) => (
        <section key={g.title} className="settings-group">
          <h3>{g.title}</h3>
          <div className="settings-list">
            {g.rows.map((r) => (
              <Toggle
                key={r.key}
                label={r.label}
                help={r.help}
                checked={privacy.notify[r.key]}
                disabled={off}
                onChange={(v) => change({ notify: { ...privacy.notify, [r.key]: v } })}
              />
            ))}
          </div>
          {g.title === 'Messages' && (
            <p className="settings-help">To hear from a club only when someone tags you, turn Club chats off and leave tags on.</p>
          )}
        </section>
      ))}
      <p className="settings-help">
        Off means no phone alert and nothing in your Notifications list. Follow requests always show there so you can answer them, and league invites still wait on
        your Golf home screen.
      </p>
    </>
  );
}
