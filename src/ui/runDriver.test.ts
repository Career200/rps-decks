import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GAUNTLET } from "../content/gauntlet";
import {
  applyAction,
  createRun,
  eventsFor,
  legalActions,
  pendingSides,
  privateView,
  type GameEvent,
} from "../engine";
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

// The Gauntlet's Decks have 5 Cards and Hands hold 3, so the refill after
// Round 3 starts a Cycle on both Sides, and Rounds 1 and 2 start none.
describe("playing a step back", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows the Opponent's commit before the player acts", () => {
    const c = createRunController(GAUNTLET, 7);
    const run = c.get();
    expect(isPlaying(run)).toBe(false);
    expect(canAct(run)).toBe(true);
    expect(run.shown.sides.opponent.committed).toBe(true);
    expect(run.shown).toEqual(privateView(run.state, "player"));
  });

  it("plays an ordinary Round straight through, up to the Opponent's next commit", () => {
    const c = createRunController(GAUNTLET, 7);
    commitFirst(c);

    const run = c.get();
    expect(run.countdown).toBeNull();
    expect(canAct(run)).toBe(true);
    expect(count(run.playerEvents, "RoundRevealed")).toBe(1);
    expect(run.shown.sides.opponent.committed).toBe(true);
    expect(run.shown).toEqual(privateView(run.state, "player"));
  });

  it("counts down 3-2-1 after a Round whose refill starts a Cycle, then plays the Cycle", () => {
    const c = createRunController(GAUNTLET, 7);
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

  it("lets the player skip the countdown", () => {
    const c = createRunController(GAUNTLET, 7);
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
    const c = createRunController(GAUNTLET, 7);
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

describe("folding events onto a view", () => {
  it("turns the view before a step into the view after it, for every step of a Run", () => {
    for (const seed of [1, 7, 42, 99]) {
      let { state } = createRun(GAUNTLET, seed);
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
      expect(steps).toBeGreaterThan(10);
    }
  });
});
