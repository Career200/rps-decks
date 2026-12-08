# Coding standards

Read during review. Each rule is a judgement call that no automated check can make.

## Keep `docs/flow/` in step with the engine

`docs/flow/` describes, as pseudocode, how a Match (`match.md`) and a Run (`run.md`) play. A diff that changes what the engine does updates the matching pseudocode in the same PR. That covers the order of steps, what is drawn, shuffled or dealt, which events are emitted and to whom, who may act, and what a view shows. A refactor that changes none of these leaves `docs/flow/` alone.

Write the pseudocode in `GLOSSARY.md` terms, not code names, and keep it at the level of the existing lines.

## The page asks the engine who may act

The page decides whether the player can act only from `pendingSides` and `legalActions(…, "player")`. Every control and every piece of text that implies the player can act (a clickable Hand, a status line, a prompt) is gated the same way. A page that works it out from the phase, the Round number or a Hand count is restating a rule, and goes stale when the rule changes.

The same goes for every game fact the page shows (who won, how far the Run got, what a Side may commit): it comes from a view or an event. When the page needs a fact the engine doesn't give, the engine gives it.

## Tests own their content

`src/content/` is tuned by hand and will change. A test that expects a particular outcome (a Card in Hand, a countdown after Round 3, a Run reaching Opponent 3) builds its own config, usually with the helpers in `src/engine/testing.ts`. The default Gauntlet appears only in the content test and in properties that hold for any config.

## Domain terms are in the glossary

Every domain term the diff relies on, in code, tests, docs or the page, has an entry in `GLOSSARY.md` that says exactly what it means (what counts, when it resets, what it decides). A term used without an entry is added in the same PR. If the entry exists, the diff matches it.
