import { MATCH_FORMATS } from '../lib/league/event.js';
import { shapeName, splitInto, splitShape, splitShapes } from '../lib/league/ryder.js';

// Stretches of holes for a split round: each one's last hole and format
// (the next stretch starts on the following hole; the last ends on hole n).
// Points a Ryder Cup match can be worth (a halve splits it).
export const POINT_CHOICES = [1, 2, 3, 4, 5];

// points: show and set what each stretch is worth (Ryder Cup).
// formats: the formats a stretch may use ([] = holes only, 1 vs 1);
// names: other words for them; fill: what new stretches start as.
export default function SplitEditor({ segs, n, onChange, formats = Object.keys(MATCH_FORMATS), names = {}, fill, hint, points = false }) {
  const set = (i, patch) => {
    const next = segs.map((x, j) => (j === i ? { ...x, ...patch } : { ...x }));
    // Keep the stretches joined up: each starts after the one before.
    for (let j = 1; j < next.length; j++) next[j].from = next[j - 1].to + 1;
    next[next.length - 1].to = n;
    onChange(next);
  };
  const add = () => {
    const last = segs[segs.length - 1];
    if (last.to - last.from < 1) return;
    const mid = Math.floor((last.from + last.to) / 2);
    onChange([...segs.slice(0, -1), { ...last, to: mid }, { from: mid + 1, to: n, format: 'singles', points: 1 }]);
  };
  const remove = (i) => {
    const next = segs.filter((_, j) => j !== i).map((x) => ({ ...x }));
    next[0].from = 1;
    for (let j = 1; j < next.length; j++) next[j].from = next[j - 1].to + 1;
    next[next.length - 1].to = n;
    onChange(next);
  };
  const shape = splitShape(segs);
  const many = segs.length > 3; // a dropdown each, so six matches fit the page
  return (
    <div className="split-editor">
      <p className="hint">{hint ?? (points ? 'Pick a format and points for each stretch of holes. Each stretch is its own match; a singles stretch is two matches (first vs first, second vs second). A halved match splits its points.' : 'Pick a format for each stretch of holes. Each stretch is its own match; a singles stretch is two matches (first vs first, second vs second).')}</p>
      <div className="chips split-presets" role="group" aria-label="How to split the round">
        {splitShapes(n).map(([parts, size]) => {
          const name = shapeName(parts, size);
          return (
            <button key={parts} className={`chip ${shape === name ? 'on' : ''}`} aria-pressed={shape === name} aria-label={name} onClick={() => onChange(splitInto(segs, n, parts, fill))}>
              {name.replace('-hole matches', 's')}
            </button>
          );
        })}
      </div>
      {segs.map((x, i) => (
        <div key={i} className="split-row">
          <div className="split-row-head">
            <span className="split-holes">
              Holes {x.from}–
              {i === segs.length - 1 ? (
                x.to
              ) : (
                <select value={x.to} onChange={(e) => set(i, { to: Number(e.target.value) })} aria-label={`Stretch ${i + 1} last hole`}>
                  {Array.from({ length: n - x.from - (segs.length - 1 - i) + 1 }, (_, k) => x.from + k).map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              )}
            </span>
            <span className="split-points">
              {points && (
                <select value={x.points ?? 1} onChange={(e) => set(i, { points: Number(e.target.value) })} aria-label={`Holes ${x.from}–${x.to} points`}>
                  {POINT_CHOICES.map((p) => (
                    <option key={p} value={p}>
                      {x.format === 'singles' ? `${p} pt${p === 1 ? '' : 's'} each` : `${p} point${p === 1 ? '' : 's'}`}
                    </option>
                  ))}
                </select>
              )}
            </span>
            {segs.length > 2 && (
              <button className="btn btn-ghost btn-small" onClick={() => remove(i)} aria-label={`Remove stretch ${i + 1}`}>
                ✕
              </button>
            )}
          </div>
          {formats.length > 0 && many && (
            <select className="split-format" value={x.format} onChange={(e) => set(i, { format: e.target.value })} aria-label={`Holes ${x.from}–${x.to} format`}>
              {formats.map((k) => (
                <option key={k} value={k}>
                  {names[k] ?? MATCH_FORMATS[k].short}
                </option>
              ))}
            </select>
          )}
          {formats.length > 0 && !many && (
            <div className="chips split-formats" role="radiogroup" aria-label={`Holes ${x.from}–${x.to} format`}>
              {formats.map((k) => (
                <button key={k} role="radio" aria-checked={x.format === k} className={`chip ${x.format === k ? 'on' : ''}`} onClick={() => set(i, { format: k })}>
                  {names[k] ?? MATCH_FORMATS[k].short}
                </button>
              ))}
            </div>
          )}
        </div>
      ))}
      {segs.length < 6 && segs[segs.length - 1].to - segs[segs.length - 1].from >= 1 && (
        <button className="link small-link" onClick={add}>
          + Add a stretch
        </button>
      )}
    </div>
  );
}
