import { describe, expect, it } from "vitest";
import {
  eventsFor,
  pendingSides,
  privateView,
  publicView,
  type GameState,
} from "./run";
import {
  oneOpponentRun,
  playRound,
  ofType,
  fiveCards,
  playFirstCards,
} from "./testing";
import { SIDES, type GameEvent } from "./types";

describe("refilling the Hand", () => {
  it("refills both Hands to 3 after every Round", () => {
    let { state } = oneOpponentRun(fiveCards);
    for (let round = 1; round <= 2; round++) {
      const step = playFirstCards(state);
      state = step.state;
      for (const side of SIDES) {
        expect(privateView(state, side).hand).toHaveLength(3);
        expect(publicView(state).sides[side].handCount).toBe(3);
      }
      expect(publicView(state).round).toBe(round + 1);
    }
  });

  it("tells the other Side only how many Cards were drawn", () => {
    const { state } = oneOpponentRun(fiveCards);
    const { events } = playFirstCards(state);

    const seen = eventsFor(events, "player");
    expect(ofType(seen, "CardsDrawn")).toEqual([
      { type: "CardsDrawn", audience: "public", side: "player", count: 1 },
      { type: "CardsDrawn", audience: "public", side: "opponent", count: 1 },
    ]);
    const drawn = ofType(seen, "CardDrawn");
    expect(drawn).toHaveLength(1);
    expect(drawn[0]?.side).toBe("player");
  });
});

describe("the Spent pile", () => {
  it("starts empty", () => {
    const { state } = oneOpponentRun(fiveCards);
    for (const side of SIDES)
      expect(publicView(state).sides[side].spentPile).toEqual([]);
  });

  it("holds each Side's played Cards in play order, in both Sides' views", () => {
    let { state } = oneOpponentRun(fiveCards);
    const r1 = playRound(state, "paper", "rock");
    const r2 = playRound(r1.state, "rock", "rock");
    state = r2.state;
    const reveals = ofType([...r1.events, ...r2.events], "RoundRevealed");

    for (const viewer of SIDES) {
      const { sides } = privateView(state, viewer);
      for (const side of SIDES)
        expect(sides[side].spentPile).toEqual(
          reveals.map((r) => r.cards[side]),
        );
    }
    expect(
      publicView(state).sides.player.spentPile.map((c) => c.throw),
    ).toEqual(["paper", "rock"]);
  });
});

describe("the Draw pile", () => {
  it("shows each Side's Draw pile count in both views", () => {
    const start = oneOpponentRun(fiveCards);
    const { state } = playFirstCards(start.state);

    for (const viewer of SIDES) {
      const before = privateView(start.state, viewer).sides;
      const after = privateView(state, viewer).sides;
      expect(before.player.drawPileCount).toBe(2);
      expect(before.opponent.drawPileCount).toBe(2);
      expect(after.player.drawPileCount).toBe(1);
      expect(after.opponent.drawPileCount).toBe(1);
    }
  });
});

describe("a Cycle", () => {
  /** Plays `n` Rounds with each Side's first Card, collecting the events. */
  function playRounds(state: GameState, n: number) {
    const events: GameEvent[] = [];
    for (let i = 0; i < n; i++) {
      const step = playFirstCards(state);
      state = step.state;
      events.push(...step.events);
    }
    return { state, events };
  }

  it("shuffles the Spent pile into the Draw pile when a draw can't be met, then draws the rest", () => {
    // 5-Card Decks: after two Rounds the Draw pile is empty and 2 are Spent.
    const two = playRounds(oneOpponentRun(fiveCards).state, 2);
    expect(publicView(two.state).sides.player.drawPileCount).toBe(0);

    const { state } = playRounds(two.state, 1);
    for (const side of SIDES) {
      const s = publicView(state).sides[side];
      expect(s.handCount).toBe(3);
      expect(s.spentPile).toEqual([]);
      expect(s.drawPileCount).toBe(2);
    }
  });

  it("announces the Cycle to both Sides, between the reveal and the draw", () => {
    const two = playRounds(oneOpponentRun(fiveCards).state, 2);
    const { events } = playRounds(two.state, 1);

    for (const viewer of SIDES) {
      const seen = eventsFor(events, viewer)
        .filter((e) => e.audience === "public")
        .map((e) =>
          e.type === "CycleStarted" || e.type === "CardsDrawn"
            ? `${e.type}:${e.side}`
            : e.type,
        )
        .filter((t) => t !== "CardCommitted" && t !== "DamageDealt");
      expect(seen).toEqual([
        "RoundRevealed",
        "CycleStarted:player",
        "CardsDrawn:player",
        "CycleStarted:opponent",
        "CardsDrawn:opponent",
      ]);
    }
    expect(ofType(events, "CycleStarted")[0]).toEqual({
      type: "CycleStarted",
      audience: "public",
      side: "player",
    });
  });

  it("does not start a Cycle while the Draw pile can still supply the draw", () => {
    const { events } = playRounds(oneOpponentRun(fiveCards).state, 2);
    expect(ofType(events, "CycleStarted")).toEqual([]);
  });

  it("keeps a Match going for as long as it lasts", () => {
    const long = {
      ...fiveCards,
      playerHp: 100,
      opponentHp: 100,
      roundCap: 100,
    };
    const { state, events } = playRounds(oneOpponentRun(long).state, 20);
    expect(publicView(state).round).toBe(21);
    expect(pendingSides(state).sort()).toEqual(["opponent", "player"]);
    expect(ofType(events, "CycleStarted").length).toBeGreaterThan(0);
  });
});
