# RPS Deck

A rock-paper-scissors deckbuilder: players assemble a Deck of Throw Cards and fight a series of Matches, with complexity emerging from simple Card rules.

## Language

### Structure of play

**Side**:
One of the two participants in a Match: the player, or the Opponent they face.
_Avoid_: Team, seat, player (for either participant)

**Opponent**:
The Side the player faces in a Match. It plays by the same Match rules as the player, though its Deck and starting HP may differ.
_Avoid_: Enemy, bot, CPU

**Strategy**:
How a Side decides what to do when it may act. It sees only what that Side may see: its own Hand and committed Card, the public state and events, and which Cards it may commit (its Hand, narrowed by any Habits).
_Avoid_: AI (for the decision-maker itself), bot, brain

**Match**:
One fight between two Sides, each with its own Deck and starting HP: an HP race that ends after the first Round in which a Side is KO'd.
_Avoid_: Fight, battle, game

**Round**:
One simultaneous reveal within a Match: each Side secretly commits one Card from its Hand, both are revealed, and the winning Throw deals its Damage. On a tie, no Damage is dealt.
_Avoid_: Turn, exchange

**HP**:
A Side's health within a Match, starting at the value set for that Side and reduced only by Damage.
_Avoid_: Life, health

**KO**:
A Side reaching 0 HP, which ends the Match with that Side beaten.
_Avoid_: Death, kill, knockout

**Drawn Match**:
A Match that ends with no winner: both Sides are KO'd in the same Round, or the Round cap is reached with neither KO'd. The Run mode decides what it counts as.
_Avoid_: Tie (a tie is a Round outcome), mutual KO, stalemate

**Round cap**:
How many tied Rounds in a row end a Match as a Drawn Match (default 8). A Round that isn't a tie resets the count. It never decides a winner, and a KO is checked first. Set by the Run mode.
_Avoid_: Round limit, turn limit

### Cards and piles

**Card**:
A single playable unit in a Deck: a Throw with Damage and, optionally, a Rule.
_Avoid_: Move, action

**Plain Card**:
A Card with no Rule.
_Avoid_: Basic card, vanilla

**Throw**:
One of Rock, Paper or Scissors: the shape a Card takes when revealed. Rock beats Scissors, Scissors beats Paper, Paper beats Rock.
_Avoid_: Sign, type

**Damage**:
The amount of HP a Card removes from the opposing Side, dealt only when its Throw wins a Round.
_Avoid_: Power, attack

**Rule**:
Extra behaviour printed on a Card that modifies the basic Throw comparison or its outcome.
_Avoid_: Ability, effect, modifier

**Deck**:
All the Cards a Side plays with. Its contents are public to both Sides.
_Avoid_: Decklist, library, collection

**Draw pile**:
The part of a Side's Deck that is face down and waiting to be drawn in the current Match. Its contents can be deduced, but not its order.
_Avoid_: Deck, library

**Hand**:
The Cards a Side has drawn and not yet played, hidden from the other Side. It refills to 3 after every Round.
_Avoid_: Available cards

**Spent pile**:
The Cards a Side has played this Match, visible to both Sides.
_Avoid_: Discard, graveyard

**Cycle**:
One pass through a Side's Deck: when the Draw pile can't supply a draw, the Spent pile is shuffled back into it and a new Cycle begins, visible to both Sides.
_Avoid_: Reshuffle, loop

### Runs

**Run**:
One complete session of play: a series of Matches under one Run mode.
_Avoid_: Game, campaign, session

**Run mode**:
A way of playing a Run. It decides where each Side's Deck and HP come from, what Reward follows a Match, what a win, loss or Drawn Match means, and how the Run ends.
_Avoid_: Game mode, ruleset, format

**Pool**:
The source of the Cards offered to a Side outside a Match.
_Avoid_: Collection, catalogue

**Reward**:
The choice offered between Matches to change a Deck. The Run mode decides who gets one, what is offered and how it is taken.
_Avoid_: Loot, shop

### Gauntlet

The Run mode where the player faces a fixed Lineup of Authored Opponents. A loss or a Drawn Match ends the Run. After each Match the player wins, the Reward offers 3 Cards from the Pool: the player swaps one for a Card in their Deck, or skips. The next Authored Opponent's Deck is shown when choosing.

**Gauntlet**:
A Run mode in which the player faces a fixed Lineup of Authored Opponents one at a time.
_Avoid_: Campaign, ladder, story

**Authored Opponent**:
An Opponent with a fixed Deck, its own starting HP and any Habits, met at a fixed place in the Lineup.
_Avoid_: Boss, enemy, level

**Habit**:
A public trait of an Authored Opponent that limits which Card it commits when it has a choice, such as always committing its highest-Damage Card. Within that limit it still chooses at random. It is shown with the Opponent's Deck, so the player can count on it.
_Avoid_: Personality, behaviour, modifier, tell

**Lineup**:
The fixed, ordered list of Authored Opponents in a Gauntlet. After each Match the player wins (and its Reward), they face the next Authored Opponent in a fresh Match: full HP, a shuffled Deck and empty piles. Beating the last one wins the Run.
_Avoid_: Ladder, stages

**Starter Deck**:
The fixed Deck the player begins a Gauntlet with.
_Avoid_: Starting hand, base deck

### Parked

These terms are kept for later Run modes and are not built yet.

**Draft** _(parked)_:
A phase in which both Sides build their Decks by picking from the Shared row in turn, a random Side first.
_Avoid_: Deckbuilding phase, setup

**Shared row** _(parked)_:
Face-up options that both Sides pick from in turn, during a Draft or a Reward. Options nobody picks leave the row.
_Avoid_: Market, shop, offer, discard

**Upgrade** _(parked)_:
A Shared row option that permanently adds +1 Damage to one of the picking Side's Cards.
_Avoid_: Level-up, enhance
