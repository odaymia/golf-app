import { useState } from 'react';
import { gameAvailable, gameLimitText, gameSettingsText, GAME_INFO, SPLIT_WORDS, teamOptions } from '../lib/roundSetup.js';
import { FormRow, PickerRow, Seg, Switch, SwitchRow } from './controls.jsx';
import StablefordScoring from './StablefordScoring.jsx';
import SplitEditor from './SplitEditor.jsx';
import { PlacesPicker } from './Payouts.jsx';
import { defaultSplit } from '../lib/league/ryder.js';

// Casual split match: best ball, then combined, then singles.
const splitDefault = (n) => defaultSplit(n).map((x, i) => ({ ...x, format: ['fourball', 'shamble', 'singles'][i] ?? 'singles' }));

// The games, each with a switch; a game that's on shows its settings (one
// game open at a time, the others as a line of plain words with Edit).
// Shared by casual round setup and foursome side games in league and
// tournament rounds.
// settings: roundSetup defaultSettings() shape; players: [{ id, name }].
// holeCount: holes these games cover (Nassau needs all 18).
export default function GamePicker({ settings, setSettings, players, holeCount = 18, allowSplit = true }) {
  const [openGame, setOpenGame] = useState(null);
  const teams = teamOptions(players);
  const setGame = (type, field, value) => setSettings((s) => ({ ...s, [type]: { ...s[type], [field]: value } }));
  return (
    <div className="games">
      {Object.keys(GAME_INFO).map((type) => {
        const available = gameAvailable(type, players.length) && (type !== 'nassau' || holeCount === 18);
        const s = settings[type];
        const on = s.on && available;
        const open = on && openGame === type;
        return (
          <section key={type} className={`gm ${on ? 'on' : ''} ${available ? '' : 'disabled'}`} aria-label={GAME_INFO[type].name}>
            <div className="gm-head">
              <div className="gm-text">
                <h2>{GAME_INFO[type].name}</h2>
                {(!on || open) && (
                  <p>{available ? GAME_INFO[type].blurb : type === 'nassau' && holeCount !== 18 ? 'Needs all 18 holes' : sentence(gameLimitText(type))}</p>
                )}
              </div>
              <Switch
                label={`Play ${GAME_INFO[type].name}`}
                checked={on}
                disabled={!available}
                onChange={(v) => {
                  setGame(type, 'on', v);
                  setOpenGame(v ? type : null);
                }}
              />
            </div>
            {on && !open && (
              <div className="gm-sum">
                <p>
                  {gameSettingsText(type, s, players.length).map((line) => (
                    <span key={line}>{line}</span>
                  ))}
                </p>
                <button className="text-btn" onClick={() => setOpenGame(type)} aria-label={`Edit ${GAME_INFO[type].name}`}>
                  Edit
                </button>
              </div>
            )}
            {open && (
              <div className="gm-panel">
                <GameOptions
                  type={type}
                  s={s}
                  set={(f, v) => setGame(type, f, v)}
                  playerCount={players.length}
                  holeCount={holeCount}
                  allowSplit={allowSplit}
                  teamsPicker={
                    teams.length > 0 && (
                      <TeamsPicker teams={teams} players={players} value={settings.teamsIndex} onChange={(i) => setSettings((x) => ({ ...x, teamsIndex: i }))} />
                    )
                  }
                />
                <details className="gm-rules">
                  <summary>How {GAME_INFO[type].name} works</summary>
                  <p>{GAME_INFO[type].rules}</p>
                </details>
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

const sentence = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const firstName = (players, id) => players.find((p) => p.id === id)?.name.split(' ')[0] ?? '?';
export const teamsText = (players, [a, b]) => [a, b].map((t) => t.map((id) => firstName(players, id)).join(' + '));

// "Alex + Mike vs Dave + Sam  Edit". The same teams play every 2 vs 2 game.
function TeamsPicker({ teams, players, value, onChange }) {
  const [editing, setEditing] = useState(false);
  const [a, b] = teamsText(players, teams[value] ?? teams[0]);
  if (!editing)
    return (
      <div className="teams-now">
        <span>
          {a} <em>vs</em> {b}
        </span>
        <button className="text-btn" onClick={() => setEditing(true)} aria-label="Edit teams">
          Edit
        </button>
      </div>
    );
  return (
    <div className="stack teams-edit">
      {teams.map((t, i) => {
        const [x, y] = teamsText(players, t);
        return (
          <button
            key={i}
            className={`option ${value === i ? 'on' : ''}`}
            aria-pressed={value === i}
            onClick={() => {
              onChange(i);
              setEditing(false);
            }}
          >
            {x} <em>vs</em> {y}
          </button>
        );
      })}
      <p className="hint">These teams play all your 2 vs 2 games.</p>
    </div>
  );
}

function GameOptions({ type, s, set, playerCount, holeCount, allowSplit, teamsPicker }) {
  const four = playerCount === 4;
  const teamStableford = type === 'stableford' && s.format === 'teams' && four;
  // Paying by place (stroke play, or Stableford every player for themselves).
  const byPlace = s.mode === 'places' && (type === 'stroke' || (type === 'stableford' && !teamStableford));
  const pot = type === 'skins' && s.mode === 'pot';
  const stakeLabel = {
    nassau: 'Per match',
    skins: pot ? 'Buy-in per player' : 'Per skin',
    match: 'Per match',
    stroke: byPlace ? 'Entry per player' : s.mode === 'perStroke' ? 'Per stroke' : 'Per player you beat',
    stableford: byPlace ? 'Entry per player' : s.mode === 'perPoint' ? 'Per point' : teamStableford ? 'Per player' : 'Per player you beat',
    wolf: 'Per hole',
    vegas: 'Per point',
  }[type];
  const stakeNote = {
    nassau: 'The front, the back and the 18 each pay this.',
    skins: pot ? 'Everyone puts in the buy-in; the pot is split by skins won. Good for big groups.' : 'From each other player.',
    stableford: teamStableford && s.mode !== 'perPoint' ? 'To the winning team.' : null,
  }[type];
  const setMode = (mode) => {
    set('mode', mode);
    if (mode === 'places' && (Number(s.stake) || 0) < 5) set('stake', 20); // an entry, not a per-point stake
  };
  const entry = Number(s.stake) || 0;
  return (
    <>
      {type === 'skins' && (
        <FormRow label="Payout">
          <Seg
            value={pot ? 'pot' : 'perSkin'}
            options={[
              ['perSkin', 'Per skin'],
              ['pot', 'Pot'],
            ]}
            onChange={(v) => set('mode', v)}
          />
        </FormRow>
      )}
      {type === 'stroke' && (
        <FormRow label="Payout" wide>
          <Seg
            value={s.mode}
            options={[
              ['perOpponent', 'Per player beaten'],
              ['perStroke', 'Per stroke'],
              ['places', 'By place'],
            ]}
            onChange={setMode}
          />
        </FormRow>
      )}
      <FormRow label={stakeLabel} note={stakeNote}>
        <label className="amount">
          <span aria-hidden="true">$</span>
          <input
            inputMode="decimal"
            aria-label={`${GAME_INFO[type].name}: ${stakeLabel.toLowerCase()}, dollars`}
            value={pot ? s.buyIn : s.stake}
            onChange={(e) => set(pot ? 'buyIn' : 'stake', e.target.value)}
          />
        </label>
      </FormRow>
      <FormRow label="Scoring">
        <Seg
          value={!!s.net}
          options={[
            [true, 'Net'],
            [false, 'Gross'],
          ]}
          onChange={(v) => set('net', v)}
        />
      </FormRow>
      {(type === 'nassau' || type === 'match') && four && (
        <FormRow label="Teams" wide note={s.format === 'teams' && teamsPicker}>
          <Seg
            value={s.format}
            options={[
              ['teams', '2 vs 2'],
              ['each', 'Everyone vs everyone'],
            ]}
            onChange={(v) => set('format', v)}
          />
        </FormRow>
      )}
      {type === 'stableford' && four && (
        <FormRow label="Teams" wide note={s.format === 'teams' && teamsPicker}>
          <Seg
            value={s.format}
            options={[
              ['teams', '2 vs 2'],
              ['each', 'Every player'],
            ]}
            onChange={(v) => set('format', v)}
          />
        </FormRow>
      )}
      {type === 'vegas' && <FormRow label="Teams" note={teamsPicker} />}
      {teamStableford && (
        <FormRow label="Team score" wide>
          <Seg
            value={s.teamScore}
            options={[
              ['bestBall', 'Best ball'],
              ['aggregate', 'Both balls count'],
            ]}
            onChange={(v) => set('teamScore', v)}
          />
        </FormRow>
      )}
      {type === 'match' && allowSplit && (playerCount === 2 || (four && s.format === 'teams')) && (
        <>
          <SwitchRow label="Split the round" note={four ? 'Three 6-hole or six 3-hole matches, each with its own format.' : 'Three 6-hole or six 3-hole matches.'} checked={!!s.split} onChange={(v) => set('split', v ? splitDefault(holeCount) : null)} />
          {s.split && (
            <SplitEditor
              segs={s.split}
              n={holeCount}
              formats={four ? Object.keys(SPLIT_WORDS) : []}
              names={SPLIT_WORDS}
              fill={['fourball', 'shamble', 'singles']}
              hint={`Each stretch is its own $${s.stake || 0} match.${
                four ? ' Singles is two matches: first player on each team vs each other, and second vs second. Scramble and alternate shot are one ball and one score per team.' : ''
              }`}
              onChange={(next) => set('split', next)}
            />
          )}
        </>
      )}
      {type === 'nassau' && (
        <PickerRow
          label="Auto press"
          value={s.autoPress}
          onChange={(v) => set('autoPress', v)}
          options={[
            [0, 'Off'],
            [2, 'When 2 down'],
            [3, 'When 3 down'],
          ]}
          note={Number(s.autoPress) ? null : 'You can still press by hand while you play.'}
        />
      )}
      {type === 'skins' && (
        <>
          <SwitchRow label="Ties carry over" checked={s.carryover} onChange={(v) => set('carryover', v)} />
          <SwitchRow label="Validate skins" note="The winner must tie or win the next hole." checked={s.validate} onChange={(v) => set('validate', v)} />
        </>
      )}
      {type === 'stableford' && (
        <FormRow label="Payout" wide>
          <Seg
            value={byPlace ? 'places' : s.mode === 'perPoint' ? 'perPoint' : 'perOpponent'}
            options={[['perPoint', 'Per point'], ['perOpponent', teamStableford ? 'Winner takes stake' : 'Per player beaten'], ...(teamStableford ? [] : [['places', 'By place']])]}
            onChange={setMode}
          />
        </FormRow>
      )}
      {byPlace && (
        <div className="gm-more">
          <PlacesPicker places={s.places ?? [50, 30, 20]} onChange={(next) => set('places', next)} purse={Math.round(entry * 100) * playerCount} />
          <p className="hint">
            Everyone puts in ${entry}: {playerCount} × ${entry} = ${entry * playerCount} pot, paid by place. {type === 'stroke' ? 'Lowest total wins.' : 'Most points wins.'} Ties split the
            places they cover.
          </p>
        </div>
      )}
      {type === 'stableford' && (
        <details className="gm-rules">
          <summary>Points per score</summary>
          <StablefordScoring value={s.scoring} net={s.net} onChange={(v) => set('scoring', v)} />
        </details>
      )}
      {type === 'wolf' && <FormRow label="Order" note="The wolf goes around in player order. Lone wolf pays 2×, blind wolf 3×." />}
      {type === 'vegas' && <SwitchRow label="Birdie flips the other team" checked={s.birdieFlip} onChange={(v) => set('birdieFlip', v)} />}
    </>
  );
}
