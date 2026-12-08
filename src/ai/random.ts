import { int, seedRng } from "../engine";
import type { Strategy } from "./strategy";

/** Commits one of its legal actions, uniformly at random, from its own seeded RNG. */
export function randomStrategy(seed: number): Strategy {
  let rng = seedRng(seed);
  return {
    commit(_view, _events, legal) {
      if (legal.length === 0)
        throw new Error("randomStrategy: no Card it may commit");
      const [i, next] = int(rng, legal.length);
      rng = next;
      const action = legal[i];
      if (!action) throw new Error("randomStrategy: index out of range");
      return action;
    },
  };
}
