import { TEAM_COLORS } from '../lib/league/teamColors.js';

// Swatches for one Ryder Cup team; the other team's color can't be picked.
export default function TeamColorPicker({ team, value, taken, disabled = false, onChange }) {
  return (
    <div className="team-colors" role="group" aria-label={`${team} color`}>
      {Object.entries(TEAM_COLORS).map(([k, c]) => (
        <button
          key={k}
          type="button"
          className={k === value ? 'on' : ''}
          aria-pressed={k === value}
          aria-label={k === taken ? `${c.label}, taken by the other team` : c.label}
          disabled={disabled || k === taken}
          onClick={() => k !== value && onChange(k)}
        >
          <i style={{ background: c.hex }}>{k === value ? '✓' : ''}</i>
          <span>{c.label}</span>
        </button>
      ))}
    </div>
  );
}
