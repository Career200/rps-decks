import { useEffect, useState, type CSSProperties } from "react";
import { GAUNTLET } from "../content/gauntlet";
import {
  legalActions,
  privateView,
  THROWS,
  type Card,
  type CardSpec,
  type GameEvent,
  type Side,
  type SidePublicView,
  type Throw,
} from "../engine";
import { act, newRun, seedFromQuery, type RunDriver } from "./runDriver";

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
  width: "5.5rem",
  height: "4rem",
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  justifyContent: "center",
  background: "white",
  font: "inherit",
};

function CardFace({ card, onClick }: { card: Card; onClick?: () => void }) {
  const body = (
    <>
      <strong>{THROW_LABEL[card.throw]}</strong>
      <span>Damage {card.damage}</span>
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
    <div style={{ ...cardBox, background: "#ccc" }} aria-label="Card back" />
  );
}

const smallCard: CSSProperties = {
  ...cardBox,
  width: "auto",
  height: "auto",
  padding: "0.1rem 0.3rem",
  fontSize: "0.8rem",
};

/** A Card in a pile or the Round strip: just its Throw and Damage. */
function MiniCard({ card }: { card: CardSpec }) {
  return (
    <span style={smallCard}>
      {THROW_LABEL[card.throw]} {card.damage}
    </span>
  );
}

/**
 * Cards in three columns, one per Throw, for counting. The same component shows
 * a Deck and a Spent pile in both zones. Order within a column is kept.
 */
function ThrowColumns({
  title,
  cards,
}: {
  title: string;
  cards: Readonly<Record<Throw, readonly CardSpec[]>>;
}) {
  const total = THROWS.reduce((n, t) => n + cards[t].length, 0);
  return (
    <figure style={{ margin: 0 }} aria-label={title}>
      <figcaption>
        {title} ({total})
      </figcaption>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 5rem)" }}>
        {THROWS.map((t) => (
          <div key={t} style={{ ...column, borderLeft: "1px solid #ccc" }}>
            <span style={{ fontSize: "0.8rem" }}>
              {THROW_LABEL[t]} ×{cards[t].length}
            </span>
            {cards[t].map((c, i) => (
              <MiniCard key={i} card={c} />
            ))}
          </div>
        ))}
      </div>
    </figure>
  );
}

const byThrow = (cards: readonly CardSpec[]) =>
  Object.fromEntries(
    THROWS.map((t) => [t, cards.filter((c) => c.throw === t)]),
  ) as Record<Throw, CardSpec[]>;

/** A Side's Deck and Spent pile, side by side, in R/P/S columns. */
function Counting({ side }: { side: SidePublicView }) {
  return (
    <div style={{ ...row, alignItems: "flex-start", gap: "1.5rem" }}>
      <ThrowColumns title="Deck" cards={byThrow(side.deck)} />
      <ThrowColumns title="Spent pile" cards={side.spentByThrow} />
    </div>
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
  player: "You win",
  opponent: "Opponent wins",
  tie: "Tie",
};

function RoundStrip({ reveals }: { reveals: readonly Reveal[] }) {
  if (reveals.length === 0) return null;
  return (
    <ol
      aria-label="Rounds this Match"
      style={{
        ...row,
        flexWrap: "wrap",
        listStyle: "none",
        padding: 0,
        margin: 0,
      }}
    >
      {reveals.map((r) => (
        <li
          key={r.round}
          style={{
            border: "1px solid #ccc",
            padding: "0.25rem",
            fontSize: "0.8rem",
          }}
        >
          R{r.round}: <MiniCard card={r.cards.player} /> vs{" "}
          <MiniCard card={r.cards.opponent} /> {OUTCOME_SHORT[r.outcome]}
        </li>
      ))}
    </ol>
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
  const view = privateView(run.state, "player");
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
  const canAct = legalActions(run.state, "player").length > 0;

  function startNewRun() {
    const seed = randomSeed();
    showSeedInUrl(seed);
    setRun(newRun(GAUNTLET, seed));
    setMatchEndSeen(false);
  }

  return (
    <main
      style={{
        fontFamily: "system-ui, sans-serif",
        maxWidth: 640,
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

      <section style={band} aria-label="Opponent zone">
        <div style={row}>
          <strong>{view.lineup.opponentName}</strong>
          <span>
            HP {opponent.hp}/{opponent.startingHp}
          </span>
          {opponent.committed && <em>has committed</em>}
        </div>
        <div style={row}>
          {Array.from({ length: opponent.handCount }, (_, i) => (
            <CardBack key={i} />
          ))}
        </div>
        <span>Draw pile: {opponent.drawPileCount}</span>
        <Counting side={opponent} />
      </section>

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
          <RoundStrip reveals={reveals} />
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
        <section style={band} aria-label="Clash">
          {reveal ? (
            <>
              <span>Round {reveal.round}</span>
              <div style={row}>
                <span>You</span>
                <CardFace card={reveal.cards.player} />
                <span>vs</span>
                <CardFace card={reveal.cards.opponent} />
                <span>Opponent</span>
              </div>
              <span>{outcomeText}</span>
            </>
          ) : (
            <span>Round {view.round}: pick a Card to commit.</span>
          )}
          {cyclingSides.map((side) => (
            <strong key={side} role="status">
              {side === "player" ? "Your" : `${view.lineup.opponentName}'s`}{" "}
              Spent pile was shuffled into the Draw pile: a new Cycle starts.
            </strong>
          ))}
          {reveal && <span>Next: Round {view.round}</span>}
          <RoundStrip reveals={reveals} />
        </section>
      )}

      <section style={band} aria-label="Player zone">
        <div style={row}>
          {view.hand.map((card) => (
            <CardFace
              key={card.id}
              card={card}
              {...(canAct && {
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
        </div>
        <span>Draw pile: {player.drawPileCount}</span>
        <Counting side={player} />
        <div style={row}>
          <strong>You</strong>
          <span>
            HP {player.hp}/{player.startingHp}
          </span>
        </div>
      </section>
    </main>
  );
}
