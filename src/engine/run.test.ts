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
  type GameState,
} from "./run";
import { card, oneOpponentRun } from "./testing";
import type { GameEvent, Side, Throw } from "./types";

/** Commits the first Card of the given Throw from `side`'s Hand. */
function commitThrow(state: GameState, side: Side, t: Throw) {
  const found = privateView(state, side).hand.find((c) => c.throw === t);
  if (!found) throw new Error(`no ${t} in ${side}'s Hand`);
  return applyAction(state, { type: "commit", side, cardId: found.id });
}

/** Plays one Round, player first, and returns the state and all events. */
function playRound(state: GameState, player: Throw, opponent: Throw) {
  const a = commitThrow(state, "player", player);
  const b = commitThrow(a.state, "opponent", opponent);
  return { state: b.state, events: [...a.events, ...b.events] };
}

const ofType = <T extends GameEvent["type"]>(
  events: readonly GameEvent[],
  t: T,
) => events.filter((e): e is Extract<GameEvent, { type: T }> => e.type === t);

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

    for (const side of ["player", "opponent"] as const) {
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
    expect(view.sides.player.handCount).toBe(2);
    expect(privateView(after, "player").committedCard).toBeNull();
  });
});

describe("who must act, and what they may do", () => {
  it("has both Sides pending at the start, each able to commit any Card in its Hand", () => {
    const { state } = oneOpponentRun();

    expect([...pendingSides(state)].sort()).toEqual(["opponent", "player"]);
    for (const side of ["player", "opponent"] as const) {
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

  it("waits on nobody once the Hands are empty", () => {
    let { state } = oneOpponentRun();
    for (const t of ["rock", "paper", "scissors"] as const)
      state = playRound(state, t, "rock").state;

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
    let { state } = oneOpponentRun();
    for (const t of ["rock", "paper", "scissors"] as const)
      state = playRound(state, t, "rock").state;

    expect(() =>
      applyAction(state, {
        type: "commit",
        side: "player",
        cardId: "player-0",
      }),
    ).toThrow(IllegalActionError);
  });

  it("waits on nobody once either Hand is empty, so no commit is left unrevealed", () => {
    let { state } = oneOpponentRun({
      playerDeck: [card("rock"), card("paper")],
      opponentDeck: [card("rock"), card("rock"), card("rock")],
    });
    for (const t of ["rock", "paper"] as const)
      state = playRound(state, t, "rock").state;

    expect(privateView(state, "opponent").hand).toHaveLength(1);
    expect(pendingSides(state)).toEqual([]);
    expect(legalActions(state, "opponent")).toEqual([]);
  });

  it("leaves the caller's config unfrozen", () => {
    const deck = [card("rock"), card("paper"), card("scissors")];
    const config = {
      starter: { deck, hp: 10 },
      lineup: [{ name: "X", deck: [...deck], hp: 8 }],
    };
    createRun(config, 1);

    expect(Object.isFrozen(config)).toBe(false);
    expect(Object.isFrozen(config.starter.deck)).toBe(false);
  });
});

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
        seed,
      };
      const start = oneOpponentRun(config);
      const all: GameEvent[] = [...start.events];
      let { state } = start;
      while (pendingSides(state).length > 0) {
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

    expect(play(42)).toEqual(play(42));
    expect(play(42)).not.toEqual(play(43));
  });
});
