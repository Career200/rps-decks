/**
 * The Run API: the engine's one public interface (ADR 0001). Readers never
 * look inside a GameState; they go through a Side's view and filtered events.
 * The Run mode here is the Gauntlet; the Match itself is played by ./match.
 */
import { castDraft, freeze, produce, type Draft } from "immer";
import {
  commit,
  committableCards,
  startMatch,
  type MatchState,
  type StepContext,
} from "./match";
import { seedRng, type Rng } from "./rng";
import {
  groupByThrow,
  SIDES,
  type Action,
  type CardSpec,
  type GameEvent,
  type MatchOutcome,
  type Phase,
  type PrivateView,
  type PublicView,
  type RunConfig,
  type RunResult,
  type Side,
} from "./types";

/** Opaque to readers: use the views. */
export type GameState = {
  readonly rng: Rng;
  readonly config: RunConfig;
  readonly lineupIndex: number;
  readonly match: MatchState;
  readonly phase: Phase;
};

export type StepResult = {
  readonly state: GameState;
  readonly events: readonly GameEvent[];
};

/** A Card as Throw and Damage only, for the public Deck: no id. */
const specOf = (c: CardSpec): CardSpec => ({
  throw: c.throw,
  damage: c.damage,
});

const withIds = (side: Side, deck: readonly CardSpec[]) =>
  deck.map((c, i) => ({
    id: `${side}-${i}`,
    throw: c.throw,
    damage: c.damage,
  }));

const DEFAULT_ROUND_CAP = 8;

export function createRun(config: RunConfig, seed: number): StepResult {
  if (config.lineup.length === 0)
    throw new Error("createRun: the Lineup is empty");
  const roundCap = config.roundCap ?? DEFAULT_ROUND_CAP;
  if (!Number.isInteger(roundCap) || roundCap < 1)
    throw new Error(
      `createRun: the Round cap must be a whole number of at least 1, not ${roundCap}`,
    );
  const ctx: StepContext = { rng: seedRng(seed), events: [] };
  const match = startNextMatch(ctx, config, 0, roundCap);
  // Keep our own copy: freezing the state must not freeze the caller's config.
  const state: GameState = {
    rng: ctx.rng,
    config: structuredClone(config),
    lineupIndex: 0,
    match,
    phase: "round",
  };
  return { state: freeze(state, true), events: freeze(ctx.events, true) };
}

/**
 * Announces and starts a fresh Match against the Authored Opponent at
 * `index` in the Lineup: full HP, a shuffled Deck and empty piles.
 */
function startNextMatch(
  ctx: StepContext,
  config: RunConfig,
  index: number,
  roundCap: number,
): MatchState {
  const opponent = config.lineup[index];
  if (!opponent) throw new Error(`startNextMatch: no Lineup entry at ${index}`);
  const decks = {
    player: withIds("player", config.starter.deck),
    opponent: withIds("opponent", opponent.deck),
  };
  const habits = { player: [], opponent: [...(opponent.habits ?? [])] };
  ctx.events.push({
    type: "MatchStarted",
    audience: "public",
    opponentIndex: index,
    opponentName: opponent.name,
    decks: {
      player: decks.player.map(specOf),
      opponent: decks.opponent.map(specOf),
    },
    startingHp: { player: config.starter.hp, opponent: opponent.hp },
    habits,
  });
  return startMatch(
    ctx,
    {
      player: { deck: decks.player, hp: config.starter.hp, habits: [] },
      opponent: {
        deck: decks.opponent,
        hp: opponent.hp,
        habits: habits.opponent,
      },
    },
    roundCap,
  );
}

export class IllegalActionError extends Error {
  override name = "IllegalActionError";
}

/**
 * The Sides that must act before the game can move on. Nobody, once the Run
 * has ended. A Round needs both Sides, so once either has nothing to commit,
 * nobody is pending either.
 */
export function pendingSides(state: GameState): Side[] {
  if (state.phase === "runEnded") return [];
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
  return committableCards(state.match, side).map((c) => ({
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
    if (draft.match.outcome) endMatch(ctx, draft, draft.match.outcome);
    draft.rng = ctx.rng;
  });
  return { state: next, events: freeze(events, true) };
}

/**
 * What a Match's result means in the Gauntlet. A win moves on to the next
 * Authored Opponent; a loss or a Drawn Match ends the Run as lost, and a win
 * over the last Authored Opponent ends it as won.
 */
function endMatch(
  ctx: StepContext,
  state: Draft<GameState>,
  outcome: MatchOutcome,
) {
  const next = state.lineupIndex + 1;
  if (outcome === "player" && next < state.config.lineup.length) {
    state.match = castDraft(
      startNextMatch(ctx, state.config, next, state.match.roundCap),
    );
    state.lineupIndex = next;
    return;
  }
  const opponent = state.config.lineup[state.lineupIndex];
  if (!opponent)
    throw new Error(`endMatch: no Lineup entry at ${state.lineupIndex}`);
  const result: RunResult = outcome === "player" ? "won" : "lost";
  state.phase = "runEnded";
  ctx.events.push({
    type: "RunEnded",
    audience: "public",
    result,
    opponentIndex: state.lineupIndex,
    opponentName: opponent.name,
  });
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

export function publicView(state: GameState): PublicView {
  const { match } = state;
  const sides = {} as Record<Side, PublicView["sides"][Side]>;
  for (const side of SIDES) {
    const s = match.sides[side];
    sides[side] = {
      deck: s.deck.map(specOf),
      hp: s.hp,
      startingHp: s.startingHp,
      habits: [...s.habits],
      handCount: s.hand.length,
      drawPileCount: s.drawPile.length,
      spentPile: s.spentPile.map((c) => ({ ...c })),
      spentByThrow: groupByThrow(s.spentPile),
      committed: s.committed !== null,
    };
  }
  return {
    phase: state.phase,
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
