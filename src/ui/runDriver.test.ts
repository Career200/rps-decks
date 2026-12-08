import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  applyAction,
  createRun,
  eventsFor,
  legalActions,
  pendingSides,
  privateView,
  type GameEvent,
  type RunConfig,
} from "../engine";
import { card, fiveCards } from "../engine/testing";
import { GAUNTLET } from "../content/gauntlet";
import { playEvent, startPlayback } from "./playback";
import { canAct, createRunController, isPlaying } from "./runDriver";

type Controller = ReturnType<typeof createRunController>;

/** Commits the first Card in the player's shown Hand. */
function commitFirst(c: Controller) {
  const card = c.get().shown.hand[0];
  if (!card) throw new Error("empty Hand");
  c.act({ type: "commit", side: "player", cardId: card.id });
}

const count = (events: readonly GameEvent[], t: GameEvent["type"]) =>
  events.filter((e) => e.type === t).length;

// Both Decks have 5 Cards and Hands hold 3, so the refill after Round 3
// starts a Cycle on both Sides, and Rounds 1 and 2 start none.
const FIVE_CARDS: RunConfig = {
  starter: { deck: fiveCards.playerDeck, hp: 10 },
  lineup: [
    { id: "a", name: "A", deck: fiveCards.opponentDeck, hp: 10 },
    { id: "b", name: "B", deck: fiveCards.opponentDeck, hp: 10 },
  ],
};

/** Two 1-HP Rock-only Opponents and a player who holds only Paper. */
const QUICK_WINS: RunConfig = {
  starter: { deck: [card("paper"), card("paper"), card("paper")], hp: 10 },
  lineup: [
    { id: "a", name: "A", deck: [card("rock")], hp: 1 },
    {
      id: "b",
      name: "B",
      deck: [card("rock", 2)],
      hp: 1,
      habits: ["highestDamageFirst"],
    },
  ],
};

describe("playing a step back", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows the Opponent's commit before the player acts", () => {
    const c = createRunController(FIVE_CARDS, 7);
    const run = c.get();
    expect(isPlaying(run)).toBe(false);
    expect(canAct(run)).toBe(true);
    expect(run.shown.sides.opponent.committed).toBe(true);
    expect(run.shown).toEqual(privateView(run.state, "player"));
  });

  it("plays an ordinary Round straight through, up to the Opponent's next commit", () => {
    const c = createRunController(FIVE_CARDS, 7);
    commitFirst(c);

    const run = c.get();
    expect(run.countdown).toBeNull();
    expect(canAct(run)).toBe(true);
    expect(count(run.playerEvents, "RoundRevealed")).toBe(1);
    expect(run.shown.sides.opponent.committed).toBe(true);
    expect(run.shown).toEqual(privateView(run.state, "player"));
  });

  it("counts down 3-2-1 after a Round whose refill starts a Cycle, then plays the Cycle", () => {
    const c = createRunController(FIVE_CARDS, 7);
    commitFirst(c);
    commitFirst(c);
    commitFirst(c);

    const seen = [c.get().countdown];
    expect(canAct(c.get())).toBe(false);
    expect(count(c.get().playerEvents, "RoundRevealed")).toBe(3);
    expect(count(c.get().playerEvents, "CycleStarted")).toBe(0);
    for (let i = 0; i < 3; i++) {
      vi.advanceTimersByTime(1000);
      seen.push(c.get().countdown);
    }

    expect(seen).toEqual([3, 2, 1, null]);
    expect(count(c.get().playerEvents, "CycleStarted")).toBe(2);
    expect(canAct(c.get())).toBe(true);
    expect(c.get().shown).toEqual(privateView(c.get().state, "player"));
  });

  it("doesn't count down when each Cycle shuffles back a single Card", () => {
    // The Opponent's whole Deck fits in its Hand, so every refill Cycles its
    // one Spent Card straight back: there is nothing to count.
    const c = createRunController(
      {
        starter: { deck: fiveCards.playerDeck, hp: 10 },
        lineup: [
          {
            id: "a",
            name: "A",
            deck: [card("rock"), card("rock"), card("scissors")],
            hp: 10,
          },
        ],
      },
      7,
    );
    commitFirst(c);
    commitFirst(c);

    expect(count(c.get().playerEvents, "CycleStarted")).toBe(2);
    expect(c.get().countdown).toBeNull();
    expect(canAct(c.get())).toBe(true);
  });

  it("lets the player skip the countdown", () => {
    const c = createRunController(FIVE_CARDS, 7);
    commitFirst(c);
    commitFirst(c);
    commitFirst(c);
    expect(c.get().countdown).toBe(3);

    c.skip();

    expect(c.get().countdown).toBeNull();
    expect(count(c.get().playerEvents, "CycleStarted")).toBe(2);
    expect(canAct(c.get())).toBe(true);
    vi.advanceTimersByTime(5000);
    expect(c.get().countdown).toBeNull();
  });

  it("tells subscribers about every change", () => {
    const c = createRunController(FIVE_CARDS, 7);
    const listener = vi.fn();
    c.subscribe(listener);
    commitFirst(c);
    commitFirst(c);
    commitFirst(c);
    vi.advanceTimersByTime(3000);

    // Three commits, then the countdown's 2, 1 and the end of it.
    expect(listener).toHaveBeenCalledTimes(6);
  });
});

describe("the end of a Match", () => {
  it("waits on the end of a won Match until the player continues, then shows the next Opponent", () => {
    const c = createRunController(QUICK_WINS, 1);
    commitFirst(c);

    const paused = c.get();
    expect(paused.atMatchEnd).toBe(true);
    expect(isPlaying(paused)).toBe(true);
    expect(canAct(paused)).toBe(false);
    expect(paused.playerEvents.at(-1)?.type).toBe("MatchEnded");
    expect(paused.shown.lineup.position).toBe(0);
    c.skip(); // a countdown's skip doesn't move past a Match's end
    expect(c.get().atMatchEnd).toBe(true);

    c.continueRun();

    const next = c.get();
    expect(next.atMatchEnd).toBe(false);
    expect(canAct(next)).toBe(true);
    expect(next.shown).toEqual(privateView(next.state, "player"));
    expect(next.shown.lineup.position).toBe(1);
    expect(next.shown.sides.opponent.habits).toEqual(["highestDamageFirst"]);
  });

  it("waits on the end of the last Match too, before the Run's end", () => {
    const c = createRunController(QUICK_WINS, 1);
    commitFirst(c);
    c.continueRun();
    commitFirst(c);

    expect(c.get().atMatchEnd).toBe(true);
    expect(count(c.get().playerEvents, "RunEnded")).toBe(0);
    c.continueRun();
    expect(c.get().atMatchEnd).toBe(false);
    expect(count(c.get().playerEvents, "RunEnded")).toBe(1);
    expect(c.get().shown.phase).toBe("runEnded");
  });
});

describe("folding events onto a view", () => {
  it("turns the view before a step into the view after it, for every step of a Run", () => {
    for (const [config, seed] of [
      [FIVE_CARDS, 1],
      [FIVE_CARDS, 7],
      [QUICK_WINS, 1],
      [GAUNTLET, 42],
      [GAUNTLET, 99],
    ] as const) {
      let { state } = createRun(config, seed);
      let steps = 0;
      for (;;) {
        const [side] = pendingSides(state);
        if (!side) break;
        const [action] = legalActions(state, side);
        if (!action) break;
        const before = privateView(state, "player");
        const ownCommit =
          side === "player"
            ? (before.hand.find((c) => c.id === action.cardId) ?? null)
            : null;
        const step = applyAction(state, action);
        state = step.state;
        steps++;

        let shown = startPlayback(before, ownCommit);
        for (const e of eventsFor(step.events, "player"))
          shown = playEvent(shown, e);
        expect(shown.view).toEqual(privateView(state, "player"));
      }
      expect(steps).toBeGreaterThan(3);
    }
  });
});
