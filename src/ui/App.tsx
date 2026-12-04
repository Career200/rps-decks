import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { GAUNTLET } from "../content/gauntlet";
import {
  THROWS,
  type CardSpec,
  type GameEvent,
  type Side,
  type SidePublicView,
} from "../engine";
import {
  act,
  canAct,
  newRun,
  proceed,
  seedFromQuery,
  type RunDriver,
} from "./runDriver";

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

/** The Sides whose Cycle started after the last reveal, in event order. */
function cyclesSinceReveal(events: readonly GameEvent[]): Side[] {
  const last = lastIndexOf(events, "RoundRevealed");
  return events
    .slice(last + 1)
    .flatMap((e) => (e.type === "CycleStarted" ? [e.side] : []));
}

const OUTCOME_SHORT = {
  player: "Win",
  opponent: "Lose",
  tie: "Tie",
};

const ghost: CSSProperties = { opacity: 0.3 };
const cycleLine = "3px solid #b36b00";
const noLine = "3px solid transparent";

/**
 * The middle field: one column per Round of this Match, the Opponent's Card on
 * top and the player's below, with the outcome as a small marker between.
 * Cards from before a Side's latest Cycle are faded (ghosts): they are back in
 * its Draw pile or Hand. A line in a Side's row marks where it cycled. The
 * field scrolls sideways and keeps the newest Round in view.
 */
function RoundField({
  events,
  current,
  held,
}: {
  /** The events of this Match played so far. */
  events: readonly GameEvent[];
  /** This Round's column, if one is being played. */
  current: { round: number; opponentCommitted: boolean } | null;
  /** Highlight the newest Round: it was just revealed. */
  held: boolean;
}) {
  const reveals: Reveal[] = [];
  const cycledAfter: Record<Side, number[]> = { player: [], opponent: [] };
  for (const e of events) {
    if (e.type === "RoundRevealed") reveals.push(e);
    if (e.type === "CycleStarted")
      cycledAfter[e.side].push(reveals.at(-1)?.round ?? 0);
  }
  const ghostUpTo = (side: Side) => Math.max(0, ...cycledAfter[side]);

  const scroller = useRef<HTMLDivElement>(null);
  const columns = reveals.length + (current ? 1 : 0);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [columns]);

  /** A cell of `side`'s row in the column of Round `round`. */
  const cell = (side: Side, round: number, content: ReactNode) => (
    <div
      style={{
        borderLeft: cycledAfter[side].includes(round - 1) ? cycleLine : noLine,
        paddingLeft: "0.4rem",
      }}
      title={
        cycledAfter[side].includes(round - 1)
          ? "A Cycle happened here"
          : undefined
      }
    >
      {content}
    </div>
  );
  const played = (r: Reveal, side: Side) =>
    cell(
      side,
      r.round,
      <div style={r.round <= ghostUpTo(side) ? ghost : undefined}>
        <CardFace card={r.cards[side]} />
      </div>,
    );

  return (
    <div
      ref={scroller}
      aria-label="Rounds this Match"
      // Always scroll, so the scrollbar appearing never changes the height.
      style={{ overflowX: "scroll", paddingBottom: "0.25rem" }}
    >
      <div style={{ display: "flex", gap: "0.25rem", width: "max-content" }}>
        {reveals.map((r, i) => {
          const newest = held && i === reveals.length - 1;
          return (
            <div
              key={r.round}
              style={{
                ...column,
                outline: newest ? "2px solid #333" : undefined,
                padding: "0.2rem",
              }}
            >
              {played(r, "opponent")}
              <span style={{ fontSize: "0.8rem" }}>
                R{r.round} {OUTCOME_SHORT[r.outcome]}
              </span>
              {played(r, "player")}
            </div>
          );
        })}
        {current && (
          <div style={{ ...column, padding: "0.2rem" }} aria-label="This Round">
            {cell(
              "opponent",
              current.round,
              current.opponentCommitted ? (
                <CardBack />
              ) : (
                <CardSlot label="Opponent" />
              ),
            )}
            <span style={{ fontSize: "0.8rem" }}>
              <strong>R{current.round}</strong>
            </span>
            {cell("player", current.round, <CardSlot label="Your pick" />)}
          </div>
        )}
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
  const [run, setRun] = useState<RunDriver>(() =>
    newRun(GAUNTLET, initialSeed()),
  );
  const [copied, setCopied] = useState(false);
  // The end-of-Match screen shows until the player moves on to the Run's end.
  const [matchEndSeen, setMatchEndSeen] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);
  // Held after a reveal: any key or click moves on (ADR 0003).
  useEffect(() => {
    if (!run.holding) return;
    const onKey = () => setRun((r) => proceed(r));
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [run.holding]);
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
    setRun(newRun(GAUNTLET, seed));
    setMatchEndSeen(false);
  }

  return (
    <main
      onClick={() => {
        if (run.holding) setRun(proceed(run));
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

      {matchEnded && !matchEndSeen ? (
        <section style={band} aria-label="End of Match">
          <strong role="status">
            {MATCH_RESULT[matchEnded.outcome](view.lineup.opponentName)}
          </strong>
          {reveal && (
            <span>
              Final Round {reveal.round}: {outcomeText}
            </span>
          )}
          <RoundField events={matchEvents} current={null} held={false} />
          <button
            type="button"
            style={{ alignSelf: "flex-start" }}
            onClick={() => setMatchEndSeen(true)}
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
            held={run.holding}
            current={
              run.holding
                ? null
                : {
                    round: view.round,
                    opponentCommitted: opponent.committed,
                  }
            }
          />
          <div role="status" style={{ minHeight: "1.5em" }}>
            {run.holding ? (
              <>
                <strong>
                  Round {reveal?.round}: {outcomeText}.
                </strong>{" "}
                Click or press any key to continue.
              </>
            ) : (
              `Round ${view.round}: pick a Card to commit.`
            )}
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
                setRun(
                  act(run, {
                    type: "commit",
                    side: "player",
                    cardId: card.id,
                  }),
                ),
            })}
          />
        ))}
      />
    </main>
  );
}
