// Who the score buttons move to after a score goes in: the next row down
// that still needs one (wrapping to the top), or stay put when none does.
// Pure (tested). keys: rows in order; needs(key): no score there yet.
export function nextRow(keys, current, needs) {
  const i = keys.indexOf(current);
  const order = [...keys.slice(i + 1), ...keys.slice(0, Math.max(0, i))];
  return order.find(needs) ?? current;
}

// The buttons always on show; everything else (1–15, Clear) is under More.
export const QUICK_SCORES = [3, 4, 5, 6, 7];
export const MAX_SCORE = 15;
export const ALL_SCORES = Array.from({ length: MAX_SCORE }, (_, i) => i + 1);
