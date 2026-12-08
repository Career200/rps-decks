import { describe, expect, it } from "vitest";
import { applyAction, eventsFor, legalActions, privateView } from "../engine";
import { card, oneOpponentRun } from "../engine/testing";
import { randomStrategy } from "./random";

describe("RandomStrategy", () => {
  it("commits a legal Card, chosen uniformly from its legal actions", () => {
    const { state, events } = oneOpponentRun({
      opponentDeck: [card("rock"), card("paper"), card("scissors")],
    });
    const view = privateView(state, "opponent");
    const seen = eventsFor(events, "opponent");
    const legal = legalActions(state, "opponent");

    const counts = new Map<string, number>();
    const strategy = randomStrategy(7);
    const n = 3000;
    for (let i = 0; i < n; i++) {
      const action = strategy.commit(view, seen, legal);
      expect(legal).toContainEqual(action);
      expect(() => applyAction(state, action)).not.toThrow();
      counts.set(action.cardId, (counts.get(action.cardId) ?? 0) + 1);
    }

    expect(counts.size).toBe(3);
    for (const c of counts.values()) expect(c / n).toBeCloseTo(1 / 3, 1);
  });

  it("picks from its legal actions, not the whole Hand, when a Habit narrows them", () => {
    const { state, events } = oneOpponentRun({
      opponentDeck: [card("rock"), card("paper", 2), card("scissors", 2)],
      opponentHabits: ["highestDamageFirst"],
    });
    const view = privateView(state, "opponent");
    const seen = eventsFor(events, "opponent");
    const legal = legalActions(state, "opponent");

    const counts = new Map<string, number>();
    const strategy = randomStrategy(7);
    const n = 3000;
    for (let i = 0; i < n; i++) {
      const { cardId } = strategy.commit(view, seen, legal);
      counts.set(cardId, (counts.get(cardId) ?? 0) + 1);
    }

    expect([...counts.keys()].sort()).toEqual(["opponent-1", "opponent-2"]);
    for (const c of counts.values()) expect(c / n).toBeCloseTo(1 / 2, 1);
  });

  it("makes the same choices from the same seed", () => {
    const { state, events } = oneOpponentRun();
    const view = privateView(state, "opponent");
    const seen = eventsFor(events, "opponent");
    const legal = legalActions(state, "opponent");
    const picks = (seed: number) => {
      const s = randomStrategy(seed);
      return Array.from(
        { length: 20 },
        () => s.commit(view, seen, legal).cardId,
      );
    };

    expect(picks(5)).toEqual(picks(5));
  });
});
