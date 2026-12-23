// Which notifications someone wants (privacy_settings.notify; the database
// triggers follow it, supabase/notification_settings.sql). Pure.

export const NOTIFY_GROUPS = [
  {
    title: 'Messages',
    rows: [
      { key: 'mention', label: 'Someone tags me', help: 'In a club chat, a post, a photo or a comment' },
      { key: 'club', label: 'Club chats', help: 'Every new message in your clubs' },
      { key: 'message', label: 'Direct messages' },
    ],
  },
  {
    title: 'Golf',
    rows: [
      { key: 'league', label: 'Leagues and tournaments', help: 'You’re added to one, or put in a group' },
      { key: 'review', label: 'Swing reviews', help: 'Between golfers and their instructors' },
    ],
  },
  {
    title: 'Posts and followers',
    rows: [
      { key: 'like', label: 'Likes' },
      { key: 'comment', label: 'Comments and replies' },
      { key: 'follow', label: 'New followers' },
    ],
  },
];
const KEYS = NOTIFY_GROUPS.flatMap((g) => g.rows.map((r) => r.key));

// Saved choices -> every switch. Missing = on, except the two newer ones,
// which start as what the person had picked for messages and comments
// (the same rule as wants_notification() in the database).
export function notifyChoices(saved) {
  const s = saved ?? {};
  const older = { club: s.message, mention: s.comment };
  return Object.fromEntries(KEYS.map((k) => [k, s[k] ?? older[k] ?? true]));
}

export function notifySummary(choices) {
  const on = KEYS.filter((k) => choices[k]).length;
  return on === KEYS.length ? 'All on' : on === 0 ? 'All off' : `${on} of ${KEYS.length} on`;
}
