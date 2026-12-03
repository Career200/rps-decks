import type { CardSpec, RunConfig, Throw } from "../engine";

/** Placeholder content from spec #15, to be retuned with the simulator. */
const deck = (...throws: Throw[]): CardSpec[] =>
  throws.map((t) => ({ throw: t, damage: 1 }));

export const GAUNTLET: RunConfig = {
  starter: { deck: deck("rock", "rock", "paper", "paper", "scissors"), hp: 10 },
  lineup: [
    {
      name: "Pebble Kid",
      deck: deck("rock", "rock", "rock", "paper", "scissors"),
      hp: 8,
    },
  ],
};
