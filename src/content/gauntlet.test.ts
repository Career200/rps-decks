import { describe, expect, it } from "vitest";
import { card } from "../engine/testing";
import { GAUNTLET, parseRunConfig } from "./gauntlet";

describe("the default Gauntlet", () => {
  it("is the Starter Deck and Lineup from ticket #22, with a 3-Card Pebble Kid", () => {
    expect(GAUNTLET).toEqual({
      starter: {
        deck: [
          card("rock"),
          card("rock"),
          card("paper"),
          card("paper"),
          card("scissors"),
        ],
        hp: 10,
      },
      lineup: [
        {
          id: "pebble-kid",
          name: "Pebble Kid",
          // Its whole Deck fits in a Hand: it always holds all of it.
          deck: [card("rock"), card("rock"), card("scissors")],
          hp: 3,
          habits: [],
        },
        {
          id: "paper-cut",
          name: "Paper Cut",
          deck: [
            card("rock"),
            card("rock"),
            card("scissors"),
            card("paper", 2),
          ],
          hp: 6,
          habits: ["highestDamageFirst"],
        },
        {
          id: "long-shuffle",
          name: "Long Shuffle",
          deck: [
            card("paper", 2),
            card("rock", 2),
            card("scissors"),
            card("scissors"),
            card("scissors"),
          ],
          hp: 9,
          habits: [],
        },
      ],
    });
  });
});

describe("reading a Run config from data", () => {
  type Data = {
    starter: { deck: { throw: string; damage: number }[]; hp: number };
    lineup: Partial<ReturnType<typeof opponent>>[];
  };
  const opponent = () => ({
    id: "a",
    name: "A",
    deck: [{ throw: "paper", damage: 2 }],
    hp: 3,
    habits: ["highestDamageFirst"],
  });
  const valid = (): Data => ({
    starter: { deck: [{ throw: "rock", damage: 1 }], hp: 5 },
    lineup: [opponent()],
  });

  it("accepts well-formed data", () => {
    expect(parseRunConfig(valid())).toEqual(valid());
  });

  it.each<[string, (d: Data) => void, RegExp]>([
    [
      "an unknown Throw",
      (d) =>
        (d.lineup = [
          { ...opponent(), deck: [{ throw: "lizard", damage: 1 }] },
        ]),
      /lizard/,
    ],
    [
      "an unknown Habit",
      (d) => (d.lineup = [{ ...opponent(), habits: ["sneaky"] }]),
      /sneaky/,
    ],
    [
      "a missing id",
      (d) => {
        const { id: _, ...noId } = opponent();
        d.lineup = [noId];
      },
      /id/,
    ],
    ["a repeated id", (d) => d.lineup.push(opponent()), /"a"/],
    [
      "a Damage below 1",
      (d) => (d.starter.deck = [{ throw: "rock", damage: 0 }]),
      /Damage/,
    ],
    ["an empty Lineup", (d) => (d.lineup = []), /Lineup/],
    [
      "an empty Deck",
      (d) => (d.lineup = [{ ...opponent(), deck: [] }]),
      /empty Deck/,
    ],
  ])("rejects %s", (_, spoil, message) => {
    const data = valid();
    spoil(data);
    expect(() => parseRunConfig(data)).toThrow(message);
  });
});
