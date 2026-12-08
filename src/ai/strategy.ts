import type { Action, GameEvent, PrivateView } from "../engine";

/**
 * How a Side decides. Every method sees only that Side's PrivateView, the
 * events filtered for it (`eventsFor`) and its legal actions, so a Strategy
 * can't cheat.
 */
export interface Strategy {
  /**
   * Picks one of `legal`, the Side's legal commits this Round
   * (`legalActions`): its Hand, narrowed by any Habits. Called only while
   * the Side is pending.
   */
  commit(
    view: PrivateView,
    events: readonly GameEvent[],
    legal: readonly Action[],
  ): Action;
}
