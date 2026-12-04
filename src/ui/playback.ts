/**
 * Event playback (ADR 0003): folds a step's events, one at a time, onto the
 * view from before the step, so the page can show the step as it happens.
 * The driver reloads the real view once a step has played out, so this only
 * has to agree with the engine at that point; a test checks that it does.
 */
import { produce, type Draft } from "immer";
import { THROWS, type Card, type GameEvent, type PrivateView } from "../engine";

export type Playback = {
  readonly view: PrivateView;
  /** The viewer's own commit in this step, which CardCommitted doesn't name. */
  readonly ownCommit: Card | null;
  /** A Round was revealed and its end hasn't shown yet. */
  readonly roundEnding: boolean;
};

export function startPlayback(
  view: PrivateView,
  ownCommit: Card | null,
): Playback {
  return { view, ownCommit, roundEnding: false };
}

const emptyByThrow = () =>
  Object.fromEntries(THROWS.map((t) => [t, []])) as unknown as Draft<
    PrivateView["sides"]["player"]["spentByThrow"]
  >;

export function playEvent(p: Playback, e: GameEvent): Playback {
  let roundEnding = p.roundEnding;
  // The engine names no event for "Round += 1": the next Round shows with
  // the first draw or Cycle of the refill after a reveal.
  const nextRound = (d: Draft<PrivateView>) => {
    if (!roundEnding) return;
    d.round += 1;
    roundEnding = false;
  };
  const view = produce(p.view, (d) => {
    switch (e.type) {
      case "MatchStarted":
        d.phase = "round";
        d.round = 1;
        d.hand = [];
        d.committedCard = null;
        d.lineup.position = e.opponentIndex;
        d.lineup.opponentName = e.opponentName;
        for (const side of ["player", "opponent"] as const) {
          const s = d.sides[side];
          s.deck = [...e.decks[side]];
          s.hp = e.startingHp[side];
          s.startingHp = e.startingHp[side];
          s.handCount = 0;
          s.drawPileCount = e.decks[side].length;
          s.spentPile = [];
          s.spentByThrow = emptyByThrow();
          s.committed = false;
        }
        break;
      case "CardDrawn":
        if (e.side === d.side) d.hand.push(e.card);
        break;
      case "CardsDrawn": {
        nextRound(d);
        const s = d.sides[e.side];
        s.drawPileCount -= e.count;
        s.handCount += e.count;
        break;
      }
      case "CycleStarted": {
        nextRound(d);
        const s = d.sides[e.side];
        s.drawPileCount += s.spentPile.length;
        s.spentPile = [];
        s.spentByThrow = emptyByThrow();
        break;
      }
      case "CardCommitted": {
        const s = d.sides[e.side];
        s.committed = true;
        s.handCount -= 1;
        if (e.side === d.side && p.ownCommit) {
          const id = p.ownCommit.id;
          d.hand = d.hand.filter((c) => c.id !== id);
          d.committedCard = p.ownCommit;
        }
        break;
      }
      case "RoundRevealed":
        for (const side of ["player", "opponent"] as const) {
          const s = d.sides[side];
          const card = e.cards[side];
          s.committed = false;
          s.spentPile.push(card);
          s.spentByThrow[card.throw].push(card);
        }
        d.committedCard = null;
        roundEnding = true;
        break;
      case "DamageDealt":
        d.sides[e.side].hp = e.hp;
        break;
      case "MatchEnded":
        roundEnding = false;
        break;
      case "RunEnded":
        d.phase = "runEnded";
        break;
    }
  });
  return { view, ownCommit: p.ownCommit, roundEnding };
}
