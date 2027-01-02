import { Icon, PenLine } from '../ui.jsx';

// Where you are in a step-by-step setup; tap a step to go to it.
// With more than three steps only the current one shows its name; with more
// than five the circles sit close together so they fit a small phone.
export default function Steps({ steps, step, goTo, label }) {
  return (
    <ol className={`steps ${steps.length > 3 ? 'many' : ''} ${steps.length > 5 ? 'lots' : ''}`} aria-label={label}>
      {steps.map((name, i) => (
        <li key={name} className={i < step ? 'done' : i === step ? 'now' : ''}>
          <button onClick={() => goTo(i)} aria-current={i === step ? 'step' : undefined} aria-label={`${name}${i < step ? ', done' : ''}`}>
            <b>{steps.length > 3 && i < step ? <Icon name="check" size={16} /> : i + 1}</b>
            <span>
              {name}
              {i === step && <PenLine />}
            </span>
            {steps.length <= 3 && i < step && <Icon name="check" size={18} />}
          </button>
        </li>
      ))}
    </ol>
  );
}
