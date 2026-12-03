import { useState, type CSSProperties } from "react";
import { GAUNTLET } from "../content/gauntlet";
import { privateView, type Card, type GameEvent } from "../engine";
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

function lastReveal(events: readonly GameEvent[]) {
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i];
    if (e?.type === "RoundRevealed") return e;
  }
  return undefined;
}

const randomSeed = () => Math.floor(Math.random() * 2 ** 32);

/** The Run's seed from `?seed=N`, or a random one written back into the URL. */
function initialSeed() {
  const fromUrl = seedFromQuery(window.location.search);
  if (fromUrl !== null) return fromUrl;
  const seed = randomSeed();
  const url = new URL(window.location.href);
  url.searchParams.set("seed", String(seed));
  window.history.replaceState(null, "", url);
  return seed;
}

function linkFor(seed: number) {
  const url = new URL(window.location.href);
  url.searchParams.set("seed", String(seed));
  return url.toString();
}

export function App() {
  const [run, setRun] = useState<RunDriver>(() =>
    newRun(GAUNTLET, initialSeed()),
  );
  const [copied, setCopied] = useState(false);
  const view = privateView(run.state, "player");
  const { player, opponent } = view.sides;
  const reveal = lastReveal(run.playerEvents);
  const outcomeText = !reveal
    ? null
    : reveal.outcome === "tie"
      ? "Tie: no Damage"
      : reveal.outcome === "player"
        ? `You win the Round: ${reveal.cards.player.damage} Damage`
        : `Opponent wins the Round: ${reveal.cards.opponent.damage} Damage`;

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
              void navigator.clipboard
                .writeText(linkFor(run.seed))
                .then(() => setCopied(true));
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
      </section>

      <section style={band} aria-label="Clash">
        <span>Round {view.round}</span>
        {reveal ? (
          <>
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
          <span>Pick a Card to commit.</span>
        )}
        {view.hand.length === 0 && opponent.handCount === 0 && (
          <span>Both Hands are empty.</span>
        )}
      </section>

      <section style={band} aria-label="Player zone">
        <div style={row}>
          {view.hand.map((card) => (
            <CardFace
              key={card.id}
              card={card}
              onClick={() =>
                setRun(
                  act(run, {
                    type: "commit",
                    side: "player",
                    cardId: card.id,
                  }),
                )
              }
            />
          ))}
        </div>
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
