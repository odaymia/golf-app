// iPhone, before Apple's own "Would Like to Send You Notifications" question:
// says what the alerts are for. Not now leaves Apple's question unasked, so
// Settings → Notifications can still turn them on.
import { useEffect, useRef, useState } from 'react';
import { Logo } from './ui.jsx';

const EXAMPLES = [
  ['New round', 'Mike put you in Saturday’s round.'],
  ['Dave', 'You in for 18 on Sunday?'],
];

// Shows the screen over whatever is open; answers true (Turn on alerts) or false.
let show = null;
export const askAboutAlerts = () => new Promise((answer) => (show ? show(answer) : answer(false)));

export default function PushAskHost() {
  const [answer, setAnswer] = useState(null);
  useEffect(() => {
    show = (fn) => setAnswer(() => fn);
    return () => {
      show = null;
    };
  }, []);
  if (!answer) return null;
  return (
    <PushAsk
      onAnswer={(yes) => {
        setAnswer(null);
        answer(yes);
      }}
    />
  );
}

export function PushAsk({ onAnswer }) {
  const box = useRef(null);
  useEffect(() => {
    const html = document.documentElement;
    html.classList.add('touring');
    box.current?.focus({ preventScroll: true });
    return () => html.classList.remove('touring');
  }, []);
  return (
    <div className="tour" ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="push-ask-title">
      <div className="tour-card">
        <div className="tour-top" />
        <div className="tour-art" aria-hidden="true">
          <div className="pa-cards">
            {EXAMPLES.map(([who, what]) => (
              <div key={who} className="pa-card">
                <span className="pa-icon">
                  <Logo />
                </span>
                <span>
                  <b>{who}</b>
                  <em>{what}</em>
                </span>
              </div>
            ))}
          </div>
        </div>
        <div className="tour-words">
          <h1 id="push-ask-title" className="tour-title">
            Know when your group is playing
          </h1>
          <p className="tour-body">Get an alert when you’re put in a round, added to a league or messaged by a friend. You choose which ones in Settings.</p>
        </div>
        <div className="pa-nav">
          <button className="act act-pine" onClick={() => onAnswer(true)}>
            <span>Turn on alerts</span>
          </button>
          <button className="btn btn-ghost full tour-back" onClick={() => onAnswer(false)}>
            Not now
          </button>
        </div>
      </div>
    </div>
  );
}
