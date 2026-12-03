import { int, seedRng } from "../engine/rng";
import type { Strategy } from "./strategy";

/** Commits a uniformly random Card from the Hand, from its own seeded RNG. */
export function randomStrategy(seed: number): Strategy {
  let rng = seedRng(seed);
  return {
    commit(view) {
      if (view.hand.length === 0)
        throw new Error("randomStrategy: no Card in the Hand to commit");
      const [i, next] = int(rng, view.hand.length);
      rng = next;
      const card = view.hand[i];
      if (!card) throw new Error("randomStrategy: index out of range");
      return { type: "commit", side: view.side, cardId: card.id };
    },
  };
}
