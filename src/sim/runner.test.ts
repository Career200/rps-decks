import { describe, expect, it } from "vitest";
import { randomStrategy } from "../ai/random";
import { GAUNTLET } from "../content/gauntlet";
import type { Strategy } from "../ai/strategy";
import {
  eventsFor,
  publicView,
  SIDES,
  type GameEvent,
  type PrivateView,
  type Side,
} from "../engine";
import { playRun } from "./runner";

describe("playRun", () => {
  it("plays a Run to its end and returns the final state and every event", () => {
    const { state, events } = playRun(GAUNTLET, 1, {
      player: randomStrategy(10),
      opponent: randomStrategy(20),
    });

    expect(publicView(state).phase).toBe("runEnded");
    expect(events[0]?.type).toBe("MatchStarted");
    expect(events.at(-1)?.type).toBe("RunEnded");
    expect(events.filter((e) => e.type === "RunEnded")).toHaveLength(1);
    // One Match per Authored Opponent reached.
    const runEnded = events.at(-1);
    const reached =
      runEnded?.type === "RunEnded" ? runEnded.opponentIndex + 1 : 0;
    expect(events.filter((e) => e.type === "MatchStarted")).toHaveLength(
      reached,
    );
    expect(events.filter((e) => e.type === "MatchEnded")).toHaveLength(reached);
  });

  it("hands each Strategy only its own PrivateView and the events filtered for it", () => {
    const calls: Record<Side, { view: PrivateView; events: GameEvent[] }[]> = {
      player: [],
      opponent: [],
    };
    const recording = (side: Side, inner: Strategy): Strategy => ({
      commit(view, events, legal) {
        calls[side].push({ view, events: [...events] });
        return inner.commit(view, events, legal);
      },
    });

    const { events } = playRun(GAUNTLET, 3, {
      player: recording("player", randomStrategy(1)),
      opponent: recording("opponent", randomStrategy(2)),
    });

    for (const side of SIDES) {
      const other = side === "player" ? "opponent" : "player";
      const filtered = eventsFor(events, side);
      expect(calls[side].length).toBeGreaterThan(0);
      for (const call of calls[side]) {
        expect(call.view.side).toBe(side);
        expect(call.events).toEqual(filtered.slice(0, call.events.length));
        expect(
          call.events.some(
            (e) => e.audience !== "public" && e.audience.side === other,
          ),
        ).toBe(false);
      }
    }
  });

  it("rejects a Strategy that acts for the other Side", () => {
    const impostor: Strategy = {
      commit: (view) => ({
        type: "commit",
        side: view.side === "player" ? "opponent" : "player",
        cardId: "opponent-0",
      }),
    };

    expect(() =>
      playRun(GAUNTLET, 1, { player: impostor, opponent: randomStrategy(2) }),
    ).toThrow(/player's Strategy chose opponent commit opponent-0/);
  });
});
