import { MATCH_FORMATS } from '../../lib/league/event.js';
import SplitEditor, { POINT_CHOICES } from '../SplitEditor.jsx';

// A match play round's format, what each match is worth, and the stretches
// of a split round. value: { format, split, points }; n: holes in its course.
export default function RoundFormatFields({ value, n, disabled = false, onChange }) {
  const { format, split, points } = value;
  return (
    <>
      <div className={format === 'split' ? '' : 'row2 format-row'}>
        <label className="field">
          <span>Format</span>
          <select value={format} disabled={disabled} onChange={(e) => onChange({ ...value, format: e.target.value })}>
            {Object.entries(MATCH_FORMATS).map(([k, f]) => (
              <option key={k} value={k}>
                {f.short}
              </option>
            ))}
            <option value="split">Split round (three 6s, six 3s…)</option>
          </select>
        </label>
        {format !== 'split' && (
          <label className="field">
            <span>Points per match</span>
            <select value={points} disabled={disabled} onChange={(e) => onChange({ ...value, points: Number(e.target.value) })}>
              {POINT_CHOICES.map((p) => (
                <option key={p} value={p}>
                  {p} point{p === 1 ? '' : 's'}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {format === 'split' ? (
        <SplitEditor points segs={split} n={n} onChange={(next) => onChange({ ...value, split: next })} />
      ) : (
        <p className="hint">
          {MATCH_FORMATS[format].size === 2 && '2 vs 2. '}
          {MATCH_HELP[format]}
          {points > 1 && ` A halved match is ${points / 2} each.`}
        </p>
      )}
    </>
  );
}

export const MATCH_HELP = {
  fourball: 'Best ball: everyone plays their own ball and the better score on each hole counts.',
  shamble: 'Pick the best drive, then everyone plays their own ball in. Both balls are added together for the team score.',
  scramble: 'Everyone hits, the team picks the best shot every time; one team score per hole.',
  foursomes: 'Partners take turns hitting one ball; one team score per hole.',
  singles: 'One player against one player.',
};
