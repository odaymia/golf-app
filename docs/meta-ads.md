# Measuring Facebook and Instagram ads (iPhone app)

Meta blocked iPhone install ads with "Your app can't use Aggregated Event
Measurement because conversion data is missing or partial": the app sent Meta
nothing. From **1.1.2** it includes Meta's SDK (19.1.0). This needs an **App
Store update**: the website and Android are not part of it.

Meta app `2648339275638545` · App Store `6841849408` · `com.scribblegolfclub.app`

## What Meta gets

| When | Name in Events Manager | Sent by |
|---|---|---|
| First open after installing | App Install | the SDK |
| App opened | App Launch (Activate App) | the SDK |
| A new member saves their first profile | Complete Registration (`fb_mobile_complete_registration`), method "email" | `registrationCompleted` |
| A round I'm playing in has a score on my card | Unlock Achievement (`fb_mobile_achievement_unlocked`), description `played_casual_round`, `played_league_round` or `played_tournament_round` | `roundPlayed` |

- Sign-up counts once per account on a phone, a round once per player and round.
  An old round opened again doesn't count (casual: started in the last day and a
  half; league/tournament: the round's day, or a day either side). It counts on
  the player's own phone, whoever typed the score, when that phone opens the round.
- Unlock Achievement is Meta's standard event for finishing an activity you want
  to reward. Its "Post Score" needs the score itself, which we never send.
- Never sent: names, emails, account ids, scores, handicaps, courses, money,
  invite codes. The SDK's extras (screen titles, links, screen layouts) are off
  in Info.plist.
- Members who already have the app count as one "install" when they update.
  Expect a bump that isn't from ads.

## Apple's side

- **Tracking question** (App Tracking Transparency): once, after sign-in, before
  the notifications question. Yes = the advertising ID goes along. No = it doesn't,
  and Meta uses Aggregated Event Measurement. Never ask again or reward a yes
  (Apple 5.1.2(i)).
- **SKAdNetwork**: Apple needs no setup in an advertised app beyond updating the
  conversion value at first launch, which the SDK does. `SKAdNetworkItems` is only
  for apps that show ads. A copy of Apple's reports to our own server
  (`NSAdvertisingAttributionReportEndpoint`) is optional and off.
- **Europe**: the app isn't sold in the UK or the EU countries checked on Dec 26,
  2026 (DE, FR, IE, NL, ES, IT). Before selling there, the app must get consent
  before Meta's SDK starts (GDPR); today it starts right away.

## Do once in Meta

1. developers.facebook.com → My Apps → the Scribble app → **App settings → Basic**:
   the display name is "Scribble Golf Club" (if not, change `FacebookDisplayName`
   in Info.plist to match); privacy policy `https://scribblegolfclub.com/privacy/`.
   Under **iOS** (+ Add platform if it's missing): bundle ID
   `com.scribblegolfclub.app`, iPhone store ID `6841849408`. Save.
2. **App settings → Advanced**: connect your business portfolio and add your ad
   account under the advertising accounts.
3. If the top of the page says **Development**, switch the app to **Live**.
4. Same page, **Security → Client token**: copy it. On the Mac run
   `npm run meta:token` and paste it. Not the App secret; never paste either in chat.
5. Events Manager → the app → **Settings**: keep **automatic logging** of app
   events on. Turn **off** automatic advanced matching, automatic events without
   code, "Automatically include more app event details" and "Automatically send
   more app information", wherever they're shown.

## Release

1. The branch goes on `main` (that also puts the new privacy policy on the website).
2. `npm run upload:ios`. It stops if the token is missing and checks the finished
   app for Meta's settings before uploading.
3. Test with TestFlight (below).
4. App Store Connect: change **App Privacy** (docs/app-store.md), then + iOS App →
   1.1.2 → What's New → pick the build → add the tracking review note → Submit.
5. When it's live: Ads Manager → new campaign → App promotion → pick Scribble. The
   warning clears once Meta has real data; Meta doesn't publish how long that
   takes, so allow a few days.

## Test with TestFlight

1. Events Manager → the app → **Test events** (or
   developers.facebook.com/tools/app-ads-helper → pick the app → Test App Events).
2. Delete Scribble from the iPhone, install 1.1.2 from TestFlight, open it.
   Expect App Install and an app launch.
3. Sign in. The tracking question comes first, then notifications (iOS doesn't
   repeat questions already answered).
4. Make a brand-new account with another email and save its profile: one Complete
   Registration.
5. Start a casual round and enter one score: one Unlock Achievement. More scores,
   or closing and reopening the app: no second one. Do the same in a league and a
   tournament round dated today.
6. Look inside the events: no names, emails or scores.

Events can take 20 minutes or more to show in the overview.

## Changing things

- New SDK version: change the exact version in the Xcode project, and read its
  changelog for new automatic collection first (19.0 added two kinds, on by default).
- Anything new sent to Meta: change `/privacy/`, App Privacy and
  `ios/App/App/PrivacyInfo.xcprivacy` too.

Read for this (Dec 26, 2026): Meta's App Events for iOS, Aggregated Event
Measurement, Advertiser Tracking Enabled and event reference pages, the SDK's
source and changelog; Apple's User Privacy and Data Use, App Privacy Details, App
Tracking Transparency, privacy manifest and "Configuring an advertised app" pages.
