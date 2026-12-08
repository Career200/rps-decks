# Run flow

How a Run plays through the Run API, the engine's one public interface (ADR 0001, `src/engine/run.ts`). The Run mode decides which Matches are played and what their results mean. The Match itself is in `match.md`.

Terms are from `GLOSSARY.md`. `→ public` events go to both Sides; `→ Side` events go to that Side only.

## Who acts

```text
pending Sides
  if the Run has ended: nobody
  if a Side has neither a commit nor a Card in Hand: nobody   # a Round needs both Sides
  else: each Side that has not committed this Round

legal actions(Side)
  if Side is not pending: none
  else: commit any one Card it may commit       → match.md
                                         # a Strategy is handed these and picks one

apply action(action)
  if action is not in legal actions(action's Side): throw IllegalActionError
  commit(Side, Card)                     → match.md
  if the Match ended: end of Match       → Gauntlet below
  return new state + this step's events  # the old state is untouched
```

## What each Side sees

```text
public view
  each Side: Deck (Throw and Damage of every Card, in Deck order:
                   no ids, nothing about the shuffle),
             HP, starting HP, Habits (the player has none),
             Hand count, Draw pile count,
             Spent pile (play order, and grouped by Throw),
             committed yes/no
  phase: Round or Run ended
  Round, Lineup position and length, Opponent's name

private view(Side) = public view + Side's Hand + Side's committed Card
events for(Side)   = public events + events addressed to Side

never seen by the other Side: Hand, committed Card before the reveal,
                              Draw pile order
```

## Gauntlet

The only Run mode so far.

```text
create Run(config: Starter Deck + HP, Lineup of Authored Opponents,
           Round cap: tied Rounds in a row (default 8); seed)
  reject a Round cap that isn't a whole number of at least 1
  RNG = seed                             # seed + actions replay the Run exactly
  Card ids: "<Side>-<index in its Deck>"
  Opponent = Lineup[0]                   # only the first so far: the rest of the Lineup is #22
  emit MatchStarted {Opponent index, name, both Decks (as in the view),
                    both starting HPs}   → public
  start Match(player: Starter Deck + HP,
              Opponent: its Deck + HP + Habits (none if not listed); Round cap)
  phase = Round

end of Match(winner, or Drawn Match)
  player won: Run won; a loss or a Drawn Match: Run lost
                                         # one Opponent so far: every Match end ends the Run
  phase = Run ended
  emit RunEnded {won or lost, Opponent index, name}   → public
```
