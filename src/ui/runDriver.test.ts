import { describe, expect, it } from "vitest";
import { GAUNTLET } from "../content/gauntlet";
import {
  applyAction,
  createRun,
  eventsFor,
  legalActions,
  pendingSides,
  privateView,
  type GameEvent,
} from "../engine";
import { playEvent, startPlayback } from "./playback";
import {
  act,
  canAct,
  isPlaying,
  newRun,
  proceed,
  type RunDriver,
} from "./runDriver";

/** Commits the first Card in the player's shown Hand. */
function commitFirst(run: RunDriver) {
  const card = run.shown.hand[0];
  if (!card) throw new Error("empty Hand");
  return act(run, { type: "commit", side: "player", cardId: card.id });
}

const types = (events: readonly GameEvent[]) => events.map((e) => e.type);

describe("playing a step back", () => {
  it("shows the Opponent's commit before the player acts", () => {
    const run = newRun(GAUNTLET, 7);
    expect(isPlaying(run)).toBe(false);
    expect(canAct(run)).toBe(true);
    expect(run.shown.sides.opponent.committed).toBe(true);
    expect(run.shown).toEqual(privateView(run.state, "player"));
  });

  it("holds right after the reveal, with the Round's Damage dealt", () => {
    const run = commitFirst(newRun(GAUNTLET, 7));

    expect(isPlaying(run)).toBe(true);
    expect(canAct(run)).toBe(false);
    const played = types(run.playerEvents);
    const last = played.lastIndexOf("RoundRevealed");
    expect(played.slice(last + 1).every((t) => t === "DamageDealt")).toBe(true);
    expect(run.shown.sides.opponent.committed).toBe(false);
    expect(run.shown.hand).toHaveLength(2);
  });

  it("moves on only when the player continues, then lets the Opponent commit", () => {
    const held = commitFirst(newRun(GAUNTLET, 7));
    const opponentCommitsBefore = held.playerEvents.filter(
      (e) => e.type === "CardCommitted" && e.side === "opponent",
    ).length;

    const run = proceed(held);

    expect(isPlaying(run)).toBe(false);
    expect(canAct(run)).toBe(true);
    expect(
      run.playerEvents.filter(
        (e) => e.type === "CardCommitted" && e.side === "opponent",
      ).length,
    ).toBe(opponentCommitsBefore + 1);
    expect(run.shown).toEqual(privateView(run.state, "player"));
  });
});

describe("folding events onto a view", () => {
  it("turns the view before a step into the view after it, for every step of a Run", () => {
    for (const seed of [1, 7, 42, 99]) {
      let { state } = createRun(GAUNTLET, seed);
      let steps = 0;
      for (;;) {
        const [side] = pendingSides(state);
        if (!side) break;
        const [action] = legalActions(state, side);
        if (!action) break;
        const before = privateView(state, "player");
        const own =
          side === "player"
            ? (before.hand.find((c) => c.id === action.cardId) ?? null)
            : null;
        const step = applyAction(state, action);
        state = step.state;
        steps++;

        let shown = startPlayback(before, own);
        for (const e of eventsFor(step.events, "player"))
          shown = playEvent(shown, e);
        expect(shown.view).toEqual(privateView(state, "player"));
      }
      expect(steps).toBeGreaterThan(10);
    }
  });
});
