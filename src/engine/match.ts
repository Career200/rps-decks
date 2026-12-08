/**
 * The Match engine (ADR 0002): plays one Match between two Sides and knows
 * nothing about Run modes. Internal to the engine; tests go through the Run
 * API. Functions mutate the state they are given, so the Run API calls them
 * on an immer draft.
 */
import { shuffle, type Rng } from "./rng";
import {
  SIDES,
  type Card,
  type GameEvent,
  type Habit,
  type MatchOutcome,
  type RoundOutcome,
  type Side,
  type Throw,
} from "./types";

export type MatchSideSetup = {
  deck: readonly Card[];
  hp: number;
  /**
   * Per-Side Match config, like starting HP: the Run mode sets them (the
   * Gauntlet, from an Authored Opponent) and the Match enforces them.
   */
  habits: readonly Habit[];
};

export type MatchSideState = {
  /** The whole Deck, in Deck order. Public: both Decks are open. */
  deck: Card[];
  hp: number;
  startingHp: number;
  /** Public: they limit which Cards this Side may commit. */
  habits: Habit[];
  drawPile: Card[];
  hand: Card[];
  /** Played Cards, in play order. */
  spentPile: Card[];
  committed: Card | null;
};

export type MatchState = {
  /** 1-based number of the Round being played. */
  round: number;
  /** How many tied Rounds in a row make a Drawn Match. */
  roundCap: number;
  /** Tied Rounds in a row so far; a Round that isn't a tie resets it. */
  tiesInARow: number;
  sides: Record<Side, MatchSideState>;
  /** Set once the Match has ended. */
  outcome: MatchOutcome | null;
};

/** Mutable context threaded through a step: the RNG and the events emitted. */
export type StepContext = { rng: Rng; events: GameEvent[] };

/**
 * A plain copy of a Card for an event. Events outlive the step, so they must
 * never hold a reference into the (possibly drafted) state.
 */
const snap = (c: Card): Card => ({
  id: c.id,
  throw: c.throw,
  damage: c.damage,
});

const HAND_SIZE = 3;

export function startMatch(
  ctx: StepContext,
  setup: Record<Side, MatchSideSetup>,
  roundCap: number,
): MatchState {
  const sides = {} as Record<Side, MatchSideState>;
  for (const side of SIDES) {
    const { deck, hp, habits } = setup[side];
    const [drawPile, rng] = shuffle(ctx.rng, deck);
    ctx.rng = rng;
    sides[side] = {
      deck: deck.map(snap),
      hp,
      startingHp: hp,
      habits: [...habits],
      drawPile,
      hand: [],
      spentPile: [],
      committed: null,
    };
  }
  const match: MatchState = {
    round: 1,
    roundCap,
    tiesInARow: 0,
    sides,
    outcome: null,
  };
  for (const side of SIDES) draw(ctx, match, side, HAND_SIZE);
  return match;
}

/**
 * Draws `n` Cards into `side`'s Hand. If the Draw pile runs out partway, draws
 * what's left, shuffles the Spent pile in (a public Cycle) and draws the rest.
 */
function draw(ctx: StepContext, match: MatchState, side: Side, n: number) {
  const s = match.sides[side];
  const beforeCycle = Math.min(n, s.drawPile.length);
  takeTop(ctx, match, side, beforeCycle);
  if (beforeCycle === n || s.spentPile.length === 0) return;
  const [drawPile, rng] = shuffle(ctx.rng, s.spentPile);
  ctx.rng = rng;
  s.drawPile = drawPile;
  s.spentPile = [];
  ctx.events.push({ type: "CycleStarted", audience: "public", side });
  takeTop(ctx, match, side, Math.min(n - beforeCycle, s.drawPile.length));
}

/** Moves the top `n` Cards of the Draw pile into the Hand. */
function takeTop(ctx: StepContext, match: MatchState, side: Side, n: number) {
  if (n === 0) return;
  const s = match.sides[side];
  const drawn = s.drawPile.splice(0, n);
  s.hand.push(...drawn);
  for (const card of drawn)
    ctx.events.push({
      type: "CardDrawn",
      audience: { side },
      side,
      card: snap(card),
    });
  ctx.events.push({
    type: "CardsDrawn",
    audience: "public",
    side,
    count: drawn.length,
  });
}

/** Draws `side`'s Hand back up to Hand size. */
function refill(ctx: StepContext, match: MatchState, side: Side) {
  const missing = HAND_SIZE - match.sides[side].hand.length;
  if (missing > 0) draw(ctx, match, side, missing);
}

/**
 * The Cards in `side`'s Hand it may commit, in Hand order: the whole Hand,
 * narrowed by each of its Habits. Says nothing about whose turn it is.
 */
export function committableCards(match: MatchState, side: Side): Card[] {
  const s = match.sides[side];
  let cards = s.hand;
  for (const habit of s.habits) cards = NARROW_BY_HABIT[habit](cards);
  return cards;
}

const NARROW_BY_HABIT: Record<Habit, (hand: Card[]) => Card[]> = {
  highestDamageFirst(hand) {
    const top = Math.max(...hand.map((c) => c.damage));
    return hand.filter((c) => c.damage === top);
  },
};

/** Moves a Card from `side`'s Hand into its commit. Throws if it isn't there. */
export function commit(
  ctx: StepContext,
  match: MatchState,
  side: Side,
  cardId: string,
) {
  const s = match.sides[side];
  const i = s.hand.findIndex((c) => c.id === cardId);
  if (i === -1) throw new Error(`commit: ${cardId} is not in ${side}'s Hand`);
  const [card] = s.hand.splice(i, 1);
  s.committed = card ?? null;
  ctx.events.push({ type: "CardCommitted", audience: "public", side });
  if (SIDES.every((x) => match.sides[x].committed)) {
    reveal(ctx, match);
    endRound(ctx, match);
  }
}

const BEATS: Record<Throw, Throw> = {
  rock: "scissors",
  scissors: "paper",
  paper: "rock",
};

const other = (side: Side): Side => (side === "player" ? "opponent" : "player");

function reveal(ctx: StepContext, match: MatchState) {
  const { player, opponent } = match.sides;
  if (!player.committed || !opponent.committed) return;
  const cards = {
    player: snap(player.committed),
    opponent: snap(opponent.committed),
  };

  let outcome: RoundOutcome = "tie";
  if (BEATS[cards.player.throw] === cards.opponent.throw) outcome = "player";
  else if (BEATS[cards.opponent.throw] === cards.player.throw)
    outcome = "opponent";

  ctx.events.push({
    type: "RoundRevealed",
    audience: "public",
    round: match.round,
    cards,
    outcome,
  });

  match.tiesInARow = outcome === "tie" ? match.tiesInARow + 1 : 0;
  if (outcome !== "tie") {
    const loser = match.sides[other(outcome)];
    const amount = cards[outcome].damage;
    loser.hp -= amount;
    ctx.events.push({
      type: "DamageDealt",
      audience: "public",
      side: other(outcome),
      amount,
      hp: loser.hp,
    });
  }

  player.spentPile.push(player.committed);
  opponent.spentPile.push(opponent.committed);
  player.committed = null;
  opponent.committed = null;
}

/**
 * The end of a Round, after the reveal: ends the Match on a KO or once the
 * Round cap of tied Rounds in a row is reached, otherwise moves on to the next Round and refills both Hands.
 */
function endRound(ctx: StepContext, match: MatchState) {
  const outcome = matchOutcome(match);
  if (outcome) {
    match.outcome = outcome;
    ctx.events.push({ type: "MatchEnded", audience: "public", outcome });
    return;
  }
  match.round += 1;
  for (const side of SIDES) refill(ctx, match, side);
}

/**
 * How the Match ends after this Round, or null if it goes on. A KO always
 * decides it; the Round cap only ever makes a Drawn Match.
 */
function matchOutcome(match: MatchState): MatchOutcome | null {
  const koed = SIDES.filter((side) => match.sides[side].hp <= 0);
  const [loser] = koed;
  if (loser) return koed.length > 1 ? "draw" : other(loser);
  if (match.tiesInARow >= match.roundCap) return "draw";
  return null;
}
