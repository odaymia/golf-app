// Push notifications: every new row in public.notifications (likes,
// comments, replies, mentions, follows, messages, league invites, rounds,
// swing reviews) goes to that person's phones through Apple (APNs), with
// the unread count as the app icon's badge. The database triggers already
// skip muted types and blocked people, so this only delivers.
//
// Wiring (docs/push-notifications.md): a Supabase Database Webhook on
// public.notifications (Insert + Update) calls this function with the header
//   x-webhook-secret: <PUSH_WEBHOOK_SECRET>
// Deploy: Edge Functions -> Deploy a new function -> "send-push", paste this
// file, and turn OFF "Verify JWT" (the webhook secret is the lock).
// Secrets: PUSH_WEBHOOK_SECRET (any long random text, same as the webhook
// header), plus the APNS_KEY_ID / APNS_TEAM_ID / APNS_PRIVATE_KEY already
// set for push-leaderboard. Needs supabase/push_notifications.sql.

const env = (k: string) => ((globalThis as any).Deno?.env.get(k) ?? '').trim();
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

type Note = {
  id: string;
  user_id: string;
  actor_id: string;
  type: string;
  post_id?: string | null;
  conversation_id?: string | null;
  review_id?: string | null;
  league_id?: string | null;
  event_id?: string | null;
  body?: string | null;
  count?: number | null;
  read_at?: string | null;
  created_at?: string | null;
};

// --- Pure helpers (tested in src/lib/sendPush.test.js) ---------------------

// A message notification's body for a video or photo ("Video", "Video: caption",
// "Photo", each maybe after "Club name · "), or null for anything else.
export function mediaMessage(body: string) {
  const m = /^(?:(.*?) · )?(Video|Photo)(?:: ([\s\S]*))?$/.exec(body);
  if (!m) return null;
  return { club: m[1] ?? '', kind: m[2].toLowerCase(), caption: (m[3] ?? '').trim() };
}

// Same wording as the app's Notifications screen (lib/notifications.js).
export function pushText(n: Note, actor: string) {
  const body = (n.body ?? '').trim();
  const who = actor || 'Someone';
  switch (n.type) {
    case 'like':
      return `${who} liked your post.`;
    case 'comment':
      return `${who} commented: ${body}`;
    case 'reply':
      return `${who} replied to your comment: ${body}`;
    case 'mention':
      // In a club chat the body is "Club name · message".
      if (n.conversation_id) return `${who} tagged you in ${body}`;
      // No comment: tagged in the post itself (its caption or a photo).
      if (n.post_id && !n.comment_id) return body ? `${who} tagged you in a post: ${body}` : `${who} tagged you in a post.`;
      return `${who} mentioned you in a comment: ${body}`;
    case 'follow':
      return `${who} started following you.`;
    case 'follow_request':
      return `${who} asked to follow you.`;
    case 'follow_accept':
      return `${who} accepted your follow request.`;
    case 'message': {
      // A video or photo (club chats start with "Club name · "): "Sean sent a video".
      const media = mediaMessage(body);
      if (media) return `${who} sent a ${media.kind}${media.club ? ` in ${media.club}` : ''}${media.caption ? `: ${media.caption}` : ''}`;
      return `${who}: ${body}`;
    }
    case 'review_request':
      return body ? `${who} sent you a swing to review: “${body}”` : `${who} sent you a swing to review.`;
    case 'review_answer':
      return `${who} reviewed your swing: ${body}`;
    case 'review_message':
      return `${who} wrote about your swing: ${body}`;
    case 'review_followup':
      return `${who} replied about their swing: ${body}`;
    case 'review_rated':
      return `${who} rated your swing review ${body}.`;
    case 'review_returned':
      return `${who} asked for a new swing video${body ? `: ${body}` : ''}. It doesn’t count toward your month.`;
    case 'league_invite':
      return `${who} added you to ${body || 'a league'}. Accept it on your Golf home screen.`;
    case 'round_added':
      return `${who} put you in ${body || 'a round'}. Say if you're in on your Golf home screen.`;
    case 'subs_open':
      return `${who} opened subscriptions${body ? `, ${body}` : ''}. You asked to hear first.`;
    default:
      return '';
  }
}

// Push for a webhook event? New rows yes; an update only when the row came
// back to the top unread (a new message in the same chat, a re-like).
export function shouldPush(kind: string, record: Note | null, old: Note | null) {
  if (!record || record.read_at) return false;
  if (kind === 'INSERT') return true;
  if (kind === 'UPDATE') return !!old && record.created_at !== old.created_at;
  return false;
}

// The APNs body: the text, a sound, the badge, and what to open on tap.
export function alertPayload(n: Note, text: string, badge: number) {
  const open: Record<string, string> = { kind: n.type, actorId: n.actor_id };
  if (n.post_id) open.postId = n.post_id;
  if (n.conversation_id) open.conversationId = n.conversation_id;
  if (n.league_id) open.leagueId = n.league_id;
  if (n.event_id) open.eventId = n.event_id;
  return {
    aps: { alert: { body: text.length > 220 ? `${text.slice(0, 217)}…` : text }, sound: 'default', badge },
    ...open,
  };
}

const b64url = (bytes: Uint8Array | string) => {
  const bin = typeof bytes === 'string' ? bytes : String.fromCharCode(...bytes);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

// Same ES256 token as push-leaderboard (kept in both: each function is one
// pasted file).
export async function apnsJwt(pem: string, keyId: string, teamId: string, nowS = Math.floor(Date.now() / 1000)) {
  const der = Uint8Array.from(atob(pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const head = b64url(JSON.stringify({ alg: 'ES256', kid: keyId }));
  const body = b64url(JSON.stringify({ iss: teamId, iat: nowS }));
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(`${head}.${body}`)));
  return `${head}.${body}.${b64url(sig)}`;
}

// --- Server --------------------------------------------------------------

async function db(path: string, init: RequestInit = {}) {
  const key = env('SUPABASE_SERVICE_ROLE_KEY');
  return fetch(`${env('SUPABASE_URL')}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  });
}

let cachedJwt: { token: string; at: number } | null = null;
async function jwt() {
  const now = Math.floor(Date.now() / 1000);
  if (!cachedJwt || now - cachedJwt.at > 40 * 60) {
    cachedJwt = { token: await apnsJwt(env('APNS_PRIVATE_KEY'), env('APNS_KEY_ID'), env('APNS_TEAM_ID'), now), at: now };
  }
  return cachedJwt.token;
}

async function handler(req: Request) {
  if (req.method !== 'POST') return new Response('POST only', { status: 405 });
  const secret = env('PUSH_WEBHOOK_SECRET');
  if (!secret || req.headers.get('x-webhook-secret') !== secret) return json({ error: 'Not allowed' }, 401);
  if (!env('APNS_PRIVATE_KEY')) {
    console.log('[send-push] APNS_PRIVATE_KEY secret is missing');
    return json({ skipped: 'push not set up' });
  }

  const { type, record, old_record } = await req.json();
  const n = record as Note;
  if (!shouldPush(type, n, old_record)) {
    console.log(`[send-push] ${type} ${n?.type}: nothing new to push, skipped`);
    return json({ skipped: true });
  }

  const devices = await (await db(`push_devices?user_id=eq.${n.user_id}&platform=eq.ios&select=token,env`)).json();
  if (!devices?.length) {
    console.log(`[send-push] ${n.type}: no phones saved for this person (they haven't allowed notifications in the iPhone app)`);
    return json({ sent: 0, devices: 0 });
  }

  const [profile] = await (await db(`public_profiles?id=eq.${n.actor_id}&select=display_name,username`)).json();
  const actor = profile?.display_name || (profile?.username ? `@${profile.username}` : '');
  const text = pushText(n, actor);
  if (!text) {
    console.log(`[send-push] ${n.type}: unknown type, skipped`);
    return json({ skipped: 'unknown type' });
  }

  // Badge: everything still unread for them.
  const unread = await db(`notifications?user_id=eq.${n.user_id}&read_at=is.null&select=id`, {
    headers: { Prefer: 'count=exact', Range: '0-0' },
  });
  const badge = Number(unread.headers.get('content-range')?.split('/')[1]) || 1;
  await unread.body?.cancel?.();

  const auth = await jwt();
  const topic = env('APNS_TOPIC') || 'com.scribblegolfclub.app';
  const payload = JSON.stringify(alertPayload(n, text, badge));
  const failures: string[] = [];
  const gone: string[] = [];
  let sent = 0;
  await Promise.all(
    devices.map(async (d: { token: string; env: string }) => {
      const host = d.env === 'sandbox' ? 'api.sandbox.push.apple.com' : 'api.push.apple.com';
      const res = await fetch(`https://${host}/3/device/${d.token}`, {
        method: 'POST',
        headers: {
          authorization: `bearer ${auth}`,
          'apns-topic': topic,
          'apns-push-type': 'alert',
          'apns-priority': '10',
          ...(n.conversation_id ? { 'apns-thread-id': n.conversation_id } : {}),
          'content-type': 'application/json',
        },
        body: payload,
      }).catch((e) => {
        failures.push(`${d.env} fetch failed: ${(e as Error).message}`);
        return null;
      });
      if (res?.ok) {
        sent++;
        await res.body?.cancel?.();
      } else if (res) {
        const why = await res.text().catch(() => '');
        failures.push(`${d.env} ${res.status} ${why}`);
        if (res.status === 410 || (res.status === 400 && /BadDeviceToken|DeviceTokenNotForTopic/.test(why))) gone.push(d.token);
      }
    }),
  );
  if (gone.length) await db(`push_devices?token=in.(${gone.map((t) => `"${t}"`).join(',')})`, { method: 'DELETE' }).catch(() => {});
  console.log(`[send-push] ${n.type} -> ${devices.length} phone(s), sent ${sent}${failures.length ? `, failed: ${failures.join(' | ')}` : ''}`);
  return json({ sent, failures });
}

if ((globalThis as any).Deno) (globalThis as any).Deno.serve(handler);
