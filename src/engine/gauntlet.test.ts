import { describe, expect, it } from "vitest";
import {
  applyAction,
  eventsFor,
  IllegalActionError,
  legalActions,
  pendingSides,
  privateView,
  publicView,
} from "./run";
import {
  card,
  oneOpponentRun,
  ofType,
  playRound,
  twoOpponentRun,
} from "./testing";
import { SIDES, type GameEvent } from "./types";

describe("the end of a Gauntlet Run", () => {
  const runEnded = (events: readonly GameEvent[]) =>
    ofType(events, "RunEnded").map(({ result, opponentIndex }) => ({
      result,
      opponentIndex,
    }));

  it("ends the Run as won when the player wins the last Match", () => {
    const { state } = oneOpponentRun({ opponentHp: 1 });
    const { state: after, events } = playRound(state, "paper", "rock");

    for (const side of SIDES)
      expect(ofType(eventsFor(events, side), "RunEnded")).toEqual([
        {
          type: "RunEnded",
          audience: "public",
          result: "won",
          opponentIndex: 0,
          opponentName: "Test Opponent",
        },
      ]);
    expect(publicView(after).phase).toBe("runEnded");
  });

  it("ends the Run as lost when the player loses the Match", () => {
    const { state } = oneOpponentRun({ playerHp: 1 });
    const { events } = playRound(state, "scissors", "rock");

    expect(runEnded(events)).toEqual([{ result: "lost", opponentIndex: 0 }]);
  });

  it("counts a Drawn Match as a loss", () => {
    const { state } = oneOpponentRun({ roundCap: 1 });
    const { events } = playRound(state, "rock", "rock");

    expect(ofType(events, "MatchEnded")[0]?.outcome).toBe("draw");
    expect(runEnded(events)).toEqual([{ result: "lost", opponentIndex: 0 }]);
  });

  it("announces the Run's end after the Match's end", () => {
    const { state } = oneOpponentRun({ opponentHp: 1 });
    const { events } = playRound(state, "paper", "rock");

    expect(events.slice(-2).map((e) => e.type)).toEqual([
      "MatchEnded",
      "RunEnded",
    ]);
  });

  it("waits on nobody and allows no action once the Run has ended", () => {
    const { state } = oneOpponentRun({ opponentHp: 1 });
    const { state: after } = playRound(state, "paper", "rock");

    // Both Hands still hold Cards: the Run's end, not an empty Hand, stops play.
    for (const side of SIDES)
      expect(privateView(after, side).hand).toHaveLength(2);
    expect(pendingSides(after)).toEqual([]);
    for (const side of SIDES) {
      expect(legalActions(after, side)).toEqual([]);
      const cardId = privateView(after, side).hand[0]?.id ?? "";
      expect(() =>
        applyAction(after, { type: "commit", side, cardId }),
      ).toThrow(IllegalActionError);
    }
  });

  it("keeps the phase at round while the Match goes on", () => {
    const { state } = oneOpponentRun();
    const { state: after } = playRound(state, "rock", "rock");

    expect(publicView(state).phase).toBe("round");
    expect(publicView(after).phase).toBe("round");
  });
});

describe("moving through the Lineup", () => {
  it("starts a fresh Match against the next Authored Opponent after a win", () => {
    const { state } = twoOpponentRun({ playerHp: 10 });
    // The player takes 1 Damage first, so a fresh Match must restore full HP.
    const lost = playRound(state, "scissors", "rock");
    const { state: after, events } = playRound(lost.state, "paper", "rock");

    const types = events.map((e) => e.type);
    expect(types[types.indexOf("MatchEnded") + 1]).toBe("MatchStarted");
    expect(ofType(events, "MatchStarted")).toEqual([
      {
        type: "MatchStarted",
        audience: "public",
        opponentIndex: 1,
        opponentName: "Second",
        decks: {
          player: [card("rock"), card("paper"), card("scissors")],
          opponent: [card("scissors", 2), card("scissors"), card("scissors")],
        },
        startingHp: { player: 10, opponent: 2 },
        habits: { player: [], opponent: ["highestDamageFirst"] },
      },
    ]);
    const view = publicView(after);
    expect(view.phase).toBe("round");
    expect(view.round).toBe(1);
    expect(view.lineup).toEqual({
      position: 1,
      length: 2,
      opponentName: "Second",
    });
    for (const side of SIDES) {
      const s = view.sides[side];
      expect(s.hp).toBe(s.startingHp);
      expect(s.spentPile).toEqual([]);
      expect(s.handCount).toBe(3);
      expect(s.drawPileCount).toBe(0);
      expect(s.committed).toBe(false);
    }
    expect(view.sides.player.hp).toBe(10);
    expect(view.sides.opponent.hp).toBe(2);
    expect(view.sides.opponent.habits).toEqual(["highestDamageFirst"]);
    expect(ofType(events, "RunEnded")).toEqual([]);
    expect(pendingSides(after)).toEqual(["player", "opponent"]);
  });
});
