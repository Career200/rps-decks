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
 * the player are played back one at a time onto the shown view. When a step
 * starts a Cycle, playback pauses after the Round's reveal for a 3-2-1
 * countdown, which the player may skip. Once a step has played out, the
 * shown view is the real one again and the Opponent's Strategy commits.
 * The page reads only what `RunDriver` exposes.
 */
export type RunDriver = {
  readonly seed: number;
  readonly state: GameState;
  /** The player's view as of the events played so far. */
  readonly shown: PrivateView;
  /** The player's events played so far. */
  readonly playerEvents: readonly GameEvent[];
  /** Seconds left before a Cycle plays out, or null when not counting down. */
  readonly countdown: number | null;
};

/** The driver's own bookkeeping, kept from the page. */
type Driver = RunDriver & {
  readonly opponentEvents: readonly GameEvent[];
  readonly opponent: Strategy;
  /** The player's events of the current step not played yet. */
  readonly queue: readonly GameEvent[];
  readonly playback: Playback;
};

function newRun(config: RunConfig, seed: number): Driver {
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
    countdown: null,
  });
}

/**
 * True while a step is still playing back. Between calls, playback only ever
 * waits on a countdown, so that is all there is to check.
 */
export const isPlaying = (run: RunDriver) => run.countdown !== null;

/** Whether the page may let the player act now. */
export const canAct = (run: RunDriver) =>
  !isPlaying(run) && legalActions(run.state, "player").length > 0;

/** Applies the player's action and plays its events back. */
function act(run: Driver, action: Action): Driver {
  if (isPlaying(run)) return run;
  const own = run.shown.hand.find((c) => c.id === action.cardId) ?? null;
  return advance(step(run, action, own));
}

/** One second of the countdown; at the end, the step plays on. */
function tick(run: Driver): Driver {
  if (run.countdown === null) return run;
  if (run.countdown > 1) return { ...run, countdown: run.countdown - 1 };
  return skip(run);
}

/** Ends the countdown now and plays the step on. */
function skip(run: Driver): Driver {
  if (run.countdown === null) return run;
  return advance({ ...run, countdown: null });
}

function step(run: Driver, action: Action, own: Card | null): Driver {
  const { state, events } = applyAction(run.state, action);
  return {
    ...run,
    state,
    queue: eventsFor(events, "player"),
    playback: startPlayback(run.shown, own),
    opponentEvents: [...run.opponentEvents, ...eventsFor(events, "opponent")],
  };
}

const COUNTDOWN = 3;

/**
 * Whether to count down after playing `e`: it ends a Round's reveal (with its
 * Damage), and the rest of the step starts a Cycle on either Side.
 */
const countsDownAfter = (e: GameEvent, rest: readonly GameEvent[]) =>
  (e.type === "RoundRevealed" || e.type === "DamageDealt") &&
  rest[0]?.type !== "DamageDealt" &&
  rest.some((x) => x.type === "CycleStarted");

/**
 * Plays queued events until a countdown or the end of the queue. At the end
 * the real view comes back, and the Opponent commits if it is pending.
 */
function advance(run: Driver): Driver {
  let r = run;
  for (;;) {
    if (r.countdown !== null) return r;
    const [e, ...rest] = r.queue;
    if (e) {
      const playback = playEvent(r.playback, e);
      r = {
        ...r,
        queue: rest,
        playback,
        shown: playback.view,
        playerEvents: [...r.playerEvents, e],
        countdown: countsDownAfter(e, rest) ? COUNTDOWN : null,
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
 * Holds a RunDriver for the page and runs its countdown on a timer, one tick
 * a second. Subscribers hear about every change (for useSyncExternalStore).
 */
export function createRunController(config: RunConfig, seed: number) {
  let run = newRun(config, seed);
  let timer: ReturnType<typeof setTimeout> | null = null;
  const listeners = new Set<() => void>();

  const set = (next: Driver) => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    run = next;
    if (run.countdown !== null) timer = setTimeout(() => set(tick(run)), 1000);
    for (const l of listeners) l();
  };

  return {
    get: (): RunDriver => run,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    act: (action: Action) => set(act(run, action)),
    skip: () => set(skip(run)),
    /** Starts a new Run on `newSeed`. */
    restart: (newSeed: number) => set(newRun(config, newSeed)),
  };
}

export type RunController = ReturnType<typeof createRunController>;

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
