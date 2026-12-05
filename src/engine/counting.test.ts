import { describe, expect, it } from "vitest";
import { eventsFor, privateView, publicView, type GameState } from "./run";
import {
  card,
  oneOpponentRun,
  playRound,
  ofType,
  fiveCards,
  playFirstCards,
} from "./testing";
import { SIDES } from "./types";

describe("counting information", () => {
  const lopsided = {
    ...fiveCards,
    opponentDeck: [
      card("scissors"),
      card("rock", 2),
      card("rock"),
      card("paper"),
      card("rock"),
    ],
  };

  it("shows each Side's full Deck, in Deck order, as Throw and Damage only, in both views", () => {
    const { state } = oneOpponentRun(lopsided);

    for (const viewer of SIDES) {
      const { sides } = privateView(state, viewer);
      expect(sides.player.deck).toEqual(lopsided.playerDeck);
      expect(sides.opponent.deck).toEqual(lopsided.opponentDeck);
    }
  });

  it("shows the same Deck whatever the seed and however the Match goes", () => {
    const decks = (state: GameState) =>
      SIDES.map((side) => publicView(state).sides[side].deck);
    const seed1 = oneOpponentRun({ ...lopsided, seed: 1 }).state;
    const seed2 = oneOpponentRun({ ...lopsided, seed: 2 }).state;
    const later = playFirstCards(playFirstCards(seed1).state).state;

    expect(privateView(seed1, "player").hand).not.toEqual(
      privateView(seed2, "player").hand,
    );
    expect(decks(seed2)).toEqual(decks(seed1));
    expect(decks(later)).toEqual(decks(seed1));
  });

  it("announces both Decks to both Sides when the Match starts", () => {
    const { events } = oneOpponentRun(lopsided);

    for (const viewer of SIDES) {
      const [started] = ofType(eventsFor(events, viewer), "MatchStarted");
      expect(started?.audience).toBe("public");
      expect(started?.decks).toEqual({
        player: lopsided.playerDeck,
        opponent: lopsided.opponentDeck,
      });
    }
  });

  it("groups each Spent pile by Throw, in play order within a Throw, in both views", () => {
    const r1 = playRound(oneOpponentRun(fiveCards).state, "paper", "rock");
    const r2 = playRound(r1.state, "rock", "rock");
    const [first, second] = ofType(
      [...r1.events, ...r2.events],
      "RoundRevealed",
    ).map((r) => r.cards);
    if (!first || !second) throw new Error("expected two reveals");

    for (const viewer of SIDES) {
      const { sides } = privateView(r2.state, viewer);
      expect(sides.player.spentByThrow).toEqual({
        rock: [second.player],
        paper: [first.player],
        scissors: [],
      });
      expect(sides.opponent.spentByThrow).toEqual({
        rock: [first.opponent, second.opponent],
        paper: [],
        scissors: [],
      });
    }
  });
});
