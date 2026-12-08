# Match flow

How one Match plays: the Match engine of ADR 0002 (`src/engine/match.ts`). It knows nothing about Run modes; `run.md` starts it and drives it.

Terms are from `GLOSSARY.md`. `→ public` events go to both Sides; `→ Side` events go to that Side only (ADR 0001).

## Start

```text
start Match(each Side: Deck, starting HP, Habits; Round cap)
  for each Side
    HP = starting HP; Habits as given (public)
    Draw pile = shuffle(Deck)
    Hand, Spent pile = empty; no commit
  for each Side (player first): draw(Side, 3)
  Round = 1; tied Rounds in a row = 0
```

## Round

```text
Cards Side may commit
  Hand, narrowed by each of its Habits in turn
    highest-Damage first: only the Cards of the highest Damage in Hand
                                         # ties stay: the Strategy picks among them

commit(Side, Card)                       # Run API checks it is legal first
  move Card: Hand → Side's commit
  emit CardCommitted {Side}              → public, never the Card
  if both Sides have committed
    reveal
    end of Round

reveal
  outcome = the Side whose Throw beats the other's, else tie
            # Rock beats Scissors, Scissors beats Paper, Paper beats Rock
  emit RoundRevealed {Round, both Cards, outcome}      → public
  tied Rounds in a row = +1 on a tie, else 0
  if not a tie
    loser HP -= winning Card's Damage    # may go to 0 or below
    emit DamageDealt {loser, amount, HP}               → public
  each committed Card → end of its Side's Spent pile   # play order
  clear both commits
```

## End of Round

A separate step after the reveal, so that later timing points can sit between the two.

```text
end of Round
  if a Side is at 0 HP or below (KO'd)
    one Side KO'd: it loses; both KO'd: Drawn Match
  else if tied Rounds in a row = Round cap: Drawn Match
                                         # the cap never decides a winner
  if the Match ended
    emit MatchEnded {winner, or Drawn Match} → public
    stop: no refill after the final Round
  Round += 1
  for each Side (player first): draw(Side, 3 − Hand size)
```

## Draw and Cycle

```text
draw(Side, n)
  take(Side, min(n, Draw pile size))
  if still short and Spent pile not empty           # a Cycle
    Draw pile = shuffle(Spent pile); Spent pile = empty
    emit CycleStarted {Side}             → public, names no Card
    take(Side, min(what's still short, Draw pile size))

take(Side, k)                            # does nothing when k = 0
  move the top k Cards: Draw pile → Hand
  emit CardDrawn {Side, Card} for each   → Side
  emit CardsDrawn {Side, k}              → public, the count only
```

A Hand holds fewer than 3 Cards only when the whole Deck has fewer than 3.
