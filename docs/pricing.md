# Pricing plan (live since Dec 22, 2026; leagues revised Jan 2, 2027)

The app is free to download and use. Everyone who plays needs a Scribble
account (members only). Organizers pay; players never do. Prices scale with
field size, so big events pay more and small groups can try everything free.

| What | Price | Limits |
|---|---|---|
| Casual round | Free | Up to **8 players** (two foursomes). |
| Crew | **$49 / year** | A regular group's recurring game: unlimited players, a running money tally across the season, group standings. **Not built yet.** (Free **Clubs**, the group chat with round plans, polls and tournament sign-ups, shipped Dec 2026 and stay free.) |
| Tournament | **Free** up to 16 players · **$19.99** up to 40 · **$49** up to 144 | Each organizer's **first tournament is free** at any size up to 144. Every round must fall within **7 days** of the first round. Over 144: club plan. |
| Annual tournament | Same as a tournament, **per year** | A tournament played every year (e.g. a group's Ryder Cup) is marked Annual. Each year ("Run it again") is a new paid tournament plan at the same prices: free up to 16, **$19.99** up to 40, **$49** up to 144. The first-tournament-free deal covers only its first year. Past years, champions and lifetime player records stay free forever. |
| League | **Free** up to 16 players · **$49** for 17–30 · **$99** for 31+ (the owner's call, Jan 2, 2027: cheap leagues bring in golfers; was $99 / $199 / $349) | A league over 16 players gets its **first 3 rounds free** (first season only; counted as rounds are added). Per season, free or paid: **15 played rounds or 12 months**, whichever comes first. Extra rounds sold as add-ons ($10 each or $49 for 10). |
| Club | **$999 / year** (**$499** founding price for the first 50 clubs) | Every league and tournament at the venue, any size, plus branding and staff accounts. Must stay above the price of the leagues it replaces. |

The old $9.99/month unlimited-tournaments plan is dropped: it overlapped
leagues and the club plan.

Why these numbers: a league fee spread over its players is about $5 each, easy
to add to dues. The club plan is still about a quarter of Golf Genius
(~$4,200/year per club). Treat the first season as the test and adjust.

## Counting rules
- Field size = players in the league/tournament (not watchers or organizers
  who aren't playing).
- A league round counts once it has a score or is marked final. Deleted or
  rained-out rounds with no scores don't use one up.
- League clock: 12 months from the league's creation.
- Tournament window: first round date through first + 6 days. An annual
  tournament's window counts only this year's rounds.
- Annual tournaments: a plan counts only purchases made since this year
  started (`league_season_start()`, the current row in league_seasons);
  `plan_for_league` reports `edition` (1, 2, …) and `firstFree` only for
  edition 1. Running it again is never blocked by plans: the new year
  starts free (up to 16) and the organizer pays on the tournament page.
- Existing leagues/tournaments created before limits go live are grandfathered.

## How it's built
- All limits and prices (integer cents) live in `src/lib/plans.js` (tested)
  behind `PLANS_LIVE = false`: `LIMITS`, `TOURNAMENT_TIERS`, `LEAGUE_TIERS`,
  `PRICES`, `tierFor(kind, players)`, `fieldSizeProblem(...)`. Flip
  `PLANS_LIVE` to true only when payments work, so nobody is blocked with no
  way to pay.
- The app checks: casual Setup player count; adding league/tournament rounds
  (phone Add round, desktop Schedule, Ryder Cup Rounds step).
- Not wired yet: `fieldSizeProblem` (adding players past the paid tier) and
  Crew. Field size must be checked where players are added (Add members,
  roster import, email invites, and `join_league` on the server), with the
  paid tier read from the `purchases` table below.
- Before going live, also enforce server-side (a database check on
  `league_events` insert and on new players, and what each league has paid
  for in a `purchases` table written only by the Stripe webhook), since
  anything in the app can be bypassed.

## Payments
- Built (test mode first): Stripe Checkout + webhook + customer portal, see
  docs/billing-setup.md. Organizer plans sell on Stripe's web checkout to
  avoid the 15–30% store fee.
- Store apps: Apple/Google generally require in-app purchase for digital
  goods; US rules changed in 2025 to allow linking out to web checkout.
  Check the current rules when submitting.
- Turn pricing on in January, when spring leagues sign up, with founding
  prices for early organizers.
- Wording: "side games", never "bet"/"wager" (App Store).
