import { describe, expect, it } from "vitest";
import { randomStrategy } from "../ai/random";
import { GAUNTLET } from "../content/gauntlet";
import {
  eventsFor,
  privateView,
  SIDES,
  type Card,
  type RunConfig,
} from "../engine";
import { card, drawPileIds, fiveCards } from "../engine/testing";
import { playRun } from "./runner";

/**
 * Properties over many seeded Runs, RandomStrategy on both Sides. They guard
 * ADR 0001's hidden-information rules and determinism: later tickets keep
 * them green.
 */
const SEEDS = Array.from({ length: 200 }, (_, i) => i + 1);

/** Configs with Cycles and tied Rounds, so the properties see both. */
const longMatch: RunConfig = {
  starter: { deck: fiveCards.playerDeck, hp: 30 },
  lineup: [
    {
      id: "test-opponent",
      name: "Test Opponent",
      deck: fiveCards.opponentDeck,
      hp: 30,
    },
  ],
  roundCap: 4,
};

const highestDamageFirst: RunConfig = {
  starter: { deck: fiveCards.playerDeck, hp: 12 },
  lineup: [
    {
      id: "test-opponent",
      name: "Test Opponent",
      deck: [
        card("rock", 2),
        card("rock"),
        card("paper", 2),
        card("scissors"),
        card("paper"),
      ],
      hp: 12,
      habits: ["highestDamageFirst"],
    },
  ],
  roundCap: 4,
};

/** "uneven Decks" with one 2-Damage Rock: Damage a Habit would act on. */
const heavyRock: RunConfig = {
  starter: { deck: [card("rock"), card("paper", 2)], hp: 6 },
  lineup: [
    {
      id: "test-opponent",
      name: "Test Opponent",
      deck: [card("scissors"), card("rock", 2), card("paper"), card("rock")],
      hp: 6,
    },
  ],
};

/** Three Authored Opponents with low HP, so Runs often reach the last one. */
const threeOpponents: RunConfig = {
  starter: { deck: fiveCards.playerDeck, hp: 6 },
  lineup: [1, 2, 3].map((n) => ({
    id: `opponent-${n}`,
    name: `Opponent ${n}`,
    deck: fiveCards.opponentDeck,
    hp: 2,
  })),
};

const CONFIGS: Record<string, RunConfig> = {
  gauntlet: GAUNTLET,
  "long Match": longMatch,
  "uneven Decks": {
    starter: { deck: [card("rock"), card("paper", 2)], hp: 6 },
    lineup: [
      {
        id: "test-opponent",
        name: "Test Opponent",
        deck: [card("scissors"), card("rock"), card("paper"), card("rock")],
        hp: 6,
      },
    ],
  },
  "highest-Damage first": highestDamageFirst,
  "three Opponents": threeOpponents,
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
            // the Draw pile after a Cycle, and Card ids repeat in the next
            // Match. Naming a Card before the Cycle or the new Match gives
            // nothing away, so only what comes from there on may not.
            const restart = events
              .map(
                (e) =>
                  (e.type === "CycleStarted" && e.side === owner) ||
                  e.type === "MatchStarted",
              )
              .lastIndexOf(true);
            const fromCycle = events.slice(Math.max(restart, 0));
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

describe("highest-Damage first, over many seeds", () => {
  it("always commits a highest-Damage Card from the Hand, at random among ties", () => {
    let reveals = 0;
    /** What the Opponent committed when its Hand held both 2-Damage Cards. */
    const fromTie = new Set<string>();
    for (const seed of SEEDS) {
      let hand: readonly Card[] = [];
      let handAtCommit: readonly Card[] = [];
      playRun(highestDamageFirst, seed, strategies(seed), {
        onStep({ state, events }) {
          for (const e of events) {
            if (e.type === "CardCommitted" && e.side === "opponent")
              handAtCommit = hand;
            if (e.type !== "RoundRevealed") continue;
            reveals++;
            const committed = e.cards.opponent;
            expect(handAtCommit.map((c) => c.id)).toContain(committed.id);
            const top = Math.max(...handAtCommit.map((c) => c.damage));
            expect(committed.damage).toBe(top);
            if (handAtCommit.filter((c) => c.damage === 2).length === 2)
              fromTie.add(committed.throw);
          }
          hand = privateView(state, "opponent").hand;
        },
      });
    }
    expect(reveals).toBeGreaterThan(SEEDS.length);
    expect([...fromTie].sort()).toEqual(["paper", "rock"]);
  });
});

/** FNV-1a, 32-bit, as 8 hex digits: a fingerprint, not a secure hash. */
function fnv1a(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

describe("an Opponent with no Habits", () => {
  /**
   * Fingerprints of every event log over SEEDS, recorded on main before
   * Habits existed (0d9bd7c). The second config has Cards of different
   * Damage, which a Habit would play differently. When an event gains a
   * field, leave the field out before hashing (as with MatchStarted's Habits
   * below) rather than recording a new fingerprint: a new hash would prove
   * nothing about play being unchanged.
   */
  const BEFORE_HABITS: [RunConfig, string][] = [
    [longMatch, "1c4cff45"],
    [heavyRock, "3f1d638b"],
  ];

  it.each(BEFORE_HABITS)(
    "plays exactly as before Habits: same seed, same actions, same events (%#)",
    (config, fingerprint) => {
      // MatchStarted has announced Habits since #22; leave them out, so
      // the log reads as it did before.
      const logs = SEEDS.map((seed) =>
        JSON.stringify(
          playRun(config, seed, strategies(seed)).events.map((e) => {
            if (e.type !== "MatchStarted") return e;
            const { habits: _, ...before } = e;
            return before;
          }),
        ),
      );
      expect(fnv1a(logs.join("\n"))).toBe(fingerprint);
    },
  );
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

  it("reach later Authored Opponents, so the properties cover multi-Match Runs", () => {
    const reached = new Set(
      SEEDS.map((seed) => {
        const last = playRun(threeOpponents, seed, strategies(seed)).events.at(
          -1,
        );
        return last?.type === "RunEnded" ? last.opponentIndex : -1;
      }),
    );
    expect(reached).toContain(1);
    expect(reached).toContain(2);
  });
});
