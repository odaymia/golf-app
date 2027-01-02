import { useState } from 'react';
import { leagueSettings } from '../../lib/league/format.js';
import { draftRules, draftText, FALLBACK_RULE, leagueFacts, MAX_RULE_LENGTH, MAX_RULES, normalizeRules, QUESTION_PAGES, RULE_SECTIONS, rulesBySection } from '../../lib/league/rules.js';
import { uuid } from '../../lib/league/tournamentSetup.js';
import { updateLeague } from '../../lib/leagueApi.js';
import { Toggle } from '../controls.jsx';
import Steps from '../setup/Steps.jsx';
import { ActionButton, AppHeader, Disclosure, PageTitle, SectionHead } from '../ui.jsx';

// League rules: everyone in the league reads them. Organizers answer a few
// questions, Scribble drafts the rules, and they can edit them any time
// (saved as settings.rules; lib/league/rules.js). Format, scoring and payouts
// come straight from the league's settings.
export default function LeagueRules({ league, isAdmin, reload, onBack }) {
  const saved = normalizeRules(league.settings?.rules);
  const [draft, setDraft] = useState(null); // the rules being written (null = reading)
  const [answers, setAnswers] = useState({});
  const [page, setPage] = useState(0); // question page; QUESTION_PAGES.length = the draft
  const [asking, setAsking] = useState(false); // came through the questions
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pages = QUESTION_PAGES.length;

  const open = (at) => {
    setDraft(saved);
    setAnswers(saved.answers);
    setPage(at);
    setAsking(at < pages);
    setTouched(false);
    setError('');
    window.scrollTo(0, 0);
  };
  const close = () => {
    if (busy || (touched && !confirm('Leave without saving your rules?'))) return;
    setDraft(null);
    window.scrollTo(0, 0);
  };
  // Reaching the draft writes the rules from the answers.
  const go = (n) => {
    if (n === pages && page < pages) setDraft((r) => draftRules(r, answers));
    setPage(n);
    window.scrollTo(0, 0);
  };
  const change = (patch) => {
    setTouched(true);
    setDraft((r) => ({ ...r, ...patch }));
  };

  async function save() {
    setBusy(true);
    setError('');
    try {
      await updateLeague(league.id, { settings: { ...league.settings, rules: { ...normalizeRules(draft), updatedAt: new Date().toISOString() } } });
      await reload();
      setDraft(null);
    } catch (e) {
      setError(e.message);
    }
    setBusy(false);
    window.scrollTo(0, 0);
  }

  if (!draft) return <Read league={league} rules={saved} isAdmin={isAdmin} onBack={onBack} onQuestions={() => open(0)} onEdit={() => open(pages)} />;

  const editing = page === pages;
  return (
    <div className="screen setup new-tournament has-dock">
      <AppHeader
        title="League rules"
        back={{ label: '', onClick: () => (page === 0 || (editing && !asking) ? close() : go(page - 1)), ariaLabel: 'Back' }}
        action={
          <button className="text-btn" onClick={close}>
            Cancel
          </button>
        }
      />
      {asking && <Steps steps={QUESTION_PAGES.map((p) => p.short)} step={page} goTo={go} label="Rule questions" />}
      {error && (
        <div className="card error-box" role="alert">
          {error}
        </div>
      )}
      {editing ? (
        <Edit rules={draft} change={change} />
      ) : (
        <Questions
          page={QUESTION_PAGES[page]}
          answers={answers}
          onAnswer={(q, a) => {
            setTouched(true);
            setAnswers((x) => ({ ...x, [q]: x[q] === a ? undefined : a }));
          }}
        />
      )}
      <div className="dock">
        {editing ? (
          <ActionButton onClick={save} disabled={busy}>
            {busy ? 'Saving…' : 'Save rules'}
          </ActionButton>
        ) : (
          <ActionButton arrow onClick={() => go(page + 1)}>
            {page === pages - 1 ? 'See the draft' : 'Next'}
          </ActionButton>
        )}
      </div>
    </div>
  );
}

function Questions({ page, answers, onAnswer }) {
  return (
    <>
      <PageTitle stop={false} sub="Tap an answer, or skip any you don’t need. You can change the wording at the end.">
        {page.title}
      </PageTitle>
      {page.questions.map((q) => (
        <fieldset key={q.key} className="rule-q">
          <legend>{q.ask}</legend>
          <div className="chips">
            {q.options.map(([k, label]) => (
              <button key={k} type="button" aria-pressed={answers[q.key] === k} className={`chip ${answers[q.key] === k ? 'on' : ''}`} onClick={() => onAnswer(q.key, k)}>
                {label}
              </button>
            ))}
          </div>
          {answers[q.key] && <p className="rule-preview">{draftText(q.key, answers[q.key])}</p>}
          {answers[q.key] && q.note && <p className="hint">{q.note}</p>}
        </fieldset>
      ))}
    </>
  );
}

function Edit({ rules, change }) {
  const put = (items) => change({ items });
  return (
    <>
      <PageTitle stop={false} sub="Change any wording, take rules off or add your own.">
        Check your rules
      </PageTitle>
      {Object.entries(RULE_SECTIONS).map(([key, title]) => {
        const items = rules.items.filter((x) => x.section === key);
        if (!items.length && key !== 'own') return null;
        return (
          <section key={key} className="rule-edit">
            <SectionHead>{title}</SectionHead>
            {items.map((x) => (
              <div key={x.id} className="rule-row">
                <textarea
                  aria-label={`${title} rule`}
                  rows={Math.min(8, Math.max(2, Math.ceil(x.text.length / 38)))}
                  maxLength={MAX_RULE_LENGTH}
                  value={x.text}
                  placeholder="e.g. Closest to the pin on every par 3"
                  onChange={(e) => put(rules.items.map((y) => (y.id === x.id ? { ...y, text: e.target.value } : y)))}
                />
                <button type="button" className="text-btn danger" onClick={() => put(rules.items.filter((y) => y.id !== x.id))}>
                  Remove
                </button>
              </div>
            ))}
            {key === 'own' && rules.items.length < MAX_RULES && (
              <button type="button" className="btn btn-ghost outline full" onClick={() => put([...rules.items, { id: uuid(), q: null, section: 'own', text: '' }])}>
                + Add a rule
              </button>
            )}
          </section>
        );
      })}
      <Toggle label="Everything else: course rules, then USGA" checked={rules.fallback} onChange={(fallback) => change({ fallback })} />
      {rules.fallback && <p className="hint">{FALLBACK_RULE}</p>}
      <p className="hint">Format, scoring and payouts are added for you from the league’s settings.</p>
    </>
  );
}

function Read({ league, rules, isAdmin, onBack, onQuestions, onEdit }) {
  const facts = leagueFacts(leagueSettings(league.settings ?? {}));
  const sections = rulesBySection(rules);
  const written = !!rules.updatedAt;
  const updated = written ? new Date(rules.updatedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : null;
  return (
    <div className="screen rules-page">
      <AppHeader layout="split" back={{ label: 'League', onClick: onBack }} />
      <PageTitle stop={false} sub={[league.name, updated && `Updated ${updated}`].filter(Boolean).join(' · ')}>
        League rules
      </PageTitle>
      {isAdmin && !written && (
        <section className="panel on-pine next-round run-again">
          <div>
            <h2>Write your house rules</h2>
            <span>Answer a few questions about stakes, gimmes and pace of play, and Scribble drafts them for you.</span>
          </div>
          <button className="btn citron-btn" onClick={onQuestions}>
            Answer the questions
          </button>
        </section>
      )}
      {isAdmin && written && (
        <div className="rule-actions">
          <button className="btn btn-ghost outline" onClick={onEdit}>
            Edit rules
          </button>
          <button className="btn btn-ghost outline" onClick={onQuestions}>
            Change answers
          </button>
        </div>
      )}
      {sections.map((x) => (
        <section key={x.key} className="rule-sec">
          <SectionHead>{x.title}</SectionHead>
          <ul>
            {x.items.map((r) => (
              <li key={r.id}>{r.text}</li>
            ))}
          </ul>
        </section>
      ))}
      {facts.map((f) => (
        <section key={f.title} className="rule-sec">
          <SectionHead>{f.title}</SectionHead>
          {f.rows.length > 0 && (
            <dl>
              {f.rows.map(([label, text]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{text}</dd>
                </div>
              ))}
            </dl>
          )}
          {f.table &&
            (f.rows.length ? (
              <Disclosure title="Points for each place">
                <FactTable {...f.table} />
              </Disclosure>
            ) : (
              <FactTable {...f.table} />
            ))}
        </section>
      ))}
      {rules.fallback && (
        <section className="rule-sec">
          <SectionHead>Everything else</SectionHead>
          <p>{FALLBACK_RULE}</p>
        </section>
      )}
    </div>
  );
}

function FactTable({ head, rows }) {
  return (
    <table className="points-table">
      <thead>
        <tr>
          {head.map((h) => (
            <th key={h} scope="col">
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r[0]}>
            {r.map((c, i) => (
              <td key={i}>{c}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
