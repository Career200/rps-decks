# Coding standards

Read during review. Each rule is a judgement call that no automated check can make.

## Keep `docs/flow/` in step with the engine

`docs/flow/` describes, as pseudocode, how a Match (`match.md`) and a Run (`run.md`) play. A diff that changes what the engine does updates the matching pseudocode in the same PR. That covers the order of steps, what is drawn, shuffled or dealt, which events are emitted and to whom, who may act, and what a view shows. A refactor that changes none of these leaves `docs/flow/` alone.

Write the pseudocode in `GLOSSARY.md` terms, not code names, and keep it at the level of the existing lines.
