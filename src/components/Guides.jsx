// The how-to guides in the app (words in lib/guides.js): a full screen over
// whatever was open, so closing it puts you right back. openGuide(slug) opens
// one guide, openGuide() the list. Works with no signal.
import { useEffect, useRef, useState } from 'react';
import { GUIDE_EVENT, GUIDE_GROUPS, GUIDES, guideBySlug, guideUrl, openGuide, richParts } from '../lib/guides.js';
import { AppHeader, Icon, PageTitle, SectionHead } from './ui.jsx';

const Rich = ({ children }) => richParts(children).map((p, i) => (p.bold ? <b key={i}>{p.text}</b> : <span key={i}>{p.text}</span>));

// Mounted once beside the app.
export default function GuideHost() {
  const [stack, setStack] = useState([]); // slugs opened, null = the list
  useEffect(() => {
    const show = (e) => setStack([e.detail?.slug ?? null]);
    window.addEventListener(GUIDE_EVENT, show);
    return () => window.removeEventListener(GUIDE_EVENT, show);
  }, []);
  if (!stack.length) return null;
  return <Guides slug={stack.at(-1)} deep={stack.length > 1} onOpen={(s) => setStack((x) => [...x, s])} onBack={() => setStack((x) => x.slice(0, -1))} />;
}

export function Guides({ slug, deep = false, onOpen, onBack }) {
  const guide = guideBySlug(slug);
  const box = useRef(null);
  const [copied, setCopied] = useState(false);

  // The app behind stays put.
  useEffect(() => {
    const html = document.documentElement;
    html.classList.add('guiding');
    return () => html.classList.remove('guiding');
  }, []);
  useEffect(() => {
    setCopied(false);
    box.current?.scrollTo(0, 0);
    box.current?.focus({ preventScroll: true });
  }, [slug]);

  const share = async () => {
    const url = guideUrl(slug);
    try {
      if (navigator.share) await navigator.share({ title: `${guide.title} – Scribble Golf Club`, url });
      else {
        await navigator.clipboard.writeText(url);
        setCopied(true);
      }
    } catch {
      // closed the share sheet
    }
  };

  return (
    <div className="guides" ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={guide?.title ?? 'How-to guides'} onKeyDown={(e) => e.key === 'Escape' && onBack()}>
      <div className="screen">
        <AppHeader
          back={{ label: deep ? 'Back' : 'Close', ariaLabel: deep ? 'Back' : 'Close the guide', onClick: onBack }}
          action={
            guide && (
              <button className="text-btn" onClick={share}>
                {copied ? 'Link copied' : 'Share'}
              </button>
            )
          }
        />
        {guide ? (
          <>
            <PageTitle stop={false} sub={guide.intro}>
              {guide.title}
            </PageTitle>
            {guide.sections.map((s) => (
              <section key={s.title} className="gd-section">
                <h2>{s.title}</h2>
                {s.steps && (
                  <ol className="gd-steps">
                    {s.steps.map((x) => (
                      <li key={x}>
                        <p>
                          <Rich>{x}</Rich>
                        </p>
                      </li>
                    ))}
                  </ol>
                )}
                {s.items && (
                  <dl className="gd-items">
                    {s.items.map(([t, d]) => (
                      <div key={t}>
                        <dt>{t}</dt>
                        <dd>
                          <Rich>{d}</Rich>
                        </dd>
                      </div>
                    ))}
                  </dl>
                )}
                {s.text && (
                  <p>
                    <Rich>{s.text}</Rich>
                  </p>
                )}
                {s.tip && (
                  <p className="gd-tip">
                    <b>Good to know:</b> <Rich>{s.tip}</Rich>
                  </p>
                )}
              </section>
            ))}
            <SectionHead>Read next</SectionHead>
            <GuideRows guides={guide.next.map(guideBySlug)} onOpen={onOpen} />
            {!deep && (
              <button className="gd-all" onClick={() => onOpen(null)}>
                See all guides
              </button>
            )}
          </>
        ) : (
          <>
            <PageTitle stop={false} sub="Short, step-by-step help for everything in Scribble.">
              How-to guides
            </PageTitle>
            {GUIDE_GROUPS.map((g) => (
              <section key={g.key}>
                <SectionHead>{g.title}</SectionHead>
                <GuideRows guides={GUIDES.filter((x) => x.group === g.key)} onOpen={onOpen} />
              </section>
            ))}
          </>
        )}
      </div>
    </div>
  );
}

function GuideRows({ guides, onOpen }) {
  return (
    <ul className="gd-list">
      {guides.map((g) => (
        <li key={g.slug}>
          <button onClick={() => onOpen(g.slug)}>
            <span>
              <strong>{g.title}</strong>
              <em>{g.blurb}</em>
            </span>
            <Icon name="next" size={20} />
          </button>
        </li>
      ))}
    </ul>
  );
}

// A quiet "How it works" link on a screen; no slug opens the list.
export function GuideLink({ slug = null, children }) {
  return (
    <button className="gd-link" onClick={() => openGuide(slug)}>
      <Icon name="info" size={20} />
      <span>{children}</span>
    </button>
  );
}
