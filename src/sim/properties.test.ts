import { describe, expect, it } from "vitest";
import { randomStrategy } from "../ai/random";
import { GAUNTLET } from "../content/gauntlet";
import {
  eventsFor,
  privateView,
  SIDES,
  type Card,
  type GameState,
  type RunConfig,
  type Side,
} from "../engine";
import { card, fiveCards } from "../engine/testing";
import { playRun } from "./runner";

/**
 * Properties over many seeded Runs, RandomStrategy on both Sides. They guard
 * ADR 0001's hidden-information rules and determinism: later tickets keep
 * them green.
 */
const SEEDS = Array.from({ length: 200 }, (_, i) => i + 1);

/** Configs with Cycles and tied Rounds, so the properties see both. */
const CONFIGS: Record<string, RunConfig> = {
  gauntlet: GAUNTLET,
  "long Match": {
    starter: { deck: fiveCards.playerDeck, hp: 30 },
    lineup: [{ name: "Test Opponent", deck: fiveCards.opponentDeck, hp: 30 }],
    roundCap: 4,
  },
  "uneven Decks": {
    starter: { deck: [card("rock"), card("paper", 2)], hp: 6 },
    lineup: [
      {
        name: "Test Opponent",
        deck: [card("scissors"), card("rock"), card("paper"), card("rock")],
        hp: 6,
      },
    ],
  },
};

const strategies = (seed: number) => ({
  player: randomStrategy(seed * 2 + 1),
  opponent: randomStrategy(seed * 2 + 2),
});

/** Ids of `side`'s Cards in its Draw pile: in its Deck but nowhere visible. */
function drawPileIds(state: GameState, side: Side): string[] {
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

describe.each(Object.entries(CONFIGS))("over many seeds, %s", (_, config) => {
  it("never shows a Side the other Side's Hand, uncommitted Card or Draw pile order", () => {
    let steps = 0;
    for (const seed of SEEDS) {
      playRun(config, seed, strategies(seed), {
        onStep({ state, events }) {
          steps++;
          for (const owner of SIDES) {
            // A Card revealed earlier in this step may be back in a Hand or
            // the Draw pile after a Cycle. Naming it before the Cycle gives
            // nothing away, so only what comes from the Cycle on may not.
            const cycle = events
              .map((e) => e.type === "CycleStarted" && e.side === owner)
              .lastIndexOf(true);
            const fromCycle = events.slice(Math.max(cycle, 0));
            const own = privateView(state, owner);
            for (const viewer of SIDES) {
              const secret = [
                ...drawPileIds(state, owner),
                ...(viewer === owner
                  ? []
                  : [
                      ...own.hand,
                      ...(own.committedCard ? [own.committedCard] : []),
                    ].map((c) => c.id)),
              ];
              const text = JSON.stringify([
                privateView(state, viewer),
                eventsFor(fromCycle, viewer),
              ]);
              for (const id of secret) expect(text).not.toContain(`"${id}"`);
            }
          }
        },
      });
    }
    expect(steps).toBeGreaterThan(SEEDS.length);
  });

  it("gives an identical event log for the same seed and Strategies", () => {
    for (const seed of SEEDS) {
      const a = playRun(config, seed, strategies(seed));
      const b = playRun(config, seed, strategies(seed));
      expect(b.events).toEqual(a.events);
    }
  });
});

describe("seeds", () => {
  it("give different Runs, so the determinism property is not vacuous", () => {
    const logs = new Set(
      SEEDS.slice(0, 20).map((seed) =>
        JSON.stringify(playRun(GAUNTLET, seed, strategies(0)).events),
      ),
    );
    expect(logs.size).toBeGreaterThan(1);
  });
});
