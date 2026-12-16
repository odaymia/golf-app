// Reads the Chaldean Cup notes (one ryder-cup-<year>.md per year, transcribed
// from Golf Genius) into rounds and matches. Pure: text in, data out.
//
// A match is "N. <Side> <players> vs <Side> <players> -> <RESULT>", over one
// or two lines. Players: "Name 5 4 3 … (41) + Name 4 4 …" (each their own
// card), "Name + Name 5 4 …" or "Name = Name 5 4 …" (only the team's score
// was kept: it goes on both cards, flagged teamScore). Scores: numbers, "-"
// or "X" (not entered), "X5" (picked up, 5 kept), "|" between the nines.

const SIDES = { blue: 'Team Blue', white: 'Team White' };
// Other spellings of the same person ({ "Timothy Smith": "Tim Smith" }),
// from aliases.json in the notes folder (setAliases).
let ALIASES = {};
export const setAliases = (a) => (ALIASES = a ?? {});

const clean = (name) => {
  const n = name.replace(/\s+/g, ' ').trim();
  return ALIASES[n] ?? n;
};

// "Blue Sinan Zakaria + Fady Semaan 6 6 4 … (45)" -> { side, players, teamScore }
export function parseSide(text) {
  const t = text
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/=\s*\d+\s*$/, ' ')
    .replace(/\|/g, ' ')
    .replace(/,.*$/, ' ') // ", both blank on hole 8 (picked up)"
    .replace(/:\s*IDENTICAL cards/gi, ' ')
    .replace(/"/g, '')
    .trim();
  const m = /^(Blue|White)\s+(.*)$/i.exec(t);
  if (!m) throw new Error(`No side in: ${text}`);
  const side = SIDES[m[1].toLowerCase()];
  const identical = /[A-Za-z)]\s*=\s*[A-Z]/.test(m[2]);
  const parts = m[2].split(identical ? /\s*=\s*/ : /\s+\+\s+/);
  const players = [];
  let pending = [];
  for (const part of parts) {
    const tokens = part.trim().split(/\s+/);
    const first = tokens.findIndex((x) => /^(\d+|-|X\d*)$/.test(x));
    const name = clean((first < 0 ? tokens : tokens.slice(0, first)).join(' '));
    const scores =
      first < 0
        ? null
        : tokens.slice(first).map((x) => {
            if (x === '-' || x === 'X') return null;
            const n = Number(x.replace(/^X/, ''));
            if (!Number.isInteger(n)) throw new Error(`Bad score "${x}" in: ${text}`);
            return n;
          });
    if (!scores) {
      pending.push(name);
      continue;
    }
    for (const p of pending) players.push({ name: p, scores, teamScore: true });
    players.push({ name, scores, teamScore: pending.length > 0 });
    pending = [];
  }
  if (pending.length) for (const p of pending) players.push({ name: p, scores: players.at(-1).scores, teamScore: true });
  // "Name = Name scores": the first part has no scores and is handled above.
  return { side, players, teamScore: players.some((p) => p.teamScore) };
}

// "BLUE 3&2 (GG 5 up)" -> { winner: 'Team Blue' | null (halved), text, conceded }
export function parseResult(text) {
  const t = text.trim();
  const owner = /OWNER:\s*(BLUE|WHITE) WIN/i.exec(t);
  if (owner) return { winner: SIDES[owner[1].toLowerCase()], text: t, conceded: true };
  if (/^HALVED/i.test(t)) return { winner: null, text: t, conceded: false };
  const m = /^(BLUE|WHITE)\b/i.exec(t);
  if (!m) throw new Error(`No result in: ${text}`);
  return { winner: SIDES[m[1].toLowerCase()], text: t, conceded: false };
}

export function parseYear(md, year) {
  const rounds = [];
  let round = null;
  let buf = null;
  const flush = () => {
    if (!buf) return;
    // Scores on their own lines ("Blue  h10-17: 4 4 5 … (32)   White h10-17: …"):
    // the match covers only those holes.
    const own = buf.slice(1).filter((l) => /^\s+(Blue|White)\s+h\d/.test(l));
    const lines = buf.filter((l) => !own.includes(l));
    buf = null;
    const line = lines.join(' ');
    let holes = null;
    const ownScores = {};
    for (const l of own) {
      for (const m of l.matchAll(/(Blue|White)\s+h(\d+)-(\d+):\s*([\d\s]+?)(?:\s*\(\d+\)|$)/g)) {
        ownScores[SIDES[m[1].toLowerCase()]] = m[4].trim().split(/\s+/).map(Number);
        holes = [Number(m[2]), Number(m[3])];
      }
    }
    const cut = line.lastIndexOf('->');
    // "… (41) -> 4 3 6 … (38)": the team's number worked out in the notes.
    const body = line.slice(0, own.length ? line.search(/\s—\s/) : cut).replace(/->\s*[\d\s]+(\(\d+\))?/g, ' ');
    const all = [...lines, ...own].join(' ');
    const resultText = all.slice(all.lastIndexOf('->') + 2);
    const [a, b] = body.replace(/^\s*\d+\.\s*/, '').split(/\s+vs\s+/);
    if (!b) throw new Error(`No "vs" in ${year} round ${round.number}: ${line}`);
    const sides = [a, b].map((x) => {
      if (!own.length) return parseSide(x);
      const t = x.trim().split(/\s+/);
      const side = SIDES[t[0].toLowerCase()];
      const names = t.slice(1).join(' ').split(/\s+\+\s+/).map(clean);
      if (!ownScores[side]) throw new Error(`No scores for ${side}: ${line}`);
      return { side, players: names.map((name) => ({ name, scores: ownScores[side], teamScore: true })), teamScore: true };
    });
    round.matches.push({ sides, holes, result: parseResult(resultText), line });
  };
  for (const raw of md.split('\n')) {
    const head = /^## Round (\d+)\s*—\s*(.*)$/.exec(raw);
    if (head) {
      flush();
      round = { number: Number(head[1]), title: head[2], matches: [] };
      rounds.push(round);
      continue;
    }
    if (raw.startsWith('## ') || raw.startsWith('# ')) {
      flush();
      round = null;
      continue;
    }
    if (!round) continue;
    if (/^\d+\.\s/.test(raw)) {
      flush();
      buf = [raw];
    } else if (buf && /^\s+vs\s/.test(raw)) {
      buf.push(raw.replace(/^\s+vs/, ' vs'));
    } else if (buf && /^\s+(Blue|White)\s+h\d/.test(raw)) {
      buf.push(raw); // 2023 R2 M1: scores on their own lines (handled by the caller)
    } else {
      flush();
    }
  }
  flush();
  return rounds;
}
