import { describe, expect, it } from "vitest";
import { eventsFor, privateView } from "./run";
import {
  oneOpponentRun,
  playRound,
  ofType,
  fiveCards,
  playFirstCards,
} from "./testing";
import { SIDES } from "./types";

describe("event audiences", () => {
  it("gives every event an audience", () => {
    const start = oneOpponentRun();
    const { events } = playRound(start.state, "paper", "rock");

    for (const e of [...start.events, ...events]) {
      expect(
        e.audience === "public" ||
          e.audience.side === "player" ||
          e.audience.side === "opponent",
      ).toBe(true);
    }
  });

  it("keeps drawn Cards private to the drawing Side, and shows the other Side only a count", () => {
    const { events } = oneOpponentRun();

    const seen = eventsFor(events, "player");
    const drawn = ofType(seen, "CardDrawn");
    expect(drawn).toHaveLength(3);
    expect(drawn.every((e) => e.side === "player")).toBe(true);
    expect(drawn.every((e) => e.card.id.startsWith("player-"))).toBe(true);

    expect(ofType(seen, "CardsDrawn")).toEqual([
      { type: "CardsDrawn", audience: "public", side: "player", count: 3 },
      { type: "CardsDrawn", audience: "public", side: "opponent", count: 3 },
    ]);
    expect(JSON.stringify(seen)).not.toContain('"opponent-');
  });
});

describe("the Draw pile", () => {
  it("names no Card still in the Draw pile in any view or event", () => {
    // After one Round each 5-Card Deck has 3 in Hand, 1 Spent, 1 face down.
    const start = oneOpponentRun(fiveCards);
    const step = playFirstCards(start.state);
    const all = [...start.events, ...step.events];

    for (const side of SIDES) {
      const view = privateView(step.state, side);
      const seen = new Set([
        ...view.hand.map((c) => c.id),
        ...view.sides[side].spentPile.map((c) => c.id),
      ]);
      const faceDown = [0, 1, 2, 3, 4]
        .map((i) => `${side}-${i}`)
        .filter((id) => !seen.has(id));
      expect(faceDown).toHaveLength(1);

      for (const viewer of SIDES) {
        const text = JSON.stringify([
          privateView(step.state, viewer),
          eventsFor(all, viewer),
        ]);
        expect(text).not.toContain(`"${faceDown[0]}"`);
      }
    }
  });

  it("names no Card of a Draw pile shuffled in by a Cycle, from the Cycle on", () => {
    // Round 3 of 5-Card Decks starts a Cycle: 3 in Hand, 2 face down, 0 Spent.
    // The face-down Cards were revealed earlier, so only what comes from the
    // Cycle on may not name them, or it would give away their order.
    let { state } = oneOpponentRun(fiveCards);
    state = playFirstCards(playFirstCards(state).state).state;
    const step = playFirstCards(state);
    const fromCycle = step.events.slice(
      step.events.findIndex((e) => e.type === "CycleStarted"),
    );
    expect(ofType(fromCycle, "CycleStarted")).toHaveLength(2);

    for (const side of SIDES) {
      const view = privateView(step.state, side);
      const seen = new Set([
        ...view.hand.map((c) => c.id),
        ...view.sides[side].spentPile.map((c) => c.id),
      ]);
      const faceDown = [0, 1, 2, 3, 4]
        .map((i) => `${side}-${i}`)
        .filter((id) => !seen.has(id));
      expect(faceDown).toHaveLength(2);

      for (const viewer of SIDES) {
        const text = JSON.stringify([
          privateView(step.state, viewer),
          eventsFor(fromCycle, viewer),
        ]);
        for (const id of faceDown) expect(text).not.toContain(`"${id}"`);
      }
    }
  });
});
