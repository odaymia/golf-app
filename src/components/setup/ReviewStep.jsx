import { formatIndex, gameAvailable, GAME_INFO, gameSettingsText, teamOptions, usesTeams } from '../../lib/roundSetup.js';
import { teamsText } from '../GamePicker.jsx';
import { PageTitle, YouChip } from '../ui.jsx';

// Last look before the round starts. playing: { playerId: strokes } from the
// scoring engine, for this course, tee and handicap setting.
export default function ReviewStep({ course, tee, players, playing, settings, groups, goTo }) {
  const games = Object.keys(GAME_INFO).filter((t) => settings[t].on && gameAvailable(t, players.length) && (t !== 'nassau' || course.holes.length === 18));
  const par = course.holes.reduce((s, h) => s + h.par, 0);
  const { allowance, offLow } = settings.handicap;
  return (
    <>
      <PageTitle>Review round</PageTitle>
      <Part title="Course" onEdit={() => goTo(0)}>
        <p className="rv-main">{course.name}</p>
        <p className="rv-sub">{[`${tee.name} tees`, `Par ${par}`, `${tee.rating}/${tee.slope}`].join(' · ')}</p>
      </Part>
      <Part title="Players" onEdit={() => goTo(1)}>
        <table className="rv-players">
          <thead>
            <tr>
              <th>Player</th>
              <th>Index</th>
              <th>{offLow ? 'Gets' : 'Playing'}</th>
            </tr>
          </thead>
          <tbody>
            {players.map((p) => (
              <tr key={p.id}>
                <td>
                  {p.name} {p.me && <YouChip />}
                  {players.length > 4 && <em>Group {groups.findIndex((g) => g.includes(p.id)) + 1}</em>}
                </td>
                <td>{p.index == null ? '–' : formatIndex(p.index)}</td>
                <td>{playing?.[p.id] == null ? '–' : formatIndex(playing[p.id])}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="rv-sub">
          {allowance}% handicap allowance{offLow ? ', strokes off the low man' : ''}.
        </p>
      </Part>
      <Part title="Games" onEdit={() => goTo(2)}>
        {games.length === 0 && <p className="rv-main">Just keeping score</p>}
        {games.map((t) => (
          <div key={t} className="rv-game">
            <p className="rv-main">{GAME_INFO[t].name}</p>
            {gameSettingsText(t, settings[t], players.length).map((l) => (
              <p key={l} className="rv-sub">
                {l}
              </p>
            ))}
          </div>
        ))}
        {usesTeams(settings, players.length) && (
          <p className="rv-sub rv-teams">Teams: {teamsText(players, teamOptions(players)[settings.teamsIndex] ?? teamOptions(players)[0]).join(' vs ')}</p>
        )}
      </Part>
    </>
  );
}

export function Part({ title, onEdit, children }) {
  return (
    <section className="rv">
      <div className="rv-head">
        <h2>{title}</h2>
        <button className="text-btn" onClick={onEdit} aria-label={`Edit ${title.toLowerCase()}`}>
          Edit
        </button>
      </div>
      {children}
    </section>
  );
}
