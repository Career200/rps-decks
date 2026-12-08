import { describe, expect, it } from "vitest";
import {
  applyAction,
  IllegalActionError,
  legalActions,
  privateView,
} from "./run";
import { card, oneOpponentRun } from "./testing";

describe("highest-Damage first", () => {
  it("lets the Opponent commit only its highest-Damage Cards", () => {
    const { state } = oneOpponentRun({
      opponentDeck: [card("rock"), card("paper", 2), card("scissors", 2)],
      opponentHabits: ["highestDamageFirst"],
    });

    expect(
      legalActions(state, "opponent")
        .map((a) => a.cardId)
        .sort(),
    ).toEqual(["opponent-1", "opponent-2"]);
  });

  it("rejects a commit of a lower-Damage Card", () => {
    const { state } = oneOpponentRun({
      opponentDeck: [card("rock"), card("paper", 2), card("scissors")],
      opponentHabits: ["highestDamageFirst"],
    });

    expect(() =>
      applyAction(state, {
        type: "commit",
        side: "opponent",
        cardId: "opponent-0",
      }),
    ).toThrow(IllegalActionError);
  });
});

describe("the views", () => {
  it("show the Opponent's Habits to both Sides, and none for the player", () => {
    const { state } = oneOpponentRun({
      opponentHabits: ["highestDamageFirst"],
    });

    for (const viewer of ["player", "opponent"] as const) {
      const { sides } = privateView(state, viewer);
      expect(sides.opponent.habits).toEqual(["highestDamageFirst"]);
      expect(sides.player.habits).toEqual([]);
    }
  });
});
