import UpdateApp from './components/UpdateApp.jsx';
import { useEffect, useRef, useState } from 'react';
import Home from './components/Home.jsx';
import Setup from './components/Setup.jsx';
import Play from './components/Play.jsx';
import SignIn from './components/SignIn.jsx';
import CreateProfile from './components/CreateProfile.jsx';
import UsernamePrompt from './components/UsernamePrompt.jsx';
import PushAskHost, { askAboutAlerts } from './components/PushAsk.jsx';
import { JoinSheet } from './components/golf/parts.jsx';
import League from './components/League.jsx';
import NewLeague from './components/league/NewLeague.jsx';
import NewTournament from './components/tournament/NewTournament.jsx';
import ClubPage, { NewClub } from './components/ClubPage.jsx';
import { claimMyInvites, createLeague, createTournament, discardTournament, joinLeague } from './lib/leagueApi.js';
import SignUpScreen from './components/SignUpScreen.jsx';
import { CasualRounds, Leagues, Tournaments } from './components/golf/MyGolf.jsx';
import BottomNav from './components/BottomNav.jsx';
import Settings from './components/settings/Settings.jsx';
import { useUnreadNotifications } from './components/useUnreadNotifications.js';
import Social from './components/social/Social.jsx';
import { getRound, saveRound } from './lib/storage.js';
// Shared casual rounds: every player's phone, each foursome scoring its own.
import { forget, pullRound, shareRound, trackLocal } from './lib/casualRounds.js';
import { applyEntries, firstOpenHole, myGroupIds } from './lib/casualSync.js';
import { getSession, loadProfile, onAuthChange } from './lib/account.js';
// Where the player is (a casual round, or a league/tournament round they're
// scoring), kept on the phone so closing the app and opening it again goes
// straight back there.
import { readPlace, writePlace } from './lib/place.js';
import { logEvent, logVisit, startHeartbeat } from './lib/usage.js';
import { readBillingTestParam } from './lib/plans.js';
import { checkStorefront, saveCheckoutResult, syncPlansSwitch } from './lib/billing.js';
import { readInstructorLink, saveSubscribeResult, syncPaymentsSwitch } from './lib/instructor/payments.js';
import { watchLiveLeaderboardTokens } from './lib/liveActivity.js';
import { onPushTap, pushState, startPush, watchPushTaps } from './lib/pushNotifications.js';
import { useCasualLiveLeaderboard } from './components/useLiveLeaderboard.js';
import { useCasualRoundPlayed } from './components/useRoundPlayed.js';
import { askAdTracking, registrationCompleted } from './lib/adEvents.js';
// First-time tour: once on this phone after a new member's first profile.
import TourHost from './components/Tour.jsx';
import GuideHost from './components/Guides.jsx';
import { TOUR_DONE, markTourDue, openTour, tourDue } from './lib/tour.js';
import { markBeenHere, pushLater, setPushLater } from './lib/onboarding.js';

// Billing (docs/billing-setup.md): ?billing=test|off turns test mode on or
// off on this phone; back from Stripe: ?checkout=done|cancel&league=ID
// opens that league (its Plan card shows the result).
readBillingTestParam();
saveCheckoutResult();
watchLiveLeaderboardTokens(); // iPhone lock-screen leaderboards: save each card's push token
watchPushTaps(); // iPhone: a tapped notification opens its screen (handled once signed in)
const LINKED_LEAGUE = (() => {
  const q = new URLSearchParams(location.search);
  const id = q.get('league');
  if (!q.has('billing') && !q.has('checkout') && !id) return null;
  history.replaceState(null, '', location.pathname);
  return id && /^[0-9a-f-]{36}$/i.test(id) ? id : null;
})();

// Shared post link (/app/?post=ID), read once when the app loads.
const LINKED_POST = (() => {
  const id = new URLSearchParams(location.search).get('post');
  if (!id) return null;
  history.replaceState(null, '', location.pathname);
  return /^[0-9a-f-]{36}$/i.test(id) ? id : null;
})();

// Back from Stripe for instructors (docs/instructors.md): /app/?instructor=ID
// (&sub=done|cancel) opens that instructor's profile; ?studio=payouts opens
// the instructor's own Studio. Read once when the app loads.
const LINKED_INSTRUCTOR = (() => {
  const link = readInstructorLink(location.search);
  if (!link) return null;
  saveSubscribeResult(link);
  history.replaceState(null, '', location.pathname);
  return link;
})();

// The tour sits beside every screen so it can open over whichever is showing.
export default function App() {
  return (
    <>
      <Screens />
      <TourHost />
      <PushAskHost />
      <GuideHost />
      <UpdateApp />
    </>
  );
}

function Screens() {
  const [session, setSession] = useState(undefined); // undefined = still checking
  const [profile, setProfile] = useState(undefined);
  const [profileError, setProfileError] = useState('');
  const [screen, setScreen] = useState('home');
  const [round, setRound] = useState(null);
  const [saveState, setSaveState] = useState('saved'); // the open casual round on this phone: saving | saved | error
  const [leagueId, setLeagueId] = useState(null);
  const [leagueStart, setLeagueStart] = useState(null); // { eventId, tab } to reopen
  const [newKind, setNewKind] = useState('league');
  const [clubId, setClubId] = useState(null); // the club page that's open
  const [newFor, setNewFor] = useState(null); // the club a new league is for
  const [socialStart, setSocialStart] = useState({ name: 'feed', params: {} });
  const [joinError, setJoinError] = useState('');
  const [joining, setJoining] = useState(false); // Join with a code, from the tour
  const [signupCode, setSignupCode] = useState(null); // opened a sign-up link
  // A team event's I'm in (club chat card) opens the sign-up screen to pick teammates.
  useEffect(() => {
    const open = (e) => e.detail && setSignupCode(e.detail);
    window.addEventListener('scribble:open-signup', open);
    return () => window.removeEventListener('scribble:open-signup', open);
  }, []);
  // Golf → My golf screen a round or league was opened from: Back returns there.
  const [backTo, setBackTo] = useState(null); // 'tournaments' | 'leagues' | 'casual' | null

  // Signed in? The session is kept on the phone, so this works offline.
  useEffect(() => {
    getSession().then(setSession);
    return onAuthChange(setSession);
  }, []);

  const user = session?.user;
  const userId = user?.id;
  useEffect(() => {
    if (userId) markBeenHere(); // signed out later: straight to the email, no welcome
    if (!userId) {
      setProfile(undefined);
      return;
    }
    setProfileError('');
    loadProfile(user)
      .then(setProfile)
      .catch((e) => setProfileError(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload only when the account changes
  }, [userId]);
  // The handicap index typed on the profile badge (lib/account.js saveHandicapIndex).
  useEffect(() => {
    const onChange = (e) => e.detail?.id === userId && setProfile(e.detail);
    window.addEventListener('scribble:account-changed', onChange);
    return () => window.removeEventListener('scribble:account-changed', onChange);
  }, [userId]);

  // Invite links (/app/?join=CODE; old ?watch=CODE links too): remember the
  // code through sign-in. Joining gives you your reserved spot, or you
  // follow along as a spectator (supabase/join_code.sql).
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const signup = q.get('signup');
    const code = signup ?? q.get('join') ?? q.get('watch');
    if (!code) return;
    try {
      // Sign-up links (/app/?signup=CODE) show the sign-up screen instead of joining.
      sessionStorage.setItem(signup ? 'golf-app:signup' : 'golf-app:join', code.toUpperCase());
    } catch {
      // storage blocked: the code is still in the URL this visit
    }
    history.replaceState(null, '', location.pathname);
  }, []);

  // Once signed in with a profile: link email invites, then follow an invite link.
  const ready = !!profile?.name;
  // Unread notifications, for the badge on the Profile tab.
  const unreadCount = useUnreadNotifications(ready ? userId : null);
  // Time in the app for the owner dashboard: a ping a minute while on screen.
  useEffect(() => (ready && userId ? startHeartbeat() : undefined), [ready, userId]);
  // Organizer plans follow the database's switch (lib/plans.js serverPlansOn).
  useEffect(() => {
    if (ready && userId) syncPlansSwitch().catch(() => {});
    if (ready && userId) checkStorefront().catch(() => {});
    if (ready && userId) syncPaymentsSwitch().catch(() => {}); // instructor subscriptions' switch
  }, [ready, userId]);
  // A new member just made their profile (or reloaded before finishing the tour).
  useEffect(() => {
    if (ready && tourDue()) openTour();
  }, [ready]);
  useEffect(() => {
    if (!ready) return;
    claimMyInvites().catch(() => {});
    logVisit(userId);
    let code = null;
    try {
      code = sessionStorage.getItem('golf-app:join');
      sessionStorage.removeItem('golf-app:join');
      const signup = sessionStorage.getItem('golf-app:signup');
      sessionStorage.removeItem('golf-app:signup');
      if (signup) setSignupCode(signup);
    } catch {
      // nothing saved
    }
    if (!code) return;
    joinLeague(code, profile)
      .then((id) => {
        setLeagueStart(null);
        setLeagueId(id);
        setScreen('league');
      })
      .catch((e) => setJoinError(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per sign-in
  }, [ready]);

  // Shared post links (/app/?post=ID): open the post once signed in.
  const linkedPost = LINKED_POST;
  useEffect(() => {
    if (!ready || !linkedPost) return;
    setSocialStart({ name: 'post', params: { postId: linkedPost }, under: 'feed' });
    setScreen('social');
  }, [ready, linkedPost]);

  // Back from Stripe (instructor subscriptions / payouts): open where it started.
  useEffect(() => {
    if (!ready || !LINKED_INSTRUCTOR) return;
    const l = LINKED_INSTRUCTOR;
    setSocialStart(l.screen === 'user' ? { name: 'user', params: { userId: l.userId }, under: 'feed' } : { name: 'studio', params: {}, under: 'feed' });
    setScreen('social');
  }, [ready]);

  // iPhone: Apple’s tracking question (Scribble’s own ads, lib/adEvents.js), then
  // push notifications: say what they're for (PushAsk), ask once and save this
  // phone’s token. One question at a time; a new member gets them after the tour.
  const asked = useRef(false);
  async function askPermissions() {
    if (asked.current) return;
    asked.current = true;
    await askAdTracking();
    if ((await pushState()) === 'prompt') {
      if (pushLater()) return; // Settings → Notifications can still turn them on
      if (!(await askAboutAlerts())) return setPushLater();
    }
    await startPush();
  }
  // The tour closed: the questions, then what they picked on its last card.
  const afterTour = useRef(null);
  afterTour.current = async (go) => {
    if (!ready) return;
    await askPermissions();
    if (!go) return;
    goHome();
    if (go === 'round') setScreen('setup');
    else if (go === 'join') setJoining(true);
    else {
      setNewFor(null);
      setNewKind(go);
      setScreen('newLeague');
    }
  };
  useEffect(() => {
    const done = (e) => afterTour.current(e.detail?.go);
    window.addEventListener(TOUR_DONE, done);
    return () => window.removeEventListener(TOUR_DONE, done);
  }, []);

  // Open whatever a tapped notification points at.
  useEffect(() => {
    if (!ready) return undefined;
    if (!tourDue()) askPermissions();
    return onPushTap((t) => {
      if (t.screen === 'social') {
        setSocialStart({ ...t.start, under: 'feed' });
        setScreen('social');
      } else if (t.screen === 'league' && t.leagueId) {
        setClubId(null);
        setLeagueStart(null);
        setLeagueId(t.leagueId);
        setScreen('league');
      } else setScreen('home');
    });
  }, [ready]);

  // Back from Stripe checkout: open the league that was paid for.
  useEffect(() => {
    if (!ready || !LINKED_LEAGUE) return;
    setLeagueStart(null);
    setLeagueId(LINKED_LEAGUE);
    setScreen('league');
  }, [ready]);

  // iPhone app: the open casual round's lock-screen leaderboard (score + money).
  useCasualLiveLeaderboard(round, userId);
  useCasualRoundPlayed(round, userId);

  // Every change to the round is written to the device right away, and a
  // shared round queues what changed for the other phones.
  useEffect(() => {
    if (!round) return;
    let latest = true; // only the newest change decides what the screen says
    setSaveState('saving');
    saveRound(round)
      .then(() => latest && setSaveState('saved'))
      .catch((e) => {
        console.error('Save failed', e);
        if (latest) setSaveState('error');
      });
    trackLocal(round);
    return () => {
      latest = false;
    };
  }, [round]);

  // A shared round on screen: pick up the other phones' scores every 20 s,
  // when the app comes back to the front, and when signal returns.
  const roundRef = useRef(round);
  roundRef.current = round;
  const syncing = round?.shared && (screen === 'play' || screen === 'settle') ? round.id : null;
  useEffect(() => {
    if (!syncing) return;
    let stopped = false;
    const tick = () => {
      const r = roundRef.current;
      if (!r || r.id !== syncing || document.visibilityState === 'hidden') return;
      pullRound(r)
        .then((res) => {
          if (stopped) return;
          if (res.gone) {
            forget(syncing).catch(() => {});
            alert('This round was deleted by the player who created it.');
            setRound(null);
            setScreen('home');
            return;
          }
          if (Object.keys(res.changed).length)
            setRound((cur) => (cur?.id === syncing ? applyEntries(cur, res.changed) : cur));
        })
        .catch(() => {}); // no signal: try again next time
    };
    tick();
    const timer = setInterval(tick, 20000);
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('online', tick);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('online', tick);
    };
  }, [syncing]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [screen]);

  useEffect(() => {
    const place = readPlace();
    if (place?.leagueId) {
      setLeagueStart(place.eventId ? { eventId: place.eventId, tab: place.tab } : null);
      setLeagueId(place.leagueId);
      setScreen('league');
      return;
    }
    if (!place?.roundId) return;
    getRound(place.roundId)
      .then((r) => {
        if (!r) return;
        setRound(r);
        setScreen(place.screen === 'settle' ? 'settle' : 'play');
      })
      .catch(() => {});
  }, []);

  const roundId = round?.id;
  useEffect(() => {
    // League/tournament scoring is recorded by League itself (onPlace).
    if (roundId && (screen === 'play' || screen === 'settle')) writePlace({ roundId, screen });
    else if (screen !== 'league') writePlace(null);
  }, [roundId, screen]);

  async function openRound(id, settle = false) {
    let r = await getRound(id);
    if (!r) return;
    // A shared round opened here for the first time starts where my foursome is.
    if (r.shared && !r.openedHere) r = { ...r, openedHere: true, currentHole: firstOpenHole(r, myGroupIds(r, userId)) };
    setRound(r);
    setScreen(settle || r.status === 'final' ? 'settle' : 'play');
  }

  function startRound(r) {
    // Everyone has an account (members only), so the round goes to every
    // player's phone; older-style rounds without accounts stay on this one.
    if (r.players.every((p) => p.userId)) {
      r = { ...r, shared: true, ownerId: userId, openedHere: true };
      shareRound(r);
    }
    setRound(r);
    setScreen('play');
    logEvent('round_started');
  }

  function openClub(id) {
    setClubId(id);
    setScreen('club');
  }

  function goHome() {
    setRound(null);
    setClubId(null);
    setBackTo(null);
    setScreen('home');
  }
  // Leaving a round or league: back to the My golf screen it was opened from.
  function leave() {
    if (!backTo) return goHome();
    setRound(null);
    setScreen(backTo);
  }
  // Golf → My golf: Tournaments, Leagues or Casual rounds.
  function openMyGolf(kind) {
    setBackTo(kind);
    setScreen(kind);
  }

  // Bottom tabs, plus 'new' (New post, from the Feed and your profile). A new object each tap resets that tab to its first screen.
  function onTab(tab) {
    if (tab === 'golf') return goHome();
    setClubId(null);
    setBackTo(null);
    const name = { me: 'user', new: 'new', clubs: 'crews' }[tab] ?? 'feed';
    setSocialStart({ name, params: tab === 'me' ? { userId } : {} });
    setScreen('social');
  }
  // Clubs (friends' groups) live in Social's stack under the Clubs tab.
  const CLUB_SCREENS = ['crews', 'crew', 'crewInfo', 'newCrew'];
  const activeTab =
    screen !== 'social' ? 'golf' : CLUB_SCREENS.includes(socialStart.name) ? 'clubs' : socialStart.name === 'user' ? 'me' : 'feed';
  function openLeague(id) {
    setLeagueStart(null);
    setLeagueId(id);
    setScreen('league');
  }
  const withNav = (content) => (
    <>
      {content}
      <BottomNav active={activeTab} onTab={onTab} badges={{ me: unreadCount }} />
    </>
  );

  if (session === undefined) return <div className="screen" />;
  if (!session) return <SignIn />;
  if (profileError && !profile)
    return (
      <div className="screen">
        <div className="card warn-box">{profileError}</div>
        <button className="btn btn-primary btn-xl" onClick={() => location.reload()}>
          Try again
        </button>
      </div>
    );
  if (profile === undefined) return <div className="screen" />;
  if (!profile.name)
    return (
      <CreateProfile
        user={user}
        profile={profile}
        onSaved={(p) => {
          markTourDue();
          registrationCompleted(userId);
          setProfile(p);
        }}
      />
    );

  if (signupCode)
    return (
      <SignUpScreen
        code={signupCode}
        profile={profile}
        meId={userId}
        onClose={() => setSignupCode(null)}
        onOpen={(id) => {
          setSignupCode(null);
          setLeagueStart(null);
          setLeagueId(id);
          setScreen('league');
        }}
      />
    );
  if (screen === 'league' && leagueId)
    return (
      <League
        key={leagueId}
        leagueId={leagueId}
        user={user}
        start={leagueStart}
        onPlace={(p) => writePlace(p ? { leagueId, ...p } : null)}
        onBack={() => {
          setLeagueStart(null);
          // Opened from a club page: back to it.
          if (clubId) setScreen('club');
          else leave();
        }}
      />
    );
  if (screen === 'newLeague') {
    const create = async (make, what) => {
      const id = await make({ ...what, profile, clubId: newFor?.id ?? null });
      setLeagueStart(null);
      setLeagueId(id);
      setScreen('league');
    };
    const cancel = () => (newFor ? setScreen('club') : backTo ? setScreen(backTo) : goHome());
    return newKind === 'tournament' ? (
      <NewTournament club={newFor} onCancel={cancel} onCreate={(t) => create(createTournament, t)} onDiscard={discardTournament} />
    ) : (
      <NewLeague club={newFor} onCancel={cancel} onCreate={(l) => create(createLeague, l)} onTournament={() => setNewKind('tournament')} />
    );
  }
  if (screen === 'newClub') return <NewClub onBack={() => setScreen('profile')} onCreated={openClub} />;
  if (screen === 'club' && clubId)
    return withNav(
      <ClubPage
        key={clubId}
        clubId={clubId}
        userId={userId}
        onBack={goHome}
        onOpenLeague={(id) => {
          setLeagueStart(null);
          setLeagueId(id);
          setScreen('league');
        }}
        onCreateLeague={(kind, club) => {
          setNewKind(kind);
          setNewFor(club);
          setScreen('newLeague');
        }}
      />,
    );
  if (screen === 'social')
    return withNav(
      <Social start={socialStart} user={user} account={profile} onTab={onTab} onSettings={() => setScreen('profile')} onOpenLeague={openLeague} />,
    );
  if (screen === 'profile')
    return (
      <Settings
        user={user}
        profile={profile}
        onSaved={setProfile}
        onBack={() => onTab('me')}
        onNewClub={() => setScreen('newClub')}
        onOpenSocial={(name) => {
          setSocialStart({ name, params: {}, under: 'feed' });
          setScreen('social');
        }}
      />
    );
  // Golf → My golf screens.
  const openEvent = (id, eventId, tab) => {
    setLeagueStart({ eventId, tab });
    setLeagueId(id);
    setScreen('league');
  };
  const createKind = (kind) => {
    setNewFor(null);
    setNewKind(kind);
    setScreen('newLeague');
  };
  if (screen === 'tournaments')
    return withNav(
      <Tournaments profile={profile} userId={userId} onBack={goHome} onOpenLeague={openLeague} onOpenEvent={openEvent} onCreate={() => createKind('tournament')} />,
    );
  if (screen === 'leagues')
    return withNav(
      <Leagues
        profile={profile}
        userId={userId}
        onBack={goHome}
        onOpenLeague={openLeague}
        onOpenEvent={openEvent}
        onOpenPart={(id, homeTab) => {
          setLeagueStart({ homeTab });
          setLeagueId(id);
          setScreen('league');
        }}
        onOpenSeasons={(id) => {
          setLeagueStart({ view: 'seasons' });
          setLeagueId(id);
          setScreen('league');
        }}
        onCreate={() => createKind('league')}
      />,
    );
  if (screen === 'casual')
    return withNav(
      <CasualRounds profile={profile} userId={userId} onBack={goHome} onOpen={openRound} onNew={() => setScreen('setup')} onOpenLeague={openLeague} />,
    );
  if (screen === 'setup') return <Setup profile={profile} meId={userId} onStart={startRound} onCancel={() => (backTo ? setScreen(backTo) : goHome())} />;
  // One round, three views (Scores, Money, Card). 'settle' = on Money, so a
  // reopened app comes back to it.
  if ((screen === 'play' || screen === 'settle') && round)
    return (
      <Play
        key={round.id}
        round={round}
        setRound={setRound}
        meId={userId}
        start={screen === 'settle' ? 'money' : 'score'}
        onTab={(t) => setScreen(t === 'money' ? 'settle' : 'play')}
        onHome={leave}
        saveState={saveState}
        onRetry={() => setRound((r) => ({ ...r }))}
      />
    );
  return withNav(
    <>
      {joinError && (
        <div className="screen join-error">
          <div className="card warn-box">
            {joinError}{' '}
            <button className="link" onClick={() => setJoinError('')}>
              OK
            </button>
          </div>
        </div>
      )}
      <Home
        profile={profile}
        userId={user?.id}
        onOpenEvent={openEvent}
        onNew={() => setScreen('setup')}
        onOpen={openRound}
        onOpenLeague={openLeague}
        onOpenClub={openClub}
        onMyGolf={openMyGolf}
      />
      {joining && <JoinSheet profile={profile} onJoined={openLeague} onClose={() => setJoining(false)} />}
      {!tourDue() && !joining && <UsernamePrompt userId={userId} name={profile.name} />}
    </>
  );
}
