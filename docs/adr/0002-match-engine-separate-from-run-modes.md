---
status: accepted
---

# The Match engine is separate from Run modes

The Match engine plays one Match and nothing else. It takes two Decks and a config for each Side (starting HP and the like), and reports the result: which Side won, or a Drawn Match. Run modes such as the Gauntlet sit on top. A Run mode decides where Decks and HP come from, what happens between Matches (Rewards), what a result means (in the Gauntlet a Drawn Match is a loss), and when the Run ends. By default every Match starts fresh. Configs can override those defaults, which also lets tests set up a Match directly.

We chose this because prototype 0001 (`docs/prototypes/0001-gameloop.md`) showed that the authored-Opponent Gauntlet and the Shared-row Draft want different things around the same Round rules. Composable Run modes are still being worked out (`docs/run-modes.md`). plan-v1 had a single Run with the Draft built in, which would have meant rewriting the Match code to add the Gauntlet. Keeping the Match engine ignorant of modes lets new Run modes, a Draft phase or cross-Match carry-over arrive without touching it.

## Consequences

- Tests still go through the one Run-level API from ADR 0001 (`createRun`, `applyAction`, views, events). A one-Opponent Gauntlet with fixed Decks is how a test sets up a single Match. The Match engine is a module boundary, not a second test seam.
- Anything that outlives a Match, such as HP or piles carried into the next one, belongs to the Run mode, never to the Match engine.
