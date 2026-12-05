import { describe, expect, it } from "vitest";
import { eventsFor, pendingSides, publicView } from "./run";
import { card, oneOpponentRun, playRound, ofType } from "./testing";
import { SIDES, type GameEvent, type Throw } from "./types";

describe("the end of a Match", () => {
  it("ends the Match when a Side is KO'd, and the KO'd Side loses", () => {
    const { state } = oneOpponentRun({ opponentHp: 1 });
    const { state: after, events } = playRound(state, "paper", "rock");

    expect(publicView(after).sides.opponent.hp).toBe(0);
    for (const side of SIDES)
      expect(ofType(eventsFor(events, side), "MatchEnded")).toEqual([
        { type: "MatchEnded", audience: "public", outcome: "player" },
      ]);
  });

  it("makes the player lose when the player is KO'd", () => {
    const { state } = oneOpponentRun({ playerHp: 1 });
    const { events } = playRound(state, "scissors", "rock");

    expect(ofType(events, "MatchEnded")[0]?.outcome).toBe("opponent");
  });

  it("ends as a Drawn Match when both Sides are KO'd", () => {
    // Plain Cards damage only one Side a Round, so the player starts at 0 HP.
    const { state } = oneOpponentRun({ playerHp: 0, opponentHp: 1 });
    const { events } = playRound(state, "paper", "rock");

    expect(ofType(events, "MatchEnded")).toEqual([
      { type: "MatchEnded", audience: "public", outcome: "draw" },
    ]);
  });

  it("ends as a Drawn Match after the Round cap's number of tied Rounds in a row", () => {
    const { state } = oneOpponentRun({ roundCap: 2 });
    const r1 = playRound(state, "rock", "rock");
    expect(ofType(r1.events, "MatchEnded")).toEqual([]);

    const r2 = playRound(r1.state, "rock", "rock");
    expect(ofType(r2.events, "MatchEnded")).toEqual([
      { type: "MatchEnded", audience: "public", outcome: "draw" },
    ]);
    expect(ofType(r2.events, "CardsDrawn")).toEqual([]);
  });

  it("rejects a Round cap that is not a whole number of at least 1", () => {
    for (const roundCap of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])
      expect(() => oneOpponentRun({ roundCap })).toThrow(/Round cap/);
  });

  it("checks for a KO before the Round cap", () => {
    // A tie deals no Damage, so the player starts KO'd to meet the cap's tie.
    const { state } = oneOpponentRun({ roundCap: 1, playerHp: 0 });
    const { events } = playRound(state, "rock", "rock");

    expect(ofType(events, "MatchEnded")[0]?.outcome).toBe("opponent");
  });

  it("ends as a Drawn Match after 8 tied Rounds in a row by default", () => {
    let { state } = oneOpponentRun({
      playerDeck: [card("rock"), card("rock"), card("rock")],
    });
    const ended: GameEvent[] = [];
    for (let round = 1; round <= 8; round++) {
      expect(ended).toEqual([]);
      const step = playRound(state, "rock", "rock");
      state = step.state;
      ended.push(...ofType(step.events, "MatchEnded"));
    }
    expect(ended).toEqual([
      { type: "MatchEnded", audience: "public", outcome: "draw" },
    ]);
  });

  it("counts only tied Rounds in a row: a Round that isn't a tie resets the count", () => {
    // 3-Card Decks cycle back into the Hand, so every Throw stays playable.
    let { state } = oneOpponentRun({
      playerDeck: [card("rock"), card("rock"), card("paper")],
    });
    const ended: GameEvent[] = [];
    const play = (player: Throw, times: number) => {
      for (let i = 0; i < times; i++) {
        const step = playRound(state, player, "rock");
        state = step.state;
        ended.push(...ofType(step.events, "MatchEnded"));
      }
    };

    play("rock", 7);
    play("paper", 1);
    play("rock", 7);
    expect(ended).toEqual([]);
    expect(publicView(state).round).toBe(16);
    expect(pendingSides(state).sort()).toEqual(["opponent", "player"]);

    play("rock", 1);
    expect(ended).toEqual([
      { type: "MatchEnded", audience: "public", outcome: "draw" },
    ]);
  });

  it("does not refill after the final Round", () => {
    const { state } = oneOpponentRun({ opponentHp: 1 });
    const { state: after, events } = playRound(state, "paper", "rock");

    expect(ofType(events, "CardsDrawn")).toEqual([]);
    for (const side of SIDES)
      expect(publicView(after).sides[side].handCount).toBe(2);
  });
});
