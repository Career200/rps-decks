# RPS Deck

A rock-paper-scissors deckbuilder. Build a Deck of Throw Cards, fight a Gauntlet of Opponents, and win by counting what's left in their Draw pile.

## How it plays (pseudocode)

- [Match flow](docs/flow/match.md): one Match, Round by Round
- [Run flow](docs/flow/run.md): the Run API and the Matches it drives

## Reference

- [Glossary](GLOSSARY.md) · [ADRs](docs/adr/) · [Coding standards](CODING_STANDARDS.md) · [Brief](BRIEF.md)
- Brainstorms: [Rules on Cards](docs/rules.md) · [Run modes](docs/run-modes.md)

## Run it

```sh
pnpm install
pnpm dev    # play in the browser
pnpm test   # engine tests
pnpm shot   # headless screenshots of a seeded Run
```
