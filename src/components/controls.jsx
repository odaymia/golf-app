// Small shared form controls: switches, toggles, segmented and option pickers.
import { useState } from 'react';

// A whole-number box you can type in freely (clear it, type 12): the number
// is kept while typing whenever it's in range, and clamped to min..max when
// you leave the box or press Enter. Tapping it selects the number.
export function NumberField({ value, min, max, onChange, className, ...props }) {
  const [draft, setDraft] = useState(null);
  const clamp = (n) => Math.min(max, Math.max(min, n));
  const commit = () => {
    if (draft === null) return;
    const n = Number(draft);
    onChange(clamp(draft === '' || !Number.isFinite(n) ? value : n));
    setDraft(null);
  };
  return (
    <input
      {...props}
      className={className}
      inputMode="numeric"
      value={draft ?? String(value)}
      onFocus={(e) => e.target.select()}
      onChange={(e) => {
        const text = e.target.value.replace(/\D/g, '').slice(0, String(max).length);
        setDraft(text);
        const n = Number(text);
        if (text !== '' && n >= min && n <= max) onChange(n);
      }}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
    />
  );
}

// − [12] +. label: what's being counted ("players").
export function Stepper({ value, min, max, onChange, label }) {
  return (
    <div className="stepper">
      <button type="button" className="step" aria-label={`Fewer ${label}`} disabled={value <= min} onClick={() => onChange(Math.max(min, value - 1))}>
        −
      </button>
      <NumberField className="count-input" aria-label={`Number of ${label}`} value={value} min={min} max={max} onChange={onChange} />
      <button type="button" className="step" aria-label={`More ${label}`} disabled={value >= max} onClick={() => onChange(Math.min(max, value + 1))}>
        +
      </button>
    </div>
  );
}

export function Switch({ checked, onChange, disabled, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className={`switch ${checked ? 'on' : ''}`}
      onClick={() => onChange(!checked)}
    >
      <span />
    </button>
  );
}

export function Toggle({ label, checked, onChange }) {
  return (
    <div className="toggle">
      <span>{label}</span>
      <Switch checked={checked} onChange={onChange} label={label} />
    </div>
  );
}

// One-of-N segmented buttons. options: [[value, label], ...]
export function Seg({ value, options, onChange, wide = true }) {
  return (
    <div className={`seg ${wide ? 'wide' : ''}`}>
      {options.map(([v, label]) => (
        <button key={String(v)} type="button" aria-pressed={value === v} className={value === v ? 'on' : ''} onClick={() => onChange(v)}>
          {label}
        </button>
      ))}
    </div>
  );
}

// Big tappable cards with a title and a line of help. options: { value: { label, help } }
export function OptionCards({ value, options, onChange, only }) {
  const keys = only ?? Object.keys(options);
  return (
    <div className="stack">
      {keys.map((k) => (
        <button key={k} type="button" className={`option ${value === k ? 'on' : ''}`} onClick={() => onChange(k)}>
          {options[k].label}
          <span className="option-help">{options[k].help}</span>
        </button>
      ))}
    </div>
  );
}

// One setting on a line: its name, then its control. wide = control goes
// under the name. note: a small line under both.
export function FormRow({ label, note, wide = false, children }) {
  return (
    <div className={`fr ${wide ? 'wide' : ''}`}>
      <div className="fr-main">
        <span className="fr-label">{label}</span>
        <div className="fr-control">{children}</div>
      </div>
      {note && <div className="fr-note">{note}</div>}
    </div>
  );
}

// A setting picked from a list, reading as "When 2 down ›". options: [[value, label], ...]
export function PickerRow({ label, value, options, onChange, note }) {
  return (
    <FormRow label={label} note={note}>
      <span className="pick">
        <select aria-label={label} value={value} onChange={(e) => onChange(options.find(([v]) => String(v) === e.target.value)[0])}>
          {options.map(([v, text]) => (
            <option key={String(v)} value={v}>
              {text}
            </option>
          ))}
        </select>
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
          <path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
    </FormRow>
  );
}

export function SwitchRow({ label, checked, onChange, note }) {
  return (
    <FormRow label={label} note={note}>
      <Switch checked={checked} onChange={onChange} label={label} />
    </FormRow>
  );
}
