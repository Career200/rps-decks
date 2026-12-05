import { describe, expect, it } from "vitest";
import { applyAction, legalActions, pendingSides } from "./run";
import { card, oneOpponentRun, ofType } from "./testing";
import { type GameEvent } from "./types";

describe("determinism", () => {
  it("gives the same events for the same seed and the same actions", () => {
    const play = (seed: number) => {
      const config = {
        playerDeck: [
          card("rock"),
          card("paper"),
          card("scissors"),
          card("rock"),
          card("paper"),
        ],
        opponentDeck: [
          card("rock"),
          card("rock"),
          card("rock"),
          card("paper"),
          card("scissors"),
        ],
        playerHp: 100,
        opponentHp: 100,
        roundCap: 100,
        seed,
      };
      const start = oneOpponentRun(config);
      const all: GameEvent[] = [...start.events];
      let { state } = start;
      // 12 Rounds of 5-Card Decks cross several Cycles.
      for (let round = 0; round < 12; round++) {
        for (const side of pendingSides(state)) {
          const [action] = legalActions(state, side);
          if (!action) throw new Error("no legal action");
          const step = applyAction(state, action);
          all.push(...step.events);
          state = step.state;
        }
      }
      return all;
    };

    const events = play(42);
    expect(ofType(events, "RoundRevealed")).toHaveLength(12);
    expect(ofType(events, "CycleStarted").length).toBeGreaterThan(1);
    expect(events).toEqual(play(42));
    expect(play(42)).not.toEqual(play(43));
  });
});
