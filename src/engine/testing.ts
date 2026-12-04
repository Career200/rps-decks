import { createRun } from "./run";
import type { CardSpec, Throw } from "./types";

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
  roundCap,
  seed = 1,
}: {
  playerDeck?: CardSpec[];
  opponentDeck?: CardSpec[];
  playerHp?: number;
  opponentHp?: number;
  roundCap?: number;
  seed?: number;
} = {}) {
  return createRun(
    {
      starter: { deck: playerDeck, hp: playerHp },
      lineup: [{ name: "Test Opponent", deck: opponentDeck, hp: opponentHp }],
      ...(roundCap === undefined ? {} : { roundCap }),
    },
    seed,
  );
}
