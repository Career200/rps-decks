/** Public types of the Run API. Plain objects only: no immer types leak out. */

export type Side = "player" | "opponent";
export const SIDES: readonly Side[] = ["player", "opponent"];

export type Throw = "rock" | "paper" | "scissors";
export const THROWS: readonly Throw[] = ["rock", "paper", "scissors"];

/** A Card as written in config: a Throw with Damage. */
export type CardSpec = { readonly throw: Throw; readonly damage: number };

/** A Card in play. `id` is unique within a Run. */
export type Card = CardSpec & { readonly id: string };

/** Copies of `cards` grouped by Throw, keeping their order within a Throw. */
export const groupByThrow = (cards: readonly Card[]) =>
  Object.fromEntries(
    THROWS.map((t) => [
      t,
      cards.filter((c) => c.throw === t).map((c) => ({ ...c })),
    ]),
  ) as Record<Throw, Card[]>;

/**
 * A public trait of an Authored Opponent that limits which Card it may
 * commit. `highestDamageFirst`: only its highest-Damage Cards in Hand.
 */
export type Habit = "highestDamageFirst";
export const HABITS: readonly Habit[] = ["highestDamageFirst"];

export type AuthoredOpponent = {
  /** Stable across releases: it will key the Opponent's strings (i18n). */
  readonly id: string;
  readonly name: string;
  readonly deck: readonly CardSpec[];
  readonly hp: number;
  /** None by default: the Opponent may commit any Card in its Hand. */
  readonly habits?: readonly Habit[];
};

/** A Gauntlet Run: the Starter Deck against a Lineup of Authored Opponents. */
export type RunConfig = {
  readonly starter: { readonly deck: readonly CardSpec[]; readonly hp: number };
  readonly lineup: readonly AuthoredOpponent[];
  /** How many tied Rounds in a row make a Drawn Match. Default 8. */
  readonly roundCap?: number;
};

export type Action = {
  readonly type: "commit";
  readonly side: Side;
  readonly cardId: string;
};

/** Who may see an event: everyone, or only one Side. */
export type Audience = "public" | { readonly side: Side };

export type RoundOutcome = Side | "tie";

/** The Side that won the Match, or a Drawn Match. */
export type MatchOutcome = Side | "draw";

export type RunResult = "won" | "lost";

/** Where the Run is: playing a Round, or over. */
export type Phase = "round" | "runEnded";

export type GameEvent =
  | {
      readonly type: "MatchStarted";
      readonly audience: "public";
      readonly opponentIndex: number;
      readonly opponentName: string;
      /** Both whole Decks, in Deck order, as Throw and Damage only. */
      readonly decks: Readonly<Record<Side, readonly CardSpec[]>>;
      readonly startingHp: Readonly<Record<Side, number>>;
      /** Both Sides' Habits, public like the Decks. The player has none. */
      readonly habits: Readonly<Record<Side, readonly Habit[]>>;
    }
  | {
      readonly type: "CardsDrawn";
      readonly audience: "public";
      readonly side: Side;
      readonly count: number;
    }
  | {
      readonly type: "CardDrawn";
      readonly audience: { readonly side: Side };
      readonly side: Side;
      readonly card: Card;
    }
  | {
      /** `side`'s Spent pile was shuffled into its Draw pile. */
      readonly type: "CycleStarted";
      readonly audience: "public";
      readonly side: Side;
    }
  | {
      readonly type: "CardCommitted";
      readonly audience: "public";
      readonly side: Side;
    }
  | {
      readonly type: "RoundRevealed";
      readonly audience: "public";
      readonly round: number;
      readonly cards: Readonly<Record<Side, Card>>;
      /** The Side whose Throw won, or a tie. */
      readonly outcome: RoundOutcome;
    }
  | {
      readonly type: "DamageDealt";
      readonly audience: "public";
      /** The Side that took the Damage. */
      readonly side: Side;
      readonly amount: number;
      readonly hp: number;
    }
  | {
      readonly type: "MatchEnded";
      readonly audience: "public";
      readonly outcome: MatchOutcome;
    }
  | {
      readonly type: "RunEnded";
      readonly audience: "public";
      readonly result: RunResult;
      /** 0-based index of the Authored Opponent the Run reached. */
      readonly opponentIndex: number;
      readonly opponentName: string;
    };

export type SidePublicView = {
  /**
   * The whole Deck, in Deck order: it says nothing about the shuffle. Throw
   * and Damage only: no Card ids, so it can't name a Card in the Hand or the
   * Draw pile.
   */
  readonly deck: readonly CardSpec[];
  readonly hp: number;
  readonly startingHp: number;
  /** Public, like the Deck. The player has none. */
  readonly habits: readonly Habit[];
  readonly handCount: number;
  /** How many Cards are left to draw. Never their order. */
  readonly drawPileCount: number;
  /** Played Cards, in play order. Public: every one was revealed. */
  readonly spentPile: readonly Card[];
  /** The same Spent pile grouped by Throw, in play order within a Throw. */
  readonly spentByThrow: Readonly<Record<Throw, readonly Card[]>>;
  readonly committed: boolean;
};

export type PublicView = {
  readonly phase: Phase;
  /** 1-based number of the Round being played in this Match. */
  readonly round: number;
  readonly lineup: {
    /** 0-based index of the current Authored Opponent. */
    readonly position: number;
    readonly length: number;
    readonly opponentName: string;
  };
  readonly sides: Readonly<Record<Side, SidePublicView>>;
};

export type PrivateView = PublicView & {
  readonly side: Side;
  readonly hand: readonly Card[];
  readonly committedCard: Card | null;
};
