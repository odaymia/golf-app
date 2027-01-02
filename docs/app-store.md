# Getting Scribble Golf Club into the App Store

(Google Play: docs/google-play.md.)

The iPhone and Android apps are the same app as the website, packaged with
Capacitor (`ios/` and `android/`). Build them with:

```bash
npm run build:native   # builds the app into dist-native/ and copies it into ios/ and android/
npm run open:ios       # opens the iPhone project in Xcode
npm run open:android   # opens the Android project in Android Studio
```

Every app change needs `npm run build:native` again, then a new upload.

App ID (bundle identifier / package name): **com.scribblegolfclub.app**

---

## Before you submit (one time)

- [ ] **Run `supabase/account_safety.sql`** (blocking + delete account) in Supabase.
- [ ] **Support email:** set up `support@scribblegolfclub.com` (GoDaddy → Email
      forwarding to your inbox). It's on the privacy policy, terms and listings.
- [ ] **Review the privacy policy and terms** at scribblegolfclub.com/privacy
      and /terms. They're written to match what the app does, but have a lawyer
      look before launch.
- [ ] **Commit to reviewing reports within 24 hours** (Supabase → Table Editor →
      `post_reports`). The terms promise it and Apple expects it. Delete
      offending posts there, and remove abusive users under Authentication.
- [ ] **Demo account for reviewers:** Supabase → Authentication → Users → Add
      user → Create new user: `review@scribblegolfclub.com`, a password you
      choose, tick "Auto Confirm User". Then run `supabase/demo_seed.sql` in
      the SQL Editor: 7 demo golfers (no passwords), a live tournament, a
      Stableford league with standings, and follows. Put the email and
      password in App Store Connect → App Review Information.

## Apple (iPhone)

1. Join the **Apple Developer Program** ($99/year) at developer.apple.com,
   preferably as an organization (needs a free D-U-N-S number) so the seller
   shows as Scribble Golf Club.
2. Install **Xcode** from the Mac App Store. Recent Xcode needs a recent macOS;
   update macOS first if the App Store says so.
3. `npm run build:native && npm run open:ios`. In Xcode: select the **App**
   target → Signing & Capabilities → choose your team. Plug in your iPhone and
   press ▶ to try it.
4. In **App Store Connect** (appstoreconnect.apple.com) → My Apps → + New App:
   platform iOS, name "Scribble Golf Club", bundle ID com.scribblegolfclub.app.
5. Fill in the listing below, the **App Privacy** answers, and the age rating.
6. In Xcode: Product → Archive → Distribute App → App Store Connect → Upload.
   Then in App Store Connect pick the build, add review notes + demo account,
   and Submit for Review. First reviews usually take a day or a few days.

## Google (Android)

See docs/google-play.md.

---

## Listing text (paste into App Store Connect → the 1.0 version page)

**Name:** Scribble Golf Club
**Subtitle (30 max):** Golf games & live leaderboards
**Category:** Sports (secondary: Social Networking)

**Promotional text (170 max):**
Live leaderboards on your lock screen, side games that settle themselves, and
leagues and tournaments anyone can run. Your golf, all in one place.

**Description:**

Your golf, all in one place.

Scribble Golf Club keeps score for your group, runs your league or tournament,
puts the live leaderboard on your lock screen, and settles up to the penny.

KEEP SCORE TOGETHER
• Everyone in the round scores on their own phone; each foursome keeps its own card
• Big buttons, works with no signal, catches up when you're back in range
• Thousands of courses with tees, ratings and slopes
• Handicap strokes worked out from each player's index

SIDE GAMES THAT RUN THEMSELVES
• Nassau with manual and automatic presses
• Skins with carryovers and validation
• Wolf: partner, lone wolf or blind wolf
• Vegas with the birdie flip
• Stableford: standard, modified or your own points, solo or 2 vs 2
• Match play and stroke play, net or gross, or pay out by place
• Play against anyone in the round, not just your foursome

SETTLE UP
Every game nets out into the fewest payments possible. Keep a running tab with
the friends you play every week. Scribble never holds or moves money; pay each
other however you like.

LIVE ON YOUR LOCK SCREEN
The leaderboard for your round stays on your lock screen and in the Dynamic
Island and updates as every group scores: stroke play, Stableford, match play,
Ryder Cup points, or your casual round with everyone's money so far.

LEAGUES AND TOURNAMENTS
• Single players, teams, or a Ryder Cup between two sides
• Four-ball, combined score, scramble, foursomes, singles and split rounds
• Season points with majors worth more, win/loss records, payouts by place
• Pairings, tee times and shotgun starts
• Live match play: 3 UP, dormie, 4 & 3, with full scorecards
• A chat room for every league and tournament
• Invite players with a code or a link

THE FEED
Post photos and videos from your rounds, follow golfers, message friends, and
tap a course to see how it looks right now.

Notifications for likes, comments, messages, invites and rounds you're in.

**Keywords (100 max):**
golf,scorecard,nassau,skins,wolf,vegas,stableford,league,tournament,ryder cup,handicap,live score

**Support URL:** https://scribblegolfclub.com/support/
**Marketing URL:** https://scribblegolfclub.com
**Privacy policy URL:** https://scribblegolfclub.com/privacy/
**Copyright:** 2026 Scribble Golf LLC

## Updates

Change `MARKETING_VERSION` (all four places in
ios/App/App.xcodeproj/project.pbxproj), then `npm run upload:ios`. In App
Store Connect: + next to iOS App, the new version number, paste What's New,
pick the build, Add for Review, Submit. Screenshots and the rest carry over.

**1.1.4 (build 202701020104, uploaded Jan 2, 2027; replaces 1.1.3, which never came out on iPhone), What’s New:**

• Alerts during a round: lost a club? Send a message that pops up on a group's screen, or everyone's, while they enter scores
• League rules: answer a few questions and get a rules page for your league, with your formats, scoring and payouts
• Setting up a league is easier, one question at a time
• A simpler start for new golfers: pick your username when you sign up, and Feed, Clubs and your profile are ready right away
• A shorter tour that takes you straight to your first round
• New in course search: Omni Interlocken in Broomfield, Colorado
• Small fixes and improvements

In App Store Connect: remove 1.1.3 from review, change its version number to
1.1.4, swap the build, paste the text above and the review notes below.

**1.1.3 (build 202612310006, uploaded Dec 31, 2026; new first-open screens), What’s New:**

• A simpler start for new golfers: pick your username when you sign up, and Feed, Clubs and your profile are ready right away
• A shorter tour that takes you straight to your first round
• New in course search: Omni Interlocken in Broomfield, Colorado
• Small fixes and improvements

Before submitting 1.1.3: replace the review notes in App Store Connect with the
ones above (the way to the password sign-in changed).

**Live since Dec 28, 2026:** **1.1.2 (ad measurement, docs/meta-ads.md), What’s New:**

• Small fixes and improvements
• Scribble tells you when a new version is ready

Before submitting 1.1.2: change the App Privacy answers and add the tracking
review note (both below), and have the new privacy policy on the website.

**Live since Dec 26, 2026:** **1.1.1 (build 202612231521, submitted for review Dec 23, 2026), What’s New:**

• Tag someone in a club chat: type @ and pick their name
• Tag friends in your posts, in the caption or right on the photo
• New how-to guides for rounds, side games, tournaments, leagues and clubs
• Choose which notifications you get, in Settings → Notifications
• The clock and battery show again at the top of the feed and profiles
• Small layout fixes on profiles

New screenshots (Dec 22): scores, money, leaderboard, feed, league,
scorecard, stats, home. Feed and Profile are only right from 1.1.1 on.

**Live since Dec 22, 2026:** **1.1.0 (build 202612200135, uploaded Dec 20, 2026; payments built but switched off), What’s New:**

A fresh look, and swing reviews with your instructor.

• New full-screen feed, an expand view for photos and videos, and a new profile with a cover photo and your handicap badge
• Club chats: a new look, emoji reactions, replies, edits, videos and golf invitation cards
• Scorecards circle your birdies and box your bogeys, by hand
• Swing reviews: keep the conversation going with your instructor, send videos both ways, mark it done and rate it
• Your swing reviews from every instructor, in one tab on your profile
• Instructor pages show what golfers say

Add to the review notes for 1.1.0 (after the last line):

> Coming soon, not active in this build's review: paid organizer plans and
> instructor subscriptions. When they open, in the US storefront only, Buy
> and Subscribe open Stripe's web checkout in Safari (an external purchase
> link); the app never takes card details, and outside the US the buttons
> are hidden. Until then plans are free and Subscribe offers "Notify me".

**1.0.7 (build 202612191642, uploaded Dec 19, 2026; submit this instead of 1.0.6), What’s New:**

Tournaments you play every year, and better tournament days.

• Annual tournaments: run your Ryder Cup or club championship again each year with the same players and chat
• Past years: every year's champion and final score
• Player records: titles, wins, losses and halves, by format, head to head and with each partner
• Edit a group's pairing, and groups of up to 8
• Organizers can accept a tournament invite for a player
• Scramble teams get one team scorecard on the leaderboard
• Change a round's course until scores are in
• Scribble now tells you when an update is needed

**1.0.6 (build 202612151722, uploaded Dec 15, 2026), What’s New:**

Tournaments you play every year.

• Annual tournaments: run your Ryder Cup or club championship again each year with the same players and chat
• Past years: every year's champion and final score
• Player records: titles, wins, losses and halves, by format, head to head and with each partner
• Finish the year when every round is in, then run it again when it's time
• Organizers can link a player to their Scribble account right from the Players list
• Tap a player in the Players list to edit them right there

**1.0.5 (build 202612120117, uploaded Dec 12, 2026 with the Payouts page; pick this build, not 202612120042), What’s New:**

(Submitted with this combined What's New, covering 1.0.3 to 1.0.5:)

Lots new for golf groups, leagues and tournaments.

Clubs
• Start a private club for your golf friends, with one group chat
• Plan a round: pick the day and course, and everyone taps I'm in or Can't make it
• Send polls, photos and tournaments to the club
• React to messages, pin the important ones and see who's read them

Leagues
• Seasons: your league carries on year after year with the same invite code and chat
• Champions list, all-time records and every past season's standings and scorecards
• A Payouts page: each player's winnings for the season, round by round
• Playoffs: a match play bracket or cut rounds like 12, then 8, then the final 4
• Payouts every round, with separate ones for majors
• Organizers can track who has paid their league fee

Tournaments
• Sign up as a team: pick your teammate on the sign-up link and you're in together
• Scramble tournaments: one score per team on each hole, with a team handicap
• Organizers choose whether teams name themselves

Also
• Golf-style icons on feed posts
• Updated tee ratings for Maderas Golf Club and Cottonwood

(Separate 1.0.5 notes, kept for reference:)

League seasons: your league carries on year after year.

• Start a new season and keep the same league, invite code and chat
• A champions list and all-time records for every league
• Look back at past seasons: standings, rounds and every scorecard
• Commissioners can link a past season's player to their Scribble account
• A Payouts page: each player's winnings for the season, round by round
• Updated tee ratings for Maderas Golf Club and Cottonwood

**1.0.4 (build 202612092123, uploaded Dec 9, 2026 with league playoffs and the chat fix; pick this build, not 202612092103, 202612091528 or 202612091420), What’s New:**

Team tournaments and leagues got easier to run.

• Sign up as a team: pick your teammate on the sign-up link and you're in together
• Scramble tournaments: one score per team on each hole, with a team handicap
• League playoffs: a match play bracket with byes for the top seeds, or cut rounds like 12, then 8, then the final 4
• Payouts every round (separate ones for majors) and playoff payouts
• Organizers can track who has paid their league fee
• Organizers choose whether teams name themselves
• A new tournament card in club chats: Details, I'm in and I'm out
• Golf-style icons on feed posts

**1.0.3 (build 202612061541, uploaded Dec 6, 2026; not the three earlier 1.0.3 builds), What's New:**

Clubs: a private group chat for your golf friends.

• Start a club and add your friends from Scribble
• Plan a round: pick the day and course, and everyone taps I'm in or Can't make it
• Send polls and photos to the group
• Send a tournament to the club and friends tap Play to sign themselves up
• Golf-course accounts are now called Course accounts

**1.0.2 (build 202612041510, uploaded Dec 4, 2026), What's New:**

Setting up golf with your friends just got easier.

• New tournaments: one simple question at a time, then a tab for each round
• Play six 3-hole matches or three 6-hole matches in one round, each with its own format
• Scramble and alternate shot matches in casual rounds
• Teams of 8, and count your team's best 1, 2, 3 or 4 scores on each hole
• Stableford points on your scorecard, hole by hole
• Added a round to your running tab by mistake? Now you can take it off

## Review notes (App Review Information → Notes)

Sign-in: fill in the demo account under "Sign-in required" (username
review@scribblegolfclub.com and its password), then paste:

> Tap "I already have an account", then "Sign in with a password instead", and
> use the demo account above. It already has a tournament with a live leaderboard, a league,
> and golf friends to add to a round.
>
> What the app does: keeps score of golf rounds, runs leagues and tournaments,
> and works out the result of friendly side games between players so they can
> settle up among themselves. The app never collects, holds or transfers money
> for these games and takes no fee; there is no wagering with the app or with
> us.
>
> Live Activities: opening a round's Enter scores (or a casual round's Score
> tab) shows the live leaderboard on the lock screen.
>
> Notifications: the app explains them and asks for permission after sign-in (a
> new member: after the short tour); they're for likes, comments, follows,
> messages, league invites and rounds. "Not now" can be changed in Settings →
> Notifications.
>
> User content: members can post photos/videos, comments and chat messages.
> Every post has Report and Block in its ⋯ menu, chat messages (league chats and
> private Clubs) have Report/Block/Delete, profiles have Block, blocked users are hidden both ways,
> and reports are reviewed within 24 hours. Account deletion: Profile → ☰
> Settings → Delete account.
>
> AI round recaps: after a round the app offers a short recap written by
> Anthropic's Claude. It asks permission first, naming Anthropic and what is
> sent (player names, scores, game results, money totals); Settings → AI
> round recaps withdraws it.
>
> Tracking: after sign-in the app shows Apple's App Tracking Transparency
> question once. It covers Meta's SDK, which measures our own ads (installs,
> opens, sign-up completed, round played). The app works the same either way,
> and shows no ads.
>
> Paid plans: organizers of larger leagues and tournaments can buy a plan, and
> golfers can subscribe to an instructor. On the US storefront, Buy and
> Subscribe open Stripe's web checkout in Safari (an external purchase link);
> the app never takes card details. Outside the US these buttons are hidden.

## Age rating (App Store Connect → App Information → Age Rating)

Apple's questionnaire, answered for what the app does:
- **Gambling / simulated gambling:** the app has no real-money gambling and
  no casino-style games. It records the results of friendly side games
  between golfers who settle up themselves. Answer **None** for simulated
  gambling and **No** for real-money gambling, and say so in the review
  notes (above). If Apple disagrees, they ask you to change the answer.
- **User-generated content / messaging:** **Yes**. There's reporting,
  blocking, and review within 24 hours.
- Everything else (violence, sexual content, profanity, drugs, horror,
  medical): **None**.
- Expect **13+** with user-generated content and messaging. Apple may set it
  higher if it treats the side games as gambling.

## Privacy answers (App Store Connect → App Privacy)

**These are the answers from 1.1.2 on** (Meta's SDK, docs/meta-ads.md). Keep
`ios/App/App/PrivacyInfo.xcprivacy` in step with this table.

"Do you or your third-party partners collect data?" **Yes.** Two types are now
used for tracking, in Apple's sense: Meta uses them to measure Scribble's ads
when the person allows it. All are linked to the user's identity except Crash
Data.

| Data type | Collected for | Used for tracking |
|---|---|---|
| Identifiers → **Device ID** (new: the advertising ID when allowed, and Meta's random ID) | Third-Party Advertising, Developer's Advertising or Marketing, Analytics, App Functionality | **Yes** |
| Usage Data → **Product Interaction** (changed: days and minutes the app is open, rounds started; Meta gets installs, opens, sign-up done, round played) | Analytics, Third-Party Advertising, Developer's Advertising or Marketing | **Yes** |
| Diagnostics → **Crash Data** (new: Meta's SDK declares it; not linked to the user) | App Functionality | No |
| Contact Info → **Email Address** | App Functionality (sign-in) | No |
| Contact Info → **Name** | App Functionality | No |
| User Content → **Photos or Videos** | App Functionality | No |
| User Content → **Emails or Text Messages** (direct messages, league chat) | App Functionality | No |
| User Content → **Other User Content** (posts, comments, scores, course ratings) | App Functionality | No |
| Identifiers → **User ID** | App Functionality | No |
| Other Data → handicap index, home course, GHIN number (self-reported) | App Functionality | No |

Not collected: location, contacts, health, financial info, browsing or search
history, purchases. Paid plans are live, so it includes
**Purchases → Purchase History** (App Functionality). Payments are on Stripe's
page; the app never sees card details.

Data is encrypted in transit. Members can delete their account and data in
the app.

## Screenshots

Needed sizes: iPhone 6.9" (1320 × 2868) and Android phone. Take them from the
app with real-looking data (the demo account): the scoring screen, settle-up,
a tournament leaderboard, a match scorecard, the feed and a profile.
