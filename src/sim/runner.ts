import type { Strategy } from "../ai/strategy";
import {
  applyAction,
  createRun,
  eventsFor,
  legalActions,
  pendingSides,
  privateView,
  publicView,
  type GameEvent,
  type RunConfig,
  type Side,
  type StepResult,
} from "../engine";

export type PlayRunOptions = {
  /** Called with each step's new state and events, starting with the Run's creation. */
  readonly onStep?: (step: StepResult) => void;
};

/**
 * Plays a whole Run through the Run API, asking each Side's Strategy for its
 * action whenever that Side is pending. Shared by tests and the simulator.
 */
export function playRun(
  config: RunConfig,
  seed: number,
  strategies: Readonly<Record<Side, Strategy>>,
  { onStep }: PlayRunOptions = {},
): StepResult {
  const start = createRun(config, seed);
  onStep?.(start);
  let { state } = start;
  const events: GameEvent[] = [...start.events];
  while (publicView(state).phase !== "runEnded") {
    const [side] = pendingSides(state);
    if (!side)
      throw new Error("playRun: the Run has not ended but nobody may act");
    const legal = legalActions(state, side);
    const action = strategies[side].commit(
      privateView(state, side),
      eventsFor(events, side),
      legal,
    );
    const isLegal = legal.some(
      (a) => a.type === action.type && a.cardId === action.cardId,
    );
    if (action.side !== side || !isLegal)
      throw new Error(
        `playRun: ${side}'s Strategy chose ${action.side} ${action.type} ${action.cardId}, which ${side} may not do`,
      );
    const step = applyAction(state, action);
    onStep?.(step);
    state = step.state;
    events.push(...step.events);
  }
  return { state, events };
}
