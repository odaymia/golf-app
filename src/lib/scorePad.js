// Who the score buttons move to after a score goes in: the next row down
// that still needs one (wrapping to the top), or stay put when none does.
// Pure (tested). keys: rows in order; needs(key): no score there yet.
export function nextRow(keys, current, needs) {
  const i = keys.indexOf(current);
  const order = [...keys.slice(i + 1), ...keys.slice(0, Math.max(0, i))];
  return order.find(needs) ?? current;
}

// The buttons always on show, two under par to two over: 1–5 on a par 3,
// 2–6 on a par 4, 3–7 on a par 5. Everything else (1–15, Clear) is under More.
export const quickScores = (par) => {
  const first = Math.max(1, (Number(par) || 4) - 2);
  return [0, 1, 2, 3, 4].map((i) => first + i);
};
export const MAX_SCORE = 15;
export const ALL_SCORES = Array.from({ length: MAX_SCORE }, (_, i) => i + 1);
