import { randomStrategy } from "../ai/random";
import type { Strategy } from "../ai/strategy";
import {
  applyAction,
  createRun,
  eventsFor,
  pendingSides,
  privateView,
  type Action,
  type GameEvent,
  type GameState,
  type RunConfig,
} from "../engine";

/**
 * Drives a Run for the page: holds it and plays the Opponent's Strategy as soon
 * as the Opponent is pending. The UI reads only `playerEvents` and
 * `privateView(state, "player")`.
 */
export type RunDriver = {
  readonly seed: number;
  readonly state: GameState;
  readonly playerEvents: readonly GameEvent[];
  readonly opponentEvents: readonly GameEvent[];
  readonly opponent: Strategy;
};

export function newRun(config: RunConfig, seed: number): RunDriver {
  const { state, events } = createRun(config, seed);
  return settle({
    seed,
    state,
    playerEvents: eventsFor(events, "player"),
    opponentEvents: eventsFor(events, "opponent"),
    opponent: randomStrategy(seed ^ 0x5eed),
  });
}

export function act(run: RunDriver, action: Action): RunDriver {
  return settle(step(run, action));
}

function step(run: RunDriver, action: Action): RunDriver {
  const { state, events } = applyAction(run.state, action);
  return {
    ...run,
    state,
    playerEvents: [...run.playerEvents, ...eventsFor(events, "player")],
    opponentEvents: [...run.opponentEvents, ...eventsFor(events, "opponent")],
  };
}

/** Lets the Opponent commit whenever it is pending. */
function settle(run: RunDriver): RunDriver {
  let r = run;
  while (pendingSides(r.state).includes("opponent")) {
    const view = privateView(r.state, "opponent");
    r = step(r, r.opponent.commit(view, r.opponentEvents));
  }
  return r;
}

/**
 * The seed named by a `?seed=N` query string, or null when it is missing or
 * not a uint32. The Opponent's Strategy is seeded from it too, so the seed
 * plus the player's clicks replays the Run.
 */
export function seedFromQuery(search: string): number | null {
  const raw = new URLSearchParams(search).get("seed");
  if (raw === null || !/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  return n <= 0xffffffff ? n : null;
}
