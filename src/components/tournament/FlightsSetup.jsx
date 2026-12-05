import { useState } from "react";
import { updateLeague } from "../../lib/leagueApi.js";
import {
  assignFlights,
  FLIGHT_COUNTS,
  flightName,
  flightRange,
  flightsLocked,
  indexLabel,
  lockFlights,
  normalizeFlights,
  setFlightCount,
} from "../../lib/league/flights.js";
import { PickerRow, Seg } from "../controls.jsx";
import { SectionHead } from "../ui.jsx";

// Set up → Flights: how many, who's in each, move players, lock.
export default function FlightsSetup({ data, settings, reload }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const players = data.members;
  const { count } = normalizeFlights(settings.flights);
  const flights = assignFlights(settings, players);
  const locked = flightsLocked(settings, players);

  async function save(flightsSetting) {
    setBusy(true);
    setError("");
    try {
      await updateLeague(data.league.id, {
        settings: { ...data.league.settings, flights: flightsSetting },
      });
      await reload();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const options = flights.map((f) => [f.index, flightName(f.index)]);
  return (
    <div role="tabpanel" aria-label="Flights" className="flights-setup">
      <p className="hint">
        Split the field by handicap index so players compete with golfers near
        their level. Each flight gets its own leaderboard and payouts.
      </p>
      <Seg
        value={count}
        options={FLIGHT_COUNTS.map((n) => [n, n ? String(n) : "Off"])}
        onChange={(n) => n !== count && !busy && save(setFlightCount(n))}
      />
      {count > 0 && (
        <>
          <p className="hint">
            {locked
              ? "Flights are locked: nobody moves if their index changes. New players go in by index."
              : "Lowest indexes play in Flight A. Until you move someone or lock them, flights follow each player’s current index."}
          </p>
          <div className="flight-actions">
            {!locked && (
              <button
                className="btn btn-ghost outline"
                disabled={busy || !players.length}
                onClick={() => save(lockFlights(settings, players))}
              >
                Lock flights
              </button>
            )}
            {Object.keys(normalizeFlights(settings.flights).moved).length >
              0 && (
              <button
                className="text-btn"
                disabled={busy}
                onClick={() => save(setFlightCount(count))}
              >
                Split again by index
              </button>
            )}
          </div>
          {flights.map((f) => (
            <section key={f.index} className="flight-list">
              <SectionHead
                sub={`${f.ids.length} player${f.ids.length === 1 ? "" : "s"} · ${flightRange(f)}`}
              >
                {f.name}
              </SectionHead>
              {f.ids.map((id) => {
                const m = players.find((p) => p.id === id);
                return (
                  <PickerRow
                    key={id}
                    label={`${m.name} · ${m.index == null ? "no index" : indexLabel(m.index)}`}
                    value={f.index}
                    options={options}
                    onChange={(to) =>
                      !busy &&
                      to !== f.index &&
                      save(lockFlights(settings, players, { [id]: to }))
                    }
                  />
                );
              })}
            </section>
          ))}
        </>
      )}
      {error && <div className="card error-box">{error}</div>}
    </div>
  );
}
