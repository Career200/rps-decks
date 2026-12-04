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
import { SIDES, type GameEvent, type Side, type Throw } from "./types";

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

const fiveCards = {
  playerDeck: [
    card("rock"),
    card("rock"),
    card("paper"),
    card("paper"),
    card("scissors"),
  ],
  opponentDeck: [
    card("rock"),
    card("rock"),
    card("rock"),
    card("paper"),
    card("scissors"),
  ],
};

/** Plays a Round with each Side's first Card in Hand. */
function playFirstCards(state: GameState) {
  const pick = (s: GameState, side: Side) =>
    privateView(s, side).hand[0]?.id ?? "";
  const a = applyAction(state, {
    type: "commit",
    side: "player",
    cardId: pick(state, "player"),
  });
  const b = applyAction(a.state, {
    type: "commit",
    side: "opponent",
    cardId: pick(a.state, "opponent"),
  });
  return { state: b.state, events: [...a.events, ...b.events] };
}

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
