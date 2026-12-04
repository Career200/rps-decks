/**
 * The Run API: the engine's one public interface (ADR 0001). Readers never
 * look inside a GameState; they go through a Side's view and filtered events.
 * The Run mode here is the Gauntlet; the Match itself is played by ./match.
 */
import { freeze, produce } from "immer";
import { commit, startMatch, type MatchState, type StepContext } from "./match";
import { seedRng, type Rng } from "./rng";
import {
  SIDES,
  THROWS,
  type Action,
  type Card,
  type CardSpec,
  type GameEvent,
  type PrivateView,
  type PublicView,
  type RunConfig,
  type Side,
  type Throw,
} from "./types";

/** Opaque to readers: use the views. */
export type GameState = {
  readonly rng: Rng;
  readonly config: RunConfig;
  readonly lineupIndex: number;
  readonly match: MatchState;
};

export type StepResult = {
  readonly state: GameState;
  readonly events: readonly GameEvent[];
};

const withIds = (side: Side, deck: readonly CardSpec[]) =>
  deck.map((c, i) => ({
    id: `${side}-${i}`,
    throw: c.throw,
    damage: c.damage,
  }));

export function createRun(config: RunConfig, seed: number): StepResult {
  const opponent = config.lineup[0];
  if (!opponent) throw new Error("createRun: the Lineup is empty");
  const ctx: StepContext = { rng: seedRng(seed), events: [] };
  const decks = {
    player: withIds("player", config.starter.deck),
    opponent: withIds("opponent", opponent.deck),
  };
  ctx.events.push({
    type: "MatchStarted",
    audience: "public",
    opponentIndex: 0,
    opponentName: opponent.name,
    decks: {
      player: decks.player.map((c) => ({ ...c })),
      opponent: decks.opponent.map((c) => ({ ...c })),
    },
    startingHp: { player: config.starter.hp, opponent: opponent.hp },
  });
  const match = startMatch(ctx, {
    player: { deck: decks.player, hp: config.starter.hp },
    opponent: { deck: decks.opponent, hp: opponent.hp },
  });
  // Keep our own copy: freezing the state must not freeze the caller's config.
  const state: GameState = {
    rng: ctx.rng,
    config: structuredClone(config),
    lineupIndex: 0,
    match,
  };
  return { state: freeze(state, true), events: freeze(ctx.events, true) };
}

export class IllegalActionError extends Error {
  override name = "IllegalActionError";
}

/**
 * The Sides that must act before the game can move on. A Round needs both
 * Sides, so once either has nothing to commit, nobody is pending.
 */
export function pendingSides(state: GameState): Side[] {
  const { sides } = state.match;
  const roundPlayable = SIDES.every(
    (side) => sides[side].committed !== null || sides[side].hand.length > 0,
  );
  if (!roundPlayable) return [];
  return SIDES.filter((side) => sides[side].committed === null);
}

/** Every action `side` may take now; empty when it is not pending. */
export function legalActions(state: GameState, side: Side): Action[] {
  if (!pendingSides(state).includes(side)) return [];
  return state.match.sides[side].hand.map((c) => ({
    type: "commit",
    side,
    cardId: c.id,
  }));
}

/** Applies a legal action. Throws IllegalActionError on any other. */
export function applyAction(state: GameState, action: Action): StepResult {
  const legal = legalActions(state, action.side).some(
    (a) => a.type === action.type && a.cardId === action.cardId,
  );
  if (!legal)
    throw new IllegalActionError(
      `${action.side} may not ${action.type} ${action.cardId}`,
    );
  const events: GameEvent[] = [];
  const next = produce(state, (draft) => {
    const ctx: StepContext = { rng: draft.rng, events };
    commit(ctx, draft.match, action.side, action.cardId);
    draft.rng = ctx.rng;
  });
  return { state: next, events: freeze(events, true) };
}

/** The events `side` may see: public ones and its own private ones. */
export function eventsFor(
  events: readonly GameEvent[],
  side: Side,
): GameEvent[] {
  return events.filter(
    (e) => e.audience === "public" || e.audience.side === side,
  );
}

/** Copies of `cards` grouped by Throw, keeping their order within a Throw. */
const byThrow = (cards: readonly Card[]) =>
  Object.fromEntries(
    THROWS.map((t) => [
      t,
      cards.filter((c) => c.throw === t).map((c) => ({ ...c })),
    ]),
  ) as Record<Throw, Card[]>;

export function publicView(state: GameState): PublicView {
  const { match } = state;
  const sides = {} as Record<Side, PublicView["sides"][Side]>;
  for (const side of SIDES) {
    const s = match.sides[side];
    sides[side] = {
      deck: s.deck.map((c) => ({ ...c })),
      hp: s.hp,
      startingHp: s.startingHp,
      handCount: s.hand.length,
      drawPileCount: s.drawPile.length,
      spentPile: s.spentPile.map((c) => ({ ...c })),
      spentByThrow: byThrow(s.spentPile),
      committed: s.committed !== null,
    };
  }
  return {
    phase: "round",
    round: match.round,
    lineup: {
      position: state.lineupIndex,
      length: state.config.lineup.length,
      opponentName: state.config.lineup[state.lineupIndex]?.name ?? "",
    },
    sides,
  };
}

export function privateView(state: GameState, side: Side): PrivateView {
  const s = state.match.sides[side];
  return {
    ...publicView(state),
    side,
    hand: [...s.hand],
    committedCard: s.committed,
  };
}
