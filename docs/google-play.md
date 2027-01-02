# Getting Scribble Golf Club into Google Play

The Android app is the same app as the iPhone one, built from `android/`.
Package name (can never change): **com.scribblegolfclub.app**

## What the first version has, and doesn't

Everything in the app except two iPhone features: notifications on the phone
(needs a free Firebase project; the in-app bell works) and the live
leaderboard on the lock screen. Don't promise them in the listing.

## 1. The account (the owner does this)

play.google.com/console, $25 once. Choose **Organization** under Scribble Golf
LLC: it needs the LLC's D-U-N-S number and shows the LLC as the developer. A
**Personal** account must first run a closed test with at least 12 testers who
stay in for 14 days in a row before Google lets the app go public.
Google checks identity, which can take a few days.

Checked Dec 24, 2026 (Google's help pages): the name and address on the Google
payments profile must match the D-U-N-S record **exactly**. Have ready the
LLC's state approval or an IRS letter (CP575), a color photo ID, the website
(verified through Search Console with the same Google account), and an email
and phone for the public listing (both are shown on Google Play, with the
business address). Google's 12-testers rule names personal accounts only.

**Nothing is sold in the Android app.** Google Play allows links to our Stripe
checkout only inside its external content links program (enrolling, reporting
every sale, a service fee), so `canBuyHere()` is false on Android: no Buy,
Subscribe or Manage. What's bought on the website works in the app. Never add
a link to a buying page there without joining that program.

## 2. Build the file

```bash
npm run build:android
```

It puts `Scribble-<version>-<build>.aab` on the Desktop. The first run makes
the upload key: `~/.scribble/android-upload-key.jks`, its password in the
Mac's Keychain. Neither goes in the repo. Build numbers go up by themselves;
the version people see is `versionName` in android/app/build.gradle.

## 3. Play Console

1. Create app: "Scribble Golf Club", English (US), App, Free.
2. App signing: keep the default (Google holds the final key; ours is only
   the upload key, which Google can reset).
3. Fill in the listing and the forms below.
4. Testing -> Internal testing -> create a release, upload the `.aab`, add
   your own Gmail, open the link on an Android phone and play a hole. Check a
   video in the feed there (the simulated phone can't show video properly).
5. Then Production (or Closed testing first, on a Personal account).

Review usually takes a few days, up to a week or more for a new account.

## Listing

**App name (30):** Scribble Golf Club
**Short description (80):** Score your round, settle side games, and run live leagues and tournaments.
**Category:** Sports. **Email:** support@scribblegolfclub.com
**Website:** https://scribblegolfclub.com
**Privacy policy:** https://scribblegolfclub.com/privacy/

**Pictures:** `Scribble Google Play Photos` on the owner's Desktop: icon-512,
feature-graphic-1024x500 and eight phone screenshots (1080 x 1920, remade Dec 24, 2026
from the 1.1 App Store set).

**Full description (4000):**

Your golf, all in one place.

Scribble Golf Club keeps score for your group, runs your league or tournament with a live leaderboard, and settles up to the penny.

KEEP SCORE TOGETHER
• Everyone in the round scores on their own phone; each foursome keeps its own card
• Big buttons, works with no signal, catches up when you're back in range
• Search courses with tees, ratings and slopes, or add your own
• Handicap strokes worked out from each player's index

SIDE GAMES THAT RUN THEMSELVES
• Nassau with manual and automatic presses
• Skins with carryovers and validation
• Wolf: partner, lone wolf or blind wolf
• Vegas with the birdie flip
• Stableford: standard, modified or your own points, solo or 2 vs 2
• Match play and stroke play, net or gross
• Play against anyone in the round, not just your foursome

SETTLE UP
Every game nets out into the fewest payments possible. Keep a running tab with the friends you play every week. Scribble never holds or moves money; pay each other however you like.

LEAGUES AND TOURNAMENTS
• Single players, teams, or two sides in a Ryder Cup-style match
• Four-ball, combined score, scramble, foursomes, singles and split rounds
• Season points, win/loss records, playoffs and past champions
• Pairings, tee times, shotgun starts and flights
• Live match play: 3 UP, dormie, 4 & 3, with full scorecards
• Online sign-up, or invite players with a code or a link

CLUBS
Start a private group chat for your golf crew. Plan rounds, run polls, share photos and videos, and post a tournament so everyone can say if they're in or out.

THE FEED
Post photos and videos from your rounds, follow golfers, message friends, and tap a course to see how it looks right now. Your profile keeps your scoring averages, best rounds, eagles and holes in one.

## App content forms

- **App access:** "All or some functionality is restricted" -> the demo account
  (review@scribblegolfclub.com and its password), with: "Tap
  'I already have an account', then 'Sign in with a password instead'."
- **Ads:** No.
- **Target audience:** 18 and over.
- **Content rating:** category "Social or communication"-type questions: users
  can interact and share content, **Yes**, with reporting and blocking. Real
  money gambling or simulated gambling: **No** (golfers settle up themselves;
  the app never takes, holds or pays out money). Location sharing: **No**.
- **Financial features:** none. **Health:** none. **News:** No. **Government:** No.
- **Account deletion:** in the app at Profile -> ☰ Settings -> Delete account;
  web link https://scribblegolfclub.com/support/
- **Data safety:** collects data **Yes**; encrypted in transit **Yes**; users can
  ask for deletion **Yes**; shared with other companies for their own use
  **No** (Supabase, Resend and, after the person agrees, Anthropic process it
  for us). All of it is linked to the account:

| Google's type | Why | Optional? |
|---|---|---|
| Name, email address, user IDs | App functionality, account management | Required |
| Other info: handicap index, home course, GHIN number typed in | App functionality | Optional |
| Other financial info: running tabs (who owes whom) | App functionality | Optional |
| Photos, videos | App functionality | Optional |
| Other in-app messages | App functionality | Optional |
| App interactions (days opened, rounds started) | Analytics | Required |
| Other user-generated content (posts, comments, scores, ratings) | App functionality | Optional |

  Not collected: location, contacts, payment details, device ID, crash logs.

## Once it's live

- `src/lib/appLinks.js`: add the Google Play link to both invite texts.
- `index.html` (top button, "Free on…" lines, Getting started) and
  `support/index.html`: "On Android, get it from Google Play".
- `docs/google-play.md`: note the version and date here.

## Updates

Change `versionName`, `npm run build:android`, upload the new `.aab` to
Production with What's new text. Keep it in step with the iPhone version.

**1.1.1 (build 29969600):** approved by Google by Dec 31, 2026, United States
only, managed publishing on. The owner presses Publish.

**1.1.3 (build 29978433, built Dec 31, 2026; in the production release by Jan 1, 2027), What's new
(500 characters at most):**

• A simpler start for new golfers: pick your username when you sign up, and Feed, Clubs and your profile are ready right away
• A shorter tour that takes you straight to your first round
• New in course search: Omni Interlocken in Broomfield, Colorado
• Scribble tells you when a new version is ready
• Small fixes and improvements

**1.1.4 (build 29981353, built and checked on the simulator Jan 2, 2027, not uploaded yet), What's new:**

• Alerts during a round: lost a club? Send a message that pops up on a group's screen, or everyone's, while they enter scores
• League rules: answer a few questions and get a rules page for your league, with your formats, scoring and payouts
• Setting up a league is easier, one question at a time
• Small fixes and improvements
