// Moves every lock-screen live leaderboard for a round (iPhone Live
// Activities) when scores change, even with the app closed: league and
// tournament rounds ({ eventId }) and shared casual rounds ({ roundId }).
// The device that just entered scores calls this with the round's rows
// (src/lib/liveActivity.js pushLeaderboard); this sends each card in the
// round its own view (top 4 + that player's row) through Apple's push
// service (APNs).
//
// Deploy: Supabase dashboard -> Edge Functions -> Deploy a new function ->
// name it "push-leaderboard", paste this file (Verify JWT stays ON).
// Secrets (Edge Functions -> Secrets):
//   APNS_KEY_ID       the push key's Key ID (10 characters)
//   APNS_TEAM_ID      your Apple Team ID (10 characters)
//   APNS_PRIVATE_KEY  the whole AuthKey_XXXX.p8 file, BEGIN/END lines included
//   APNS_TOPIC        optional, default com.scribblegolfclub.app
// Needs supabase/live_activities.sql (and casual_rounds.sql). No npm
// packages: plain fetch + Web Crypto.

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const env = (k: string) => ((globalThis as any).Deno?.env.get(k) ?? '').trim();

type Row = { pos: string; name: string; score: string; thru: string; ids?: string[]; kind?: string; extra?: string };
type CardRow = { pos: string; name: string; score: string; thru: string; me: boolean; extra?: string };

// --- Pure helpers (tested in src/lib/pushLeaderboard.test.js) -------------

// One player's card: the top `limit` rows, with their own row swapped in
// last when they're further down (same rule as lockScreenBoard in the app).
export function cardState(rows: Row[], memberId: string | null, status: string, limit = 4) {
  const list = rows.map((r) => {
    const row: CardRow = {
      pos: String(r.pos ?? ''),
      name: String(r.name ?? '').slice(0, 24),
      score: String(r.score ?? ''),
      thru: String(r.thru ?? ''),
      me: !!memberId && (r.ids ?? []).includes(memberId),
    };
    if (r.extra != null) row.extra = String(r.extra);
    return { row, kind: r.kind };
  });
  // Your match beats your team (Ryder Cup), so the card shows your match.
  const mine = list.find((x) => x.row.me && x.kind !== 'team') ?? list.find((x) => x.row.me);
  let top = list.slice(0, limit);
  if (mine && !top.includes(mine)) top = [...list.slice(0, limit - 1), mine];
  const state: Record<string, unknown> = { rows: top.map((x) => x.row), status };
  if (mine) Object.assign(state, { myPos: mine.row.pos || '⛳', myScore: mine.row.score, myThru: mine.row.thru });
  return state;
}

// The APNs body for a Live Activity update (or end, for a final round).
export function apnsPayload(state: Record<string, unknown>, final: boolean, nowS = Math.floor(Date.now() / 1000)) {
  return {
    aps: {
      timestamp: nowS,
      event: final ? 'end' : 'update',
      'content-state': state,
      ...(final ? { 'dismissal-date': nowS + 30 * 60 } : {}),
    },
  };
}

const b64url = (bytes: Uint8Array | string) => {
  const bin = typeof bytes === 'string' ? bytes : String.fromCharCode(...bytes);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

// The token Apple wants on every push: an ES256 JWT signed with the .p8 key.
export async function apnsJwt(pem: string, keyId: string, teamId: string, nowS = Math.floor(Date.now() / 1000)) {
  const der = Uint8Array.from(atob(pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const head = b64url(JSON.stringify({ alg: 'ES256', kid: keyId }));
  const body = b64url(JSON.stringify({ iss: teamId, iat: nowS }));
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(`${head}.${body}`)));
  return `${head}.${body}.${b64url(sig)}`;
}

export async function boardHash(value: unknown) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(value)));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

// --- Server --------------------------------------------------------------

async function db(path: string, init: RequestInit = {}) {
  const key = env('SUPABASE_SERVICE_ROLE_KEY');
  const res = await fetch(`${env('SUPABASE_URL')}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Database: ${text}`);
  return text ? JSON.parse(text) : null;
}

// Apple accepts the same JWT for up to an hour; make a new one every 40 min.
let cachedJwt: { token: string; at: number } | null = null;
async function jwt() {
  const now = Math.floor(Date.now() / 1000);
  if (!cachedJwt || now - cachedJwt.at > 40 * 60) {
    cachedJwt = { token: await apnsJwt(env('APNS_PRIVATE_KEY'), env('APNS_KEY_ID'), env('APNS_TEAM_ID'), now), at: now };
  }
  return cachedJwt.token;
}

async function handler(req: Request) {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (!env('APNS_PRIVATE_KEY') || !env('APNS_KEY_ID') || !env('APNS_TEAM_ID')) return json({ skipped: 'push not set up' });
  try {
    const ures = await fetch(`${env('SUPABASE_URL')}/auth/v1/user`, {
      headers: { Authorization: req.headers.get('Authorization') ?? '', apikey: env('SUPABASE_ANON_KEY') },
    });
    if (!ures.ok) return json({ error: 'Sign in first.' }, 401);
    const user = await ures.json();

    const { eventId, roundId, rows, status } = await req.json();
    if ((!eventId && !roundId) || !Array.isArray(rows)) return json({ error: 'eventId or roundId, and rows, are needed' }, 400);
    let tokenFilter: string;
    let cardKey: string;
    if (eventId) {
      const [ev] = await db(`league_events?id=eq.${encodeURIComponent(eventId)}&select=id,league_id`);
      if (!ev) return json({ error: 'Round not found' }, 404);
      // Only people playing in (or running) the league can move its boards.
      const [member] = await db(`league_members?league_id=eq.${ev.league_id}&user_id=eq.${user.id}&role=neq.viewer&select=id`);
      if (!member) return json({ error: 'Not in this league' }, 403);
      tokenFilter = `event_id=eq.${encodeURIComponent(eventId)}`;
      cardKey = `e:${eventId}`;
    } else {
      // Casual: only the round's own players.
      const [player] = await db(`casual_round_players?round_id=eq.${encodeURIComponent(roundId)}&user_id=eq.${user.id}&select=player_id`);
      if (!player) return json({ error: 'Not in this round' }, 403);
      tokenFilter = `round_id=eq.${encodeURIComponent(roundId)}`;
      cardKey = `c:${roundId}`;
    }

    const tokens = await db(`live_activity_tokens?${tokenFilter}&select=token,member_id,player_key,env`);
    if (!tokens?.length) {
      console.log(`[push-leaderboard] ${cardKey}: no cards to update`);
      return json({ sent: 0, cards: 0 });
    }

    const board = rows.slice(0, 200);
    const final = status === 'Final';
    const hash = await boardHash({ board, final });
    const [lastPush] = await db(`live_board_hashes?key=eq.${encodeURIComponent(cardKey)}&select=board_hash`);
    if (lastPush?.board_hash === hash) {
      console.log(`[push-leaderboard] ${cardKey}: board unchanged, skipped`);
      return json({ sent: 0, unchanged: true });
    }
    await db('live_board_hashes?on_conflict=key', {
      method: 'POST',
      body: JSON.stringify({ key: cardKey, board_hash: hash, sent_at: new Date().toISOString() }),
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    });

    const auth = await jwt();
    const topic = `${env('APNS_TOPIC') || 'com.scribblegolfclub.app'}.push-type.liveactivity`;
    const gone: string[] = [];
    const failures: string[] = [];
    let sent = 0;
    await Promise.all(
      tokens.map(async (t: { token: string; member_id: string | null; player_key: string | null; env: string }) => {
        const host = t.env === 'sandbox' ? 'api.sandbox.push.apple.com' : 'api.push.apple.com';
        const res = await fetch(`https://${host}/3/device/${t.token}`, {
          method: 'POST',
          headers: {
            authorization: `bearer ${auth}`,
            'apns-topic': topic,
            'apns-push-type': 'liveactivity',
            'apns-priority': '10',
            'content-type': 'application/json',
          },
          body: JSON.stringify(apnsPayload(cardState(board, t.member_id ?? t.player_key, final ? 'Final' : 'Live'), final)),
        }).catch((e) => {
          failures.push(`${t.env} fetch failed: ${(e as Error).message}`);
          return null;
        });
        if (res?.ok) sent++;
        else if (res) {
          // Apple says why, e.g. {"reason":"BadDeviceToken"} / "InvalidProviderToken" / "TopicDisallowed".
          const why = await res.text().catch(() => '');
          failures.push(`${t.env} ${res.status} ${why}`);
          if (res.status === 410 || (res.status === 400 && /BadDeviceToken|DeviceTokenNotForTopic/.test(why))) gone.push(t.token);
        }
        if (res?.ok) await res.body?.cancel?.();
      }),
    );
    if (gone.length) {
      await db(`live_activity_tokens?token=in.(${gone.map((t) => `"${t}"`).join(',')})`, { method: 'DELETE' }).catch(() => {});
    }
    console.log(`[push-leaderboard] ${cardKey}: ${tokens.length} card(s), sent ${sent}${failures.length ? `, failed: ${failures.join(' | ')}` : ''}`);
    // Key ID and Team ID aren't secret; logging them helps match Apple's records on a 403.
    if (failures.some((f) => f.includes('403'))) {
      console.log(`[push-leaderboard] using APNS_KEY_ID="${env('APNS_KEY_ID')}" APNS_TEAM_ID="${env('APNS_TEAM_ID')}" topic="${topic}"`);
    }
    return json({ sent, removed: gone.length, failures });
  } catch (e) {
    return json({ error: (e as Error).message }, 500);
  }
}

if ((globalThis as any).Deno) (globalThis as any).Deno.serve(handler);
