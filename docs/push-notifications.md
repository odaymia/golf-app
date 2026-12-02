# Push notifications (iPhone app)

Likes, comments, replies, mentions, follows and follow requests, messages,
league invites, rounds you were put in, and swing reviews arrive on the
lock screen even when Scribble is closed. Tapping one opens the post, the
chat, the profile, follow requests, the Studio or the Golf home. The app
icon's red number is the unread count.

How it works:
- The app asks once ("Scribble Would Like to Send You Notifications") after
  sign-in and saves this phone's token: `save_push_device()` in
  supabase/push_notifications.sql. Signing out removes it
  (`forget_push_device()`).
- The database triggers that already fill `public.notifications` still
  decide who gets what, honoring mutes and blocks.
- A **Database Webhook** sends each new or updated notification row to the
  **send-push** Edge Function. That function writes the text, looks up the
  person's phones and sends them through Apple (APNs). It uses the same
  key as the live leaderboard.

## One-time setup
1. **SQL:** run `supabase/push_notifications.sql` in the SQL Editor.
2. **Function:** go to Edge Functions → Deploy a new function, name it
   `send-push`, paste `supabase/functions/send-push/index.ts`, and Deploy.
   Then open its settings and turn **Verify JWT OFF**. The webhook secret
   below is the lock.
3. **Secret:** go to Edge Functions → Secrets and add `PUSH_WEBHOOK_SECRET`
   with any long random text. The APNS_* secrets from the live leaderboard
   are reused.
4. **Webhook:** go to Database → Webhooks → Create a new hook.
   - Name: `send-push`
   - Table: `public.notifications`
   - Events: **Insert** and **Update**
   - Type: **Supabase Edge Functions** → `send-push`, method POST
   - HTTP Headers: add `x-webhook-secret` with the same text as
     `PUSH_WEBHOOK_SECRET`
   - Save. If Supabase asks to enable webhooks, say yes.

## Checking it
- Edge Functions → send-push → Logs. Each push writes a line like
  `[send-push] like -> 1 phone(s), sent 1`, or the reason Apple refused it.
- Table Editor → `push_devices` lists each phone that allowed notifications.
  `sandbox` means a build installed from Xcode; TestFlight and App Store
  builds are `production`.
