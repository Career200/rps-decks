import {
  HABITS,
  THROWS,
  type AuthoredOpponent,
  type CardSpec,
  type RunConfig,
} from "../engine";
import data from "./gauntlet.json";

const fail = (where: string, what: string): never => {
  throw new Error(`Run config: ${where}: ${what}`);
};

const isRecord = (x: unknown): x is Record<string, unknown> =>
  typeof x === "object" && x !== null && !Array.isArray(x);

const list = (x: unknown, where: string): unknown[] =>
  Array.isArray(x) ? x : fail(where, "should be a list");

const positiveWhole = (x: unknown, where: string, what: string): number =>
  typeof x === "number" && Number.isInteger(x) && x >= 1
    ? x
    : fail(
        where,
        `${what} should be a whole number of at least 1, not ${JSON.stringify(x)}`,
      );

function cardSpec(x: unknown, where: string): CardSpec {
  if (!isRecord(x)) return fail(where, "should be a Card");
  const t = THROWS.find((th) => th === x.throw);
  if (!t) return fail(where, `unknown Throw ${JSON.stringify(x.throw)}`);
  return { throw: t, damage: positiveWhole(x.damage, where, "Damage") };
}

function deck(x: unknown, where: string): CardSpec[] {
  const cards = list(x, where).map((c, i) => cardSpec(c, `${where}[${i}]`));
  return cards.length > 0 ? cards : fail(where, "an empty Deck");
}

function opponent(x: unknown, where: string): AuthoredOpponent {
  if (!isRecord(x)) return fail(where, "should be an Authored Opponent");
  if (typeof x.id !== "string" || x.id === "")
    return fail(where, "needs an id");
  if (typeof x.name !== "string") return fail(where, "needs a name");
  const habits = list(x.habits ?? [], `${where}.habits`).map(
    (h) =>
      HABITS.find((known) => known === h) ??
      fail(where, `unknown Habit ${JSON.stringify(h)}`),
  );
  return {
    id: x.id,
    name: x.name,
    deck: deck(x.deck, `${where}.deck`),
    hp: positiveWhole(x.hp, where, "HP"),
    habits,
  };
}

/**
 * Reads a Gauntlet's Starter Deck and Lineup from untyped data, such as a
 * JSON file, and throws on anything the engine couldn't play.
 */
export function parseRunConfig(x: unknown): RunConfig {
  if (!isRecord(x) || !isRecord(x.starter))
    return fail("top", "needs a starter and a lineup");
  const lineup = list(x.lineup, "lineup").map((o, i) =>
    opponent(o, `lineup[${i}]`),
  );
  if (lineup.length === 0) fail("lineup", "the Lineup is empty");
  const seen = new Set<string>();
  for (const { id } of lineup) {
    if (seen.has(id)) fail("lineup", `id ${JSON.stringify(id)} is repeated`);
    seen.add(id);
  }
  return {
    starter: {
      deck: deck(x.starter.deck, "starter.deck"),
      hp: positiveWhole(x.starter.hp, "starter", "HP"),
    },
    lineup,
  };
}

/** The default Gauntlet, from ./gauntlet.json. #25 tunes the numbers. */
export const GAUNTLET: RunConfig = parseRunConfig(data);
