import { applyAction, createRun, privateView, type GameState } from "./run";
import type { Card, CardSpec, GameEvent, Habit, Side, Throw } from "./types";

export const card = (t: Throw, damage = 1): CardSpec => ({ throw: t, damage });

/**
 * A one-Opponent Gauntlet built from config alone. With 3-Card Decks the
 * opening Hand is the whole Deck, so tests don't depend on shuffle order.
 */
export function oneOpponentRun({
  playerDeck = [card("rock"), card("paper"), card("scissors")],
  opponentDeck = [card("rock"), card("rock"), card("rock")],
  playerHp = 10,
  opponentHp = 8,
  opponentHabits,
  roundCap,
  seed = 1,
}: {
  playerDeck?: CardSpec[];
  opponentDeck?: CardSpec[];
  playerHp?: number;
  opponentHp?: number;
  opponentHabits?: Habit[];
  roundCap?: number;
  seed?: number;
} = {}) {
  return createRun(
    {
      starter: { deck: playerDeck, hp: playerHp },
      lineup: [
        {
          id: "test-opponent",
          name: "Test Opponent",
          deck: opponentDeck,
          hp: opponentHp,
          ...(opponentHabits === undefined ? {} : { habits: opponentHabits }),
        },
      ],
      ...(roundCap === undefined ? {} : { roundCap }),
    },
    seed,
  );
}

/**
 * A two-Opponent Gauntlet: Rock-only First (1 HP), then Scissors-only Second
 * (2 HP, highest-Damage first). 3-Card Decks, so Hands are whole Decks.
 */
export function twoOpponentRun({ playerHp = 10, seed = 1 } = {}) {
  return createRun(
    {
      starter: {
        deck: [card("rock"), card("paper"), card("scissors")],
        hp: playerHp,
      },
      lineup: [
        {
          id: "first",
          name: "First",
          deck: [card("rock"), card("rock"), card("rock")],
          hp: 1,
        },
        {
          id: "second",
          name: "Second",
          deck: [card("scissors", 2), card("scissors"), card("scissors")],
          hp: 2,
          habits: ["highestDamageFirst"],
        },
      ],
    },
    seed,
  );
}

/** Commits the first Card of the given Throw from `side`'s Hand. */
export function commitThrow(state: GameState, side: Side, t: Throw) {
  const found = privateView(state, side).hand.find((c) => c.throw === t);
  if (!found) throw new Error(`no ${t} in ${side}'s Hand`);
  return applyAction(state, { type: "commit", side, cardId: found.id });
}

/** Plays one Round, player first, and returns the state and all events. */
export function playRound(state: GameState, player: Throw, opponent: Throw) {
  const a = commitThrow(state, "player", player);
  const b = commitThrow(a.state, "opponent", opponent);
  return { state: b.state, events: [...a.events, ...b.events] };
}

export const ofType = <T extends GameEvent["type"]>(
  events: readonly GameEvent[],
  t: T,
) => events.filter((e): e is Extract<GameEvent, { type: T }> => e.type === t);

export const fiveCards = {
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
export function playFirstCards(state: GameState) {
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

/**
 * Ids of `side`'s Cards in its Draw pile, worked out from its own view: in
 * its Deck, but not in its Hand, Spent pile or committed. Relies on Card ids
 * being "<Side>-<index in its Deck>".
 */
export function drawPileIds(state: GameState, side: Side): string[] {
  const view = privateView(state, side);
  const seen = new Set<string>(
    [...view.hand, ...view.sides[side].spentPile, view.committedCard]
      .filter((c): c is Card => c !== null)
      .map((c) => c.id),
  );
  return view.sides[side].deck
    .map((_, i) => `${side}-${i}`)
    .filter((id) => !seen.has(id));
}
