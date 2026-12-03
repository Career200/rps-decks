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
 * The page's driver: holds the Run and plays the Opponent's Strategy as soon
 * as the Opponent is pending. The UI reads only `playerEvents` and
 * `privateView(state, "player")`.
 */
export type Game = {
  readonly seed: number;
  readonly state: GameState;
  readonly playerEvents: readonly GameEvent[];
  readonly opponentEvents: readonly GameEvent[];
  readonly opponent: Strategy;
};

export function newGame(config: RunConfig, seed: number): Game {
  const { state, events } = createRun(config, seed);
  return settle({
    seed,
    state,
    playerEvents: eventsFor(events, "player"),
    opponentEvents: eventsFor(events, "opponent"),
    opponent: randomStrategy(seed ^ 0x5eed),
  });
}

export function act(game: Game, action: Action): Game {
  return settle(step(game, action));
}

function step(game: Game, action: Action): Game {
  const { state, events } = applyAction(game.state, action);
  return {
    ...game,
    state,
    playerEvents: [...game.playerEvents, ...eventsFor(events, "player")],
    opponentEvents: [...game.opponentEvents, ...eventsFor(events, "opponent")],
  };
}

/** Lets the Opponent commit whenever it is pending. */
function settle(game: Game): Game {
  let g = game;
  while (pendingSides(g.state).includes("opponent")) {
    const view = privateView(g.state, "opponent");
    g = step(g, g.opponent.commit(view, g.opponentEvents));
  }
  return g;
}
