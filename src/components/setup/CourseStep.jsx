import CourseSearch from '../CourseSearch.jsx';
import { NumberField } from '../controls.jsx';
import { blankCourse, teeLabel } from '../../lib/roundSetup.js';
import { PageTitle } from '../ui.jsx';

// Step 1: the course, the tees, and (when the card needs fixing) its pars
// and stroke indexes. All state lives in Setup.
export default function CourseStep({ course, tee, teeIdx, setTeeIdx, courses, notes, editTee, setEditTee, showHoles, setShowHoles, setTee, setHole, addTee, pickImported, chooseCourse }) {
  const par = course.holes.reduce((s, h) => s + h.par, 0);
  const picked = !!course.name.trim();
  return (
    <>
      <PageTitle stop={false}>Where are you playing?</PageTitle>
      {picked && (
        <div className="picked">
          <span>
            <strong>{course.name}</strong>
            {course.place && <em>{course.place}</em>}
          </span>
          <button className="text-btn" onClick={() => chooseCourse(blankCourse())}>
            Change
          </button>
        </div>
      )}
      {/* Kept while a course is picked so what you typed isn't lost by accident. */}
      {!picked && (
        <>
          <CourseSearch onPick={pickImported} recent={courses} onPickRecent={chooseCourse} onCustom={(name) => chooseCourse({ ...blankCourse(), name })} />
          <p className="hint">Search, pick from your recent courses, or type a name to add a new one.</p>
        </>
      )}
      {notes.length > 0 && (
        <div className="card warn-box">
          {notes.map((n) => (
            <p key={n}>{n}</p>
          ))}
        </div>
      )}
      {picked && (
        <>
          <label className="field">
            <span>Tees</span>
            <select
              value={teeIdx}
              onChange={(e) => {
                if (e.target.value === 'add') {
                  addTee();
                  setEditTee(true);
                } else setTeeIdx(Number(e.target.value));
              }}
              aria-label="Tees you're playing"
            >
              {course.tees.map((t, i) => (
                <option key={i} value={i}>
                  {teeLabel(t, i)}
                </option>
              ))}
              <option value="add">+ Add a tee…</option>
            </select>
          </label>
          {editTee || !String(course.id).startsWith('oga-') ? (
            <div className="row3">
              <label className="field">
                <span>Tee name</span>
                <input value={tee.name} onChange={(e) => setTee('name', e.target.value)} />
              </label>
              <label className="field">
                <span>Rating</span>
                <input inputMode="decimal" value={tee.rating} onChange={(e) => setTee('rating', e.target.value)} />
              </label>
              <label className="field">
                <span>Slope</span>
                <input inputMode="numeric" value={tee.slope} onChange={(e) => setTee('slope', e.target.value)} />
              </label>
            </div>
          ) : (
            <p className="tee-summary">
              <span>
                Rating <strong>{tee.rating}</strong> · Slope <strong>{tee.slope}</strong>
                {tee.yards ? ` · ${Number(tee.yards).toLocaleString()} yds` : ''}
              </span>
              <button className="text-btn" onClick={() => setEditTee(true)}>
                Edit tee
              </button>
            </p>
          )}
          <button className="hm-join" onClick={() => setShowHoles((v) => !v)} aria-expanded={showHoles}>
            {showHoles ? 'Hide holes' : `Par ${par}: check pars and stroke indexes`}
          </button>
          {showHoles && (
            <table className="holes-table">
              <thead>
                <tr>
                  <th>Hole</th>
                  <th>Par</th>
                  <th>Stroke index</th>
                </tr>
              </thead>
              <tbody>
                {course.holes.map((h, i) => (
                  <tr key={i}>
                    <td>{i + 1}</td>
                    <td>
                      <div className="seg">
                        {[3, 4, 5].map((p) => (
                          <button key={p} className={h.par === p ? 'on' : ''} aria-pressed={h.par === p} aria-label={`Hole ${i + 1} par ${p}`} onClick={() => setHole(i, 'par', p)}>
                            {p}
                          </button>
                        ))}
                      </div>
                    </td>
                    <td>
                      <NumberField className="hcp-input" aria-label={`Hole ${i + 1} stroke index`} value={h.hcp} min={1} max={18} onChange={(n) => setHole(i, 'hcp', n)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </>
  );
}
