import type { Action, GameEvent, PrivateView } from "../engine";

/**
 * How a Side decides. Every method sees only that Side's PrivateView and the
 * events filtered for it (`eventsFor`), so a Strategy can't cheat.
 */
export interface Strategy {
  /** Picks the Card to commit this Round. Called only while the Side is pending. */
  commit(view: PrivateView, events: readonly GameEvent[]): Action;
}
