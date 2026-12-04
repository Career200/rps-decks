---
status: folded-in
prototype: three layout variants of the page behind ?variant= and a dev-only switcher bar; thrown away afterwards
date: 2026-12-04
---

# 0002: Played Cards on the middle field

## Question

Should the Spent pile leave the Side zones, so that every played Card stays visible on the middle field until that Side's Cycle clears it?

## Prototype

- Three variants of the real page (React, on the existing route), switched with `?variant=` or a floating bottom bar (←/→). It used the engine's views and events as they were, with no engine change, no tests and no polish. The code lived on a local branch and is not kept.
- **Scope:** the middle field and the zones during a Match. It used the real Gauntlet content (Starter Deck against Pebble Kid).
- **Left out:** any pause after a reveal, animation, and the end-of-Match and Run-end screens, which were unchanged.

The variants:

- **A, Current:** the #20 layout as it was. Each zone strip read Draw pile | Hand | Spent pile, with the Spent pile as small dimmed Cards. The middle had a clash (last Round face up, this Round with the Opponent's commit face down) and a compact Round history strip.
- **B, Pile rows:** no Spent pile in the zones. The middle showed two rows of full-size played Cards in play order (each Side's Spent pile), the Opponent's near its zone and the player's near theirs. Each row ended in this Round's commit, and one line gave the last Round's result.
- **C, Round columns:** no Spent pile in the zones. The middle was a line of Round columns: the Opponent's Card on top, the player's below, the outcome as a small marker between. A Side's Cycle emptied its Cards in the earlier columns, leaving empty slots, and left the other Side's alone. The last column was this Round, with the Opponent's commit face down.

## Rules as run

The rules of the current plan (issue #15), unchanged: 5-Card Decks, a Hand of 3 refilled after every Round, and a Cycle when a draw can't be met. Damage 1 on every Card.

## Diff against the plan

|                   | Plan (#20 as it was)             | Prototype (variant C)                      |
| ----------------- | -------------------------------- | ------------------------------------------ |
| Spent pile        | in each zone, small dimmed Cards | on the middle field, as Round columns      |
| Round history     | a separate compact strip         | the columns are the history                |
| After a Cycle     | the Spent pile empties           | that Side's earlier Cards leave the field  |
| The current Round | a clash beside the history       | the last column, with the commit face down |

## Findings

**Felt good**

- Variant C won. One line of Round columns merges the history and the Spent pile: what each Side played, Round by Round, in one place. The Opponent on top and the player below reads like two players at one table.

**Felt off**

- In B and C, the Round that triggers a Cycle disappears at once. The Cycle happens in the refill straight after the reveal, so the Card just played goes to the Spent pile and is shuffled back in the same step. Right after a Cycle Round, B's rows are empty and C's earlier columns are blank.
- C's empty slots lose what was played before a Cycle. Only the outcome markers were left.
- With 5-Card Decks and a Hand of 3, a Cycle comes after every third Round and shuffles the Card just played straight back in. So the Spent pile never holds more than 2 Cards when the player looks at it. B's rows stayed short, and most of C was empty slots.

**Unmeasured**

- Whether counting stays interesting when the Spent pile is that small.

## Lessons

1. **Variant C, with changes** (decided by the user). The zones lose the Spent pile, and the separate Round history strip goes. Sure. After a second pass, the field reads newest first, from left to right:
   - the current Round's pair (the Opponent's commit face down, "Your pick"), fixed on the left;
   - a divider line for the current Cycle;
   - the Rounds of the Cycle in progress, newest first, in full colour: these are the Spent piles;
   - the earlier Cycles, each in a box, newest first, with their Cards faded as ghosts.

   Everything right of the divider scrolls sideways. A first pass had the field oldest first, with a divider in each Side's row; the second pass replaced it.

2. **A box per Cycle is shared by both Sides**, around both Cards of each Round, because both Sides cycle in the same Round while both Decks have 5 Cards. Once Deck sizes differ, the Sides cycle apart and **this layout will be revisited**.
3. **A countdown before a Cycle** (decided by the user): ordinary Rounds play straight through. When a Round's step starts a Cycle on either Side, a 3-2-1 countdown shows after the reveal, so the Round that triggers the Cycle is seen. Then the Cycle and refill play out by themselves; a click or a key skips the countdown. It replaces a first pass that held after every Round until the player clicked. Built in the page as event playback, with no engine change (ADR 0003). Sure.

## Open questions

- Deck size and the refill rule: with 5 Cards and a Hand of 3, the Spent pile is tiny, and counting may not stay interesting. This is a game-design question for the simulator or a later playtest, not a layout one.
- Whether the ghosts carry enough of the count once Matches run long. A playtest of the folded-in layout can answer this.

## Feeds into

- Issue #20 (counting information): its page acceptance criterion.
- ADR 0003 (pacing and presentation live in the driver).
- Issue #15, Out of Scope: "Alternative Hand refill rules", now an open question with evidence behind it.
