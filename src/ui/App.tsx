import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from "react";
import { GAUNTLET } from "../content/gauntlet";
import {
  SIDES,
  THROWS,
  type CardSpec,
  type GameEvent,
  type Habit,
  type Side,
  type SidePublicView,
} from "../engine";
import { canAct, createRunController, seedFromQuery } from "./runDriver";

const THROW_LABEL = { rock: "Rock", paper: "Paper", scissors: "Scissors" };

const band: CSSProperties = {
  border: "1px solid #999",
  padding: "0.75rem",
  margin: "0.5rem 0",
  display: "flex",
  flexDirection: "column",
  gap: "0.5rem",
};
const row: CSSProperties = {
  display: "flex",
  gap: "0.5rem",
  alignItems: "center",
};
const column: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  gap: "0.25rem",
};
const cardBox: CSSProperties = {
  border: "1px solid #333",
  borderRadius: 4,
  width: "4.5rem",
  height: "4rem",
  boxSizing: "border-box",
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  justifyContent: "center",
  background: "white",
  font: "inherit",
  flexShrink: 0,
};
const backColor = "#ccc";

/** Damage as a symbol, so Card faces don't wrap. */
function Damage({ amount }: { amount: number }) {
  return <span title="Damage">✦{amount}</span>;
}

function CardFace({ card, onClick }: { card: CardSpec; onClick?: () => void }) {
  const body = (
    <>
      <strong>{THROW_LABEL[card.throw]}</strong>
      <Damage amount={card.damage} />
    </>
  );
  return onClick ? (
    <button
      type="button"
      style={{ ...cardBox, cursor: "pointer" }}
      onClick={onClick}
    >
      {body}
    </button>
  ) : (
    <div style={cardBox}>{body}</div>
  );
}

function CardBack() {
  return (
    <div style={{ ...cardBox, background: backColor }} aria-label="Card back" />
  );
}

/** An empty place for a Card, e.g. the player's commit before it is made. */
function CardSlot({ label }: { label: string }) {
  return (
    <div
      style={{
        ...cardBox,
        border: "1px dashed #999",
        color: "#777",
        fontSize: "0.8rem",
      }}
    >
      {label}
    </div>
  );
}

/** The Draw pile: a stack of Card backs with the count on top. */
function DrawPile({ count }: { count: number }) {
  const layer = (offset: number): CSSProperties => ({
    ...cardBox,
    position: "absolute",
    top: offset,
    left: offset,
    background: backColor,
  });
  return (
    <div
      aria-label={`Draw pile: ${count}`}
      title="Draw pile"
      style={{ position: "relative", width: "4.9rem", height: "4.4rem" }}
    >
      {count === 0 ? (
        <CardSlot label="0" />
      ) : (
        <>
          {count > 2 && <div style={layer(6)} />}
          {count > 1 && <div style={layer(3)} />}
          <div style={{ ...layer(0), fontSize: "1.4rem", fontWeight: "bold" }}>
            {count}
          </div>
        </>
      )}
    </div>
  );
}

/**
 * The Deck as one line of text, e.g. "Rock ×2 · Rock ✦2 ×1 · Paper ×1".
 * Damage is shown only when it isn't 1.
 */
function deckLine(deck: readonly CardSpec[]) {
  const counts = new Map<string, number>();
  const ordered = [...deck].sort(
    (a, b) =>
      THROWS.indexOf(a.throw) - THROWS.indexOf(b.throw) || a.damage - b.damage,
  );
  for (const c of ordered) {
    const label =
      c.damage === 1
        ? THROW_LABEL[c.throw]
        : `${THROW_LABEL[c.throw]} ✦${c.damage}`;
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return [...counts].map(([label, n]) => `${label} ×${n}`).join(" · ");
}

/** A Habit as short text for the page. */
const HABIT_TEXT: Record<Habit, string> = {
  highestDamageFirst: "always plays a highest-Damage Card",
};

/**
 * One Side's zone. The strip reads Draw pile | Hand; played Cards are on the
 * middle field. The Opponent's zone mirrors the player's, like two players at
 * one table: its strip is reversed and sits at the bottom, next to the middle.
 */
function Zone({
  label,
  name,
  side,
  hand,
  cycled,
  mirrored,
}: {
  label: string;
  name: string;
  side: SidePublicView;
  hand: ReactNode;
  cycled: boolean;
  mirrored: boolean;
}) {
  const info = (
    <div key="info">
      <div style={row}>
        <strong>{name}</strong>
        <span>
          HP {side.hp}/{side.startingHp}
        </span>
      </div>
      <div style={{ fontSize: "0.85rem" }} title="Deck">
        Deck: {deckLine(side.deck)}
      </div>
      {side.habits.length > 0 && (
        <div style={{ fontSize: "0.85rem" }} title="Habits">
          Habits: {side.habits.map((h) => HABIT_TEXT[h]).join(" · ")}
        </div>
      )}
    </div>
  );
  // A fixed slot: the Cycle message never changes the layout.
  const cycle = (
    <div key="cycle" role="status" style={{ minHeight: "1.5em" }}>
      {cycled && (
        <strong>
          New Cycle: the Spent pile was shuffled into the Draw pile.
        </strong>
      )}
    </div>
  );
  const strip = (
    <div
      key="strip"
      style={{
        ...row,
        alignItems: "flex-start",
        gap: "1rem",
        flexDirection: mirrored ? "row-reverse" : "row",
        justifyContent: mirrored ? "flex-end" : "flex-start",
      }}
    >
      <DrawPile count={side.drawPileCount} />
      <div
        style={{
          ...row,
          minWidth: "14.5rem",
          flexDirection: mirrored ? "row-reverse" : "row",
        }}
      >
        {hand}
      </div>
    </div>
  );
  return (
    <section style={band} aria-label={label}>
      {mirrored ? [info, cycle, strip] : [strip, cycle, info]}
    </section>
  );
}

type Reveal = Extract<GameEvent, { type: "RoundRevealed" }>;
type MatchEnded = Extract<GameEvent, { type: "MatchEnded" }>;
type RunEnded = Extract<GameEvent, { type: "RunEnded" }>;

/** How many Authored Opponents come after this one. */
function LineupLeft({ left }: { left: number }) {
  return (
    <span style={{ opacity: 0.7 }}>
      {" · "}
      {left === 0 ? "last Opponent" : `${left} more to go`}
    </span>
  );
}

const MATCH_RESULT: Record<
  MatchEnded["outcome"],
  (opponentName: string) => string
> = {
  player: (name) => `You beat ${name}!`,
  opponent: (name) => `${name} wins the Match.`,
  draw: () => "Drawn Match.",
};

/** Index of the last event of type `t`, or -1. */
function lastIndexOf(events: readonly GameEvent[], t: GameEvent["type"]) {
  for (let i = events.length - 1; i >= 0; i--)
    if (events[i]?.type === t) return i;
  return -1;
}

/** The events since the current Match started. */
function eventsThisMatch(events: readonly GameEvent[]) {
  const start = lastIndexOf(events, "MatchStarted");
  return events.slice(start + 1);
}

/**
 * The Sides whose Cycle started after the last reveal and shuffled back more
 * than one Card, in event order. A one-Card Cycle (a Deck that fits in a
 * Hand) brings the same Card straight back, so it isn't announced. Each
 * reveal puts one Card on each Spent pile, and a Cycle empties it.
 */
function cyclesSinceReveal(events: readonly GameEvent[]): Side[] {
  const last = lastIndexOf(events, "RoundRevealed");
  const spent: Record<Side, number> = { player: 0, opponent: 0 };
  const cycles: Side[] = [];
  events.forEach((e, i) => {
    if (e.type === "RoundRevealed") for (const side of SIDES) spent[side]++;
    if (e.type !== "CycleStarted") return;
    if (i > last && spent[e.side] > 1) cycles.push(e.side);
    spent[e.side] = 0;
  });
  return cycles;
}

const ROUND_RESULT_LABEL = {
  player: "Win",
  opponent: "Lose",
  tie: "Tie",
};

const ghost: CSSProperties = { opacity: 0.3 };
const cycleColor = "#b36b00";

/** One Round's column: the Opponent's Card on top, the player's below. */
function RoundColumn({
  reveal,
  ghostUpTo,
}: {
  reveal: Reveal;
  ghostUpTo: Record<Side, number>;
}) {
  const face = (side: Side) => (
    <div style={reveal.round <= ghostUpTo[side] ? ghost : undefined}>
      <CardFace card={reveal.cards[side]} />
    </div>
  );
  return (
    <div style={column}>
      {face("opponent")}
      <span style={{ fontSize: "0.8rem" }}>
        R{reveal.round} {ROUND_RESULT_LABEL[reveal.outcome]}
      </span>
      {face("player")}
    </div>
  );
}

/**
 * The middle field, newest first from left to right: this Round's pair, fixed
 * in place; a divider; the Rounds of the Cycle in progress in full colour
 * (the Spent piles); then each earlier Cycle in a box, its Cards faded as
 * ghosts because they are back in the Draw pile or Hand. Everything right of
 * the divider scrolls sideways.
 */
function RoundField({
  events,
  current,
}: {
  /** The events of this Match played so far. */
  events: readonly GameEvent[];
  /** This Round's pair, if one is being played. */
  current: {
    round: number;
    opponentCommitted: boolean;
    countdown: number | null;
  } | null;
}) {
  const reveals: Reveal[] = [];
  const cycledAfter: Record<Side, number[]> = { player: [], opponent: [] };
  for (const e of events) {
    if (e.type === "RoundRevealed") reveals.push(e);
    if (e.type === "CycleStarted")
      cycledAfter[e.side].push(reveals.at(-1)?.round ?? 0);
  }
  const ghostUpTo = {
    player: Math.max(0, ...cycledAfter.player),
    opponent: Math.max(0, ...cycledAfter.opponent),
  };

  // One box per Cycle, shared by both Sides: while both Decks have 5 Cards,
  // both Sides cycle in the same Round. Once Deck sizes differ, the Sides
  // cycle apart and this layout needs revisiting (prototype 0002).
  const boundaries = [
    ...new Set([...cycledAfter.player, ...cycledAfter.opponent]),
  ].sort((x, y) => x - y);
  const cycles: Reveal[][] = [[]];
  let next = 0;
  for (const reveal of reveals) {
    while (next < boundaries.length && reveal.round > (boundaries[next] ?? 0)) {
      cycles.push([]);
      next++;
    }
    cycles.at(-1)?.push(reveal);
  }
  while (next++ < boundaries.length) cycles.push([]);
  const inProgress = cycles.pop() ?? [];
  const earlier = cycles.filter((c) => c.length > 0);

  const scroller = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    // The newest Round is on the left: keep the field scrolled there.
    if (scroller.current) scroller.current.scrollLeft = 0;
  }, [reveals.length]);

  return (
    <div style={{ display: "flex", alignItems: "stretch" }}>
      {current && (
        <>
          <div style={column} aria-label="This Round">
            {current.countdown === null && current.opponentCommitted ? (
              <CardBack />
            ) : (
              <CardSlot label="" />
            )}
            <span style={{ fontSize: "0.8rem" }}>
              <strong>
                {current.countdown === null
                  ? `R${current.round}`
                  : `Cycle in ${current.countdown}`}
              </strong>
            </span>
            <CardSlot label={current.countdown === null ? "Your pick" : ""} />
          </div>
          <div
            title="The current Cycle starts here"
            style={{
              width: 3,
              background: cycleColor,
              margin: "0 0.5rem",
              flexShrink: 0,
            }}
          />
        </>
      )}
      <div
        ref={scroller}
        aria-label="Rounds this Match"
        // Always scroll, so the scrollbar appearing never changes the height.
        style={{
          overflowX: "scroll",
          flex: 1,
          minWidth: 0,
          paddingBottom: "0.25rem",
        }}
      >
        <div
          style={{
            display: "flex",
            gap: "0.4rem",
            width: "max-content",
            alignItems: "flex-start",
          }}
        >
          {[...inProgress].reverse().map((reveal) => (
            <RoundColumn
              key={reveal.round}
              reveal={reveal}
              ghostUpTo={ghostUpTo}
            />
          ))}
          {[...earlier].reverse().map((cycle) => (
            <div
              key={cycle[0]?.round}
              title="An earlier Cycle"
              style={{
                display: "flex",
                gap: "0.4rem",
                border: "1px solid #666",
                borderRadius: 4,
                padding: "0.2rem",
              }}
            >
              {[...cycle].reverse().map((reveal) => (
                <RoundColumn
                  key={reveal.round}
                  reveal={reveal}
                  ghostUpTo={ghostUpTo}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

const randomSeed = () => Math.floor(Math.random() * 2 ** 32);

/** The Run's seed from `?seed=N`, or a random one written back into the URL. */
function initialSeed() {
  const fromUrl = seedFromQuery(window.location.search);
  if (fromUrl !== null) return fromUrl;
  const seed = randomSeed();
  showSeedInUrl(seed);
  return seed;
}

/** Writes `seed` into the URL, so a reload or a shared link replays the Run. */
function showSeedInUrl(seed: number) {
  const url = new URL(window.location.href);
  url.searchParams.set("seed", String(seed));
  window.history.replaceState(null, "", url);
}

function linkFor(seed: number) {
  const url = new URL(window.location.href);
  url.searchParams.set("seed", String(seed));
  return url.toString();
}

/**
 * Copies `link`, resolving true on success. Without the Clipboard API (e.g.
 * a playtest over plain http on the LAN) or if it refuses, shows the link in
 * a prompt so it can be copied by hand, and resolves false.
 */
async function copyLink(link: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(link);
      return true;
    }
  } catch {
    // fall through to the manual copy
  }
  window.prompt("Copy this link:", link);
  return false;
}

export function App() {
  const [controller] = useState(() =>
    createRunController(GAUNTLET, initialSeed()),
  );
  const run = useSyncExternalStore(controller.subscribe, controller.get);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);
  // Counting down before a Cycle: any key or click skips it (ADR 0003).
  const counting = run.countdown !== null;
  useEffect(() => {
    if (!counting) return;
    const onKey = () => controller.skip();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [counting, controller]);
  const view = run.shown;
  const { player, opponent } = view.sides;
  const matchEvents = eventsThisMatch(run.playerEvents);
  const reveals = matchEvents.filter(
    (e): e is Reveal => e.type === "RoundRevealed",
  );
  const reveal = reveals.at(-1);
  const cyclingSides = cyclesSinceReveal(matchEvents);
  const outcomeText = !reveal
    ? null
    : reveal.outcome === "tie"
      ? "Tie: no Damage"
      : reveal.outcome === "player"
        ? `You win the Round: ${reveal.cards.player.damage} Damage`
        : `Opponent wins the Round: ${reveal.cards.opponent.damage} Damage`;
  const matchEnded = matchEvents.find(
    (e): e is MatchEnded => e.type === "MatchEnded",
  );
  const runEnded = run.playerEvents.find(
    (e): e is RunEnded => e.type === "RunEnded",
  );
  // The engine says whether the player may act; the page never guesses.
  const playerCanAct = canAct(run);

  function startNewRun() {
    const seed = randomSeed();
    showSeedInUrl(seed);
    controller.restart(seed);
  }

  return (
    <main
      onClick={(e) => {
        // Clicks on controls such as "Copy link" don't skip the countdown.
        const target = e.target as HTMLElement;
        if (counting && !target.closest("button, a, input, select, textarea"))
          controller.skip();
      }}
      style={{
        fontFamily: "system-ui, sans-serif",
        maxWidth: 760,
        margin: "1rem auto",
      }}
    >
      <header style={{ ...row, justifyContent: "space-between" }}>
        <span>
          Opponent {view.lineup.position + 1}/{view.lineup.length}:{" "}
          {view.lineup.opponentName}
          <LineupLeft left={view.lineup.length - view.lineup.position - 1} />
        </span>
        <span style={row}>
          Seed {run.seed}
          <button
            type="button"
            onClick={() => {
              void copyLink(linkFor(run.seed)).then(setCopied);
            }}
          >
            {copied ? "Link copied" : "Copy link"}
          </button>
        </span>
      </header>

      <Zone
        label="Opponent zone"
        name={view.lineup.opponentName}
        side={opponent}
        cycled={cyclingSides.includes("opponent")}
        mirrored
        hand={Array.from({ length: opponent.handCount }, (_, i) => (
          <CardBack key={i} />
        ))}
      />

      {matchEnded && run.atMatchEnd ? (
        <section style={band} aria-label="End of Match">
          <strong role="status">
            {MATCH_RESULT[matchEnded.outcome](view.lineup.opponentName)}
          </strong>
          {reveal && (
            <span>
              Final Round {reveal.round}: {outcomeText}
            </span>
          )}
          <RoundField events={matchEvents} current={null} />
          <button
            type="button"
            style={{ alignSelf: "flex-start" }}
            onClick={controller.continueRun}
          >
            Continue
          </button>
        </section>
      ) : runEnded ? (
        <section style={band} aria-label="End of Run">
          <strong role="status">
            {runEnded.result === "won" ? "You won the Run!" : "Run over."}
          </strong>
          <span>
            Reached Opponent {runEnded.opponentIndex + 1}/{view.lineup.length}:{" "}
            {runEnded.opponentName}
          </span>
          <button
            type="button"
            style={{ alignSelf: "flex-start" }}
            onClick={startNewRun}
          >
            New Run
          </button>
        </section>
      ) : (
        <section style={band} aria-label="Middle field">
          <RoundField
            events={matchEvents}
            current={{
              round: view.round,
              opponentCommitted: opponent.committed,
              countdown: run.countdown,
            }}
          />
          <div role="status" style={{ minHeight: "1.5em" }}>
            {reveal && (
              <strong>
                Round {reveal.round}: {outcomeText}.{" "}
              </strong>
            )}
            {counting
              ? `New Cycle in ${run.countdown}… (click or press a key to skip)`
              : playerCanAct
                ? `Round ${view.round}: pick a Card to commit.`
                : `Round ${view.round}: no Card can be committed.`}
          </div>
        </section>
      )}

      <Zone
        label="Player zone"
        name="You"
        side={player}
        cycled={cyclingSides.includes("player")}
        mirrored={false}
        hand={view.hand.map((card) => (
          <CardFace
            key={card.id}
            card={card}
            {...(playerCanAct && {
              onClick: () =>
                controller.act({
                  type: "commit",
                  side: "player",
                  cardId: card.id,
                }),
            })}
          />
        ))}
      />
    </main>
  );
}
