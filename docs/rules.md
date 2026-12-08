---
status: brief, to brainstorm
---

# Rules on Cards

Brief: work out how Rules (`GLOSSARY.md`: extra behaviour printed on a Card that modifies the basic Throw comparison or its outcome) fit into the Match engine. Decide how a Rule is written down, when it acts during a Round, and what it may change, so that new Rules are added as content rather than as new engine code. The result gets its own ADR. Rules come after the base Gauntlet (spec #15, Plain Cards only).

How a Match plays today: `docs/flow/match.md`.

## What already carries over (as of 2026-12-04)

- `draw(Side, n)` takes any n and already handles the Cycle and the private and public events, so a Rule that draws Cards can call it as it is. Once a Rule draws more than one Card, the "Cycle partway through a draw" branch becomes reachable; a refill alone never reaches it.
- The refill only tops the Hand up (`max(0, 3 − Hand size)`), so a Hand made bigger by a Rule refills by nothing rather than breaking.
- Every step already threads the RNG and the event list, so a Rule that shuffles stays deterministic, and its events can go to both Sides or to one (ADR 0001).
- The Run API already has `pendingSides`, `legalActions` and an `Action` type, so a Rule that asks a Side to choose fits its shape.

## Seeds (raised 2026-12-04, unsorted)

- **Rules as data or as code**: a Rule as plain data (for example "when this Card wins: draw 1"), interpreted by the Match engine from a small fixed vocabulary, keeps Cards plain and serialisable (ADR 0001) and lets the simulator and the Pool reason about them. The cost is that the vocabulary limits what a Rule can say; anything outside it needs engine code.
- **When a Rule acts**: `reveal` is one fixed sequence today (compare, Damage, Spent pile, refill). Candidate timing points: right after the reveal (may change the outcome), on winning, losing or tying the Round, after Damage, after the Cards go to the Spent pile, on drawing. Pick a small set, name them, and record their order in `docs/flow/match.md`.
- **Which Cards' Rules act**: only the two revealed Cards, or also Cards in the Hand, Spent pile or Deck (always-on Rules)?
- **Order when both Sides' Rules act at once**: Sides in a fixed order (draws are player first today), or resolved as one simultaneous step? It doesn't matter for counting, but it does once Rules interact.
- **Draw timing and the Cycle**: a Rule that draws before the played Cards reach the Spent pile can start a Cycle that leaves them out of the shuffle; one that draws after can bring a just-played Card straight back. The timing point decides this, so it must be chosen, not left to each Rule.
- **Hand size**: is 3 a limit or only the refill target? With drawing Rules a Hand can grow past 3; with Rules that move Cards out of the Hand, "a Hand holds fewer than 3 Cards only when the whole Deck has fewer than 3" (`docs/flow/match.md`) stops being true.
- **Choices in the middle of a Round** ("put a Card from your Hand into the Spent pile", "pick one of two"): the reveal runs as one step and has nowhere to wait for a decision. Supporting choices needs a queue of pending steps in the Match state, a new Action and pending state, and a new Strategy method. Decide whether the first Rules stay choice-free.
- **Eager** (raised 2026-12-08, from the Authored Opponents design talk): "if this Card is in your Hand, you must commit it". It acts while the Card sits in the Hand, not on reveal, and it narrows the legal actions instead of changing the outcome. It's the Card-side twin of the "highest-Damage first" Habit, which ships first on an Authored Opponent. If that Habit proves itself, Eager is the obvious first Rule to try.
- **Changing the comparison**: the Glossary's own definition. "Also beats Rock", "wins ties", "Rock that loses to nothing". The outcome is a hard-coded beats table today; it needs a point where revealed Rules can adjust it before Damage.
- **HP**: `GLOSSARY.md` says HP is "reduced only by Damage". A healing or self-Damage Rule changes that definition.
- **Hidden information**: Rules that look at a Draw pile, reveal a Hand or move Cards face down need one-Side events and the hidden-information property test (#21) extended to cover them.
- **Explaining what happened**: both Decks are public, so a Rule's text is public too. A public event saying which Card's Rule acted keeps the Round strip and the counting honest when Cards move for reasons other than the refill.
- **Match end** (#19): the KO check runs before the refill. Can a Rule act after a KO (on the losing Card, for example)? Can a Rule change a KO into a Drawn Match?
- **Run modes**: Rewards and the parked Upgrade change Cards between Matches; decide whether a Rule can be offered, added or upgraded on its own. See `docs/run-modes.md` (Continuity also carries the Hand and Spent pile, which Rules may read).
- **Simulator and AI**: RandomStrategy ignores Rules. Measuring whether a Rule is too strong needs at least one Strategy that plays them on purpose.
- **Naming**: "ability", "effect" and "modifier" are on the _Avoid_ list for **Rule** in `GLOSSARY.md`. Pick words for a Rule's parts (when it acts, what it does) before writing them into code or the ADR.
