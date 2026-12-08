import { describe, expect, it } from "vitest";
import {
  applyAction,
  createRun,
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
  playRound,
  ofType,
  commitThrow,
} from "./testing";
import { SIDES } from "./types";

const throws = (cards: readonly { throw: string }[]) =>
  cards.map((c) => c.throw).sort();

describe("starting a Run", () => {
  it("deals each Side its own Hand of 3, and shows the other Hand only as a count", () => {
    const { state } = oneOpponentRun({
      playerDeck: [card("rock"), card("paper"), card("scissors")],
      opponentDeck: [card("rock"), card("rock"), card("paper")],
      playerHp: 10,
      opponentHp: 8,
    });

    const player = privateView(state, "player");
    expect(throws(player.hand)).toEqual(["paper", "rock", "scissors"]);
    expect(player.sides.opponent.handCount).toBe(3);
    expect(player.sides.player.hp).toBe(10);
    expect(player.sides.opponent.hp).toBe(8);
    expect(JSON.stringify(player)).not.toContain('"opponent-');

    const opponent = privateView(state, "opponent");
    expect(throws(opponent.hand)).toEqual(["paper", "rock", "rock"]);
    expect(opponent.sides.player.handCount).toBe(3);
    expect(JSON.stringify(opponent)).not.toContain('"player-');
  });
});

describe("committing a Card", () => {
  it("tells the other Side only that a Card was committed, never which", () => {
    const { state } = oneOpponentRun();
    const cardId = privateView(state, "player").hand[0]?.id ?? "";

    const step = applyAction(state, { type: "commit", side: "player", cardId });

    const opponent = privateView(step.state, "opponent");
    expect(opponent.sides.player.committed).toBe(true);
    expect(opponent.sides.player.handCount).toBe(2);
    expect(JSON.stringify(opponent)).not.toContain(cardId);

    const seen = eventsFor(step.events, "opponent");
    expect(seen).toEqual([
      { type: "CardCommitted", audience: "public", side: "player" },
    ]);

    const player = privateView(step.state, "player");
    expect(player.committedCard?.id).toBe(cardId);
    expect(player.hand.map((c) => c.id)).not.toContain(cardId);
  });
});

describe("revealing a Round", () => {
  it("reveals both Cards publicly once both Sides have committed", () => {
    const { state } = oneOpponentRun();
    const { events } = playRound(state, "paper", "rock");

    for (const side of SIDES) {
      const [reveal] = ofType(eventsFor(events, side), "RoundRevealed");
      expect(reveal?.audience).toBe("public");
      expect(reveal?.cards.player.throw).toBe("paper");
      expect(reveal?.cards.opponent.throw).toBe("rock");
      expect(reveal?.outcome).toBe("player");
    }
  });

  it("deals the winning Card's Damage to the loser's HP", () => {
    const { state } = oneOpponentRun({
      playerDeck: [card("paper", 2), card("scissors"), card("rock")],
      opponentDeck: [card("rock", 3), card("rock", 3), card("rock", 3)],
      playerHp: 10,
      opponentHp: 8,
    });

    const r1 = playRound(state, "paper", "rock");
    expect(publicView(r1.state).sides.opponent.hp).toBe(6);
    expect(publicView(r1.state).sides.player.hp).toBe(10);
    expect(ofType(r1.events, "DamageDealt")).toEqual([
      {
        type: "DamageDealt",
        audience: "public",
        side: "opponent",
        amount: 2,
        hp: 6,
      },
    ]);

    const r2 = playRound(r1.state, "scissors", "rock");
    expect(publicView(r2.state).sides.player.hp).toBe(7);
    expect(publicView(r2.state).sides.opponent.hp).toBe(6);
  });

  it("deals no Damage on a tie", () => {
    const { state } = oneOpponentRun();
    const { state: after, events } = playRound(state, "rock", "rock");

    expect(ofType(events, "RoundRevealed")[0]?.outcome).toBe("tie");
    expect(ofType(events, "DamageDealt")).toEqual([]);
    expect(publicView(after).sides.player.hp).toBe(10);
    expect(publicView(after).sides.opponent.hp).toBe(8);
  });

  it("clears both commits and moves on to the next Round", () => {
    const { state } = oneOpponentRun();
    const { state: after } = playRound(state, "rock", "rock");
    const view = publicView(after);

    expect(view.round).toBe(2);
    expect(view.sides.player.committed).toBe(false);
    expect(view.sides.opponent.committed).toBe(false);
    expect(privateView(after, "player").committedCard).toBeNull();
  });
});

describe("who must act, and what they may do", () => {
  it("has both Sides pending at the start, each able to commit any Card in its Hand", () => {
    const { state } = oneOpponentRun();

    expect([...pendingSides(state)].sort()).toEqual(["opponent", "player"]);
    for (const side of SIDES) {
      const ids = privateView(state, side)
        .hand.map((c) => c.id)
        .sort();
      const legal = [...legalActions(state, side)].sort((a, b) =>
        a.cardId.localeCompare(b.cardId),
      );
      expect(legal).toEqual(
        ids.map((cardId) => ({ type: "commit", side, cardId })),
      );
    }
  });

  it("stops waiting on a Side once it has committed", () => {
    const { state } = oneOpponentRun();
    const { state: after } = commitThrow(state, "player", "rock");

    expect(pendingSides(after)).toEqual(["opponent"]);
    expect(legalActions(after, "player")).toEqual([]);
    expect(legalActions(after, "opponent")).toHaveLength(3);
  });

  it("waits on nobody when the Opponent has no Card to commit", () => {
    const { state } = oneOpponentRun({ opponentDeck: [] });

    expect(privateView(state, "player").hand).toHaveLength(3);
    expect(pendingSides(state)).toEqual([]);
    expect(legalActions(state, "player")).toEqual([]);
    expect(legalActions(state, "opponent")).toEqual([]);
  });

  it("waits on nobody when the player has no Card to commit", () => {
    const { state } = oneOpponentRun({ playerDeck: [] });

    expect(privateView(state, "opponent").hand).toHaveLength(3);
    expect(pendingSides(state)).toEqual([]);
    expect(legalActions(state, "player")).toEqual([]);
    expect(legalActions(state, "opponent")).toEqual([]);
  });

  it("throws on committing a Card that is not in the Hand", () => {
    const { state } = oneOpponentRun();
    const theirs = privateView(state, "opponent").hand[0]?.id ?? "";

    expect(() =>
      applyAction(state, { type: "commit", side: "player", cardId: theirs }),
    ).toThrow(IllegalActionError);
    expect(() =>
      applyAction(state, { type: "commit", side: "player", cardId: "nope" }),
    ).toThrow(IllegalActionError);
  });

  it("throws on committing twice in a Round", () => {
    const { state } = oneOpponentRun();
    const { state: after } = commitThrow(state, "player", "rock");

    expect(() => commitThrow(after, "player", "paper")).toThrow(
      IllegalActionError,
    );
  });

  it("throws on acting when not pending", () => {
    const { state } = oneOpponentRun({ opponentDeck: [] });

    expect(() =>
      applyAction(state, {
        type: "commit",
        side: "player",
        cardId: "player-0",
      }),
    ).toThrow(IllegalActionError);
  });

  it("leaves the caller's config unfrozen", () => {
    const deck = [card("rock"), card("paper"), card("scissors")];
    const config = {
      starter: { deck, hp: 10 },
      lineup: [{ id: "x", name: "X", deck: [...deck], hp: 8 }],
    };
    createRun(config, 1);

    expect(Object.isFrozen(config)).toBe(false);
    expect(Object.isFrozen(config.starter.deck)).toBe(false);
  });
});
