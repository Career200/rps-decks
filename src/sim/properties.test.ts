import { describe, expect, it } from "vitest";
import { randomStrategy } from "../ai/random";
import { GAUNTLET } from "../content/gauntlet";
import { eventsFor, privateView, SIDES, type RunConfig } from "../engine";
import { card, drawPileIds, fiveCards } from "../engine/testing";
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

/** Fresh Strategies for a Run, seeded apart from each other per Run seed. */
const strategies = (seed: number) => ({
  player: randomStrategy(seed * 2 + 1),
  opponent: randomStrategy(seed * 2 + 2),
});

describe.each(Object.entries(CONFIGS))("over many seeds, %s", (_, config) => {
  it("never shows a Side the other Side's Hand, uncommitted Card or Draw pile order", () => {
    let steps = 0;
    let checked = 0;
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
              checked += secret.length;
            }
          }
        },
      });
    }
    expect(steps).toBeGreaterThan(SEEDS.length);
    expect(checked).toBeGreaterThan(steps);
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
        // The same Strategies every time, so only the Run seed differs.
        JSON.stringify(playRun(GAUNTLET, seed, strategies(0)).events),
      ),
    );
    expect(logs.size).toBeGreaterThan(1);
  });
});
