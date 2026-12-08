---
status: accepted
---

# Pacing and presentation live in the driver, not the engine

The engine moves a Run forward only on game decisions: a Side commits a Card, takes or skips a Reward. One `applyAction` can run through several steps of the rules at once. A commit that completes a Round reveals it, deals Damage, ends the Round, may start a Cycle, and refills both Hands, and it returns all of that as one ordered list of events. How fast a person sees those steps is not the engine's concern.

The page paces them in the driver (`src/ui/runDriver.ts`). The driver queues a step's events for the player and plays them back one at a time, folding each onto the shown view (`src/ui/playback.ts`). The screen follows the events as they play. An ordinary Round plays straight through. When a step starts a Cycle on either Side, the driver pauses after the Round's reveal and its Damage for a **3-2-1 countdown** shown on screen, so the Round that triggers the Cycle is seen before its Cards are shuffled back in. A Cycle of one Card gets no countdown: that Card comes straight back, so there is nothing to see first (added with #22, when a 3-Card Opponent Cycles every Round). Then the Cycle and the refill play out by themselves. A click or a key skips the countdown, but clicks on controls such as "Copy link" don't. The countdown's timer lives in the driver too (`createRunController`), so tests can run it with fake timers. Once the queue is empty, the shown view is the real `privateView` again, and only then does the Opponent's Strategy commit for the next Round. Animations will hook into the same queue later.

We chose this because the alternative, a "continue" action or a pause phase in the engine, would put a non-decision into every consumer of the Run API. The runner and the simulator would have to answer it on every Round. Strategies would see it among their legal actions. Replay logs would fill up with it. The engine would grow a state that means "waiting for a person to look", which a headless Run never needs. Keeping pacing in the driver keeps the engine's actions identical to the game's decisions, and lets each front end pace things its own way.

## Consequences

- The page reads the shown view and the events played so far, not `privateView(state)` directly. Between steps the two are the same.
- The playback fold repeats a few of the engine's bookkeeping rules: Hand and Draw pile counts, the Spent pile, when the Round number moves on. A test checks that folding each step's events onto the view before the step gives the engine's view after it, for every step of several seeded Runs. Any slip lasts only until the queue empties, when the driver reloads the real view.
- The Round number has no event of its own. The fold moves it on with the first draw or Cycle of the refill after a reveal. If a future rule changes that order, the fold test will catch it.
- New event types need a case in the fold, if they change something the view shows.
