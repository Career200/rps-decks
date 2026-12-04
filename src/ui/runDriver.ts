import { randomStrategy } from "../ai/random";
import type { Strategy } from "../ai/strategy";
import {
  applyAction,
  createRun,
  eventsFor,
  legalActions,
  pendingSides,
  privateView,
  type Action,
  type Card,
  type GameEvent,
  type GameState,
  type PrivateView,
  type RunConfig,
} from "../engine";
import { playEvent, startPlayback, type Playback } from "./playback";

/**
 * Drives a Run for the page, and paces it (ADR 0003). Each step's events for
 * the player are played back one at a time onto the shown view, holding after
 * a Round's reveal until the player continues. Once a step has played out,
 * the shown view is the real one again and the Opponent's Strategy commits.
 * The page reads only `shown` and `playerEvents` (the events played so far).
 */
export type RunDriver = {
  readonly seed: number;
  readonly state: GameState;
  /** The player's view as of the events played so far. */
  readonly shown: PrivateView;
  /** The player's events played so far. */
  readonly playerEvents: readonly GameEvent[];
  readonly opponentEvents: readonly GameEvent[];
  readonly opponent: Strategy;
  /** The player's events of the current step not played yet. */
  readonly queue: readonly GameEvent[];
  readonly playback: Playback;
  /** Waiting for the player after a reveal. */
  readonly holding: boolean;
};

export function newRun(config: RunConfig, seed: number): RunDriver {
  const { state, events } = createRun(config, seed);
  const shown = privateView(state, "player");
  return advance({
    seed,
    state,
    shown,
    playerEvents: eventsFor(events, "player"),
    opponentEvents: eventsFor(events, "opponent"),
    opponent: randomStrategy(seed ^ 0x5eed),
    queue: [],
    playback: startPlayback(shown, null),
    holding: false,
  });
}

/** True while a step is still playing back, including the hold. */
export const isPlaying = (run: RunDriver) =>
  run.holding || run.queue.length > 0;

/** Whether the page may let the player act now. */
export const canAct = (run: RunDriver) =>
  !isPlaying(run) && legalActions(run.state, "player").length > 0;

/** Applies the player's action and plays its events back. */
export function act(run: RunDriver, action: Action): RunDriver {
  if (isPlaying(run)) return run;
  const own = run.shown.hand.find((c) => c.id === action.cardId) ?? null;
  return advance(step(run, action, own));
}

/** Continues after a hold. */
export function proceed(run: RunDriver): RunDriver {
  if (!run.holding) return run;
  return advance({ ...run, holding: false });
}

function step(run: RunDriver, action: Action, own: Card | null): RunDriver {
  const { state, events } = applyAction(run.state, action);
  return {
    ...run,
    state,
    queue: eventsFor(events, "player"),
    playback: startPlayback(run.shown, own),
    opponentEvents: [...run.opponentEvents, ...eventsFor(events, "opponent")],
  };
}

const holdsAfter = (e: GameEvent, next: GameEvent | undefined) =>
  (e.type === "RoundRevealed" || e.type === "DamageDealt") &&
  next?.type !== "DamageDealt";

/**
 * Plays queued events until a hold or the end of the queue. At the end the
 * real view comes back, and the Opponent commits if it is pending.
 */
function advance(run: RunDriver): RunDriver {
  let r = run;
  for (;;) {
    if (r.holding) return r;
    const [e, ...rest] = r.queue;
    if (e) {
      const playback = playEvent(r.playback, e);
      r = {
        ...r,
        queue: rest,
        playback,
        shown: playback.view,
        playerEvents: [...r.playerEvents, e],
        holding: holdsAfter(e, rest[0]),
      };
      continue;
    }
    const shown = privateView(r.state, "player");
    r = { ...r, shown, playback: startPlayback(shown, null) };
    if (!pendingSides(r.state).includes("opponent")) return r;
    const view = privateView(r.state, "opponent");
    r = step(r, r.opponent.commit(view, r.opponentEvents), null);
  }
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
