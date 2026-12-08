// Screenshots of the page partway through a seeded Run, for checking UI changes
// without a person at the browser. It starts its own Vite dev server and a
// headless Chrome, then plays the first Card in the player's Hand each Round
// and skips any countdown.
//
//   pnpm shot [--seed 7] [--rounds 1,3,5] [--out shots] [--width 820]
//
// Saves start.png, then r<N>.png after each listed Round. When a countdown is
// running after Round N, r<N>-countdown.png is saved before it is skipped.
// When a Match ends in Round N, r<N>-match-end.png is saved, then Continue is
// clicked, so the Run plays on into the next Match. Round numbers count on
// across Matches.
// Chrome comes from $CHROME, else `google-chrome` on the PATH, else the
// Playwright Chromium that cloud sessions ship in /opt/pw-browsers (run with
// --no-sandbox, since those sessions run as root).
import { spawn } from "node:child_process";
import {
  existsSync,
  globSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { createServer } from "vite";

const { values: opts } = parseArgs({
  options: {
    seed: { type: "string", default: "7" },
    rounds: { type: "string", default: "1,3,5" },
    out: { type: "string", default: "shots" },
    width: { type: "string", default: "820" },
  },
});
const shotAt = new Set(opts.rounds.split(",").map(Number));
const lastRound = Math.max(...shotAt);
const outDir = resolve(opts.out);
mkdirSync(outDir, { recursive: true });

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const server = await createServer({ server: { port: 0 }, logLevel: "error" });
await server.listen();
const url = `${server.resolvedUrls.local[0]}?seed=${opts.seed}`;

const browser = findChrome();
const profile = mkdtempSync(join(tmpdir(), "rpsdeck-shot-"));
const chrome = spawn(
  browser.path,
  [
    ...browser.args,
    "--headless=new",
    "--remote-debugging-port=0",
    `--user-data-dir=${profile}`,
    "--no-first-run",
    "about:blank",
  ],
  { stdio: "ignore" },
);

try {
  const port = await devToolsPort(profile);
  const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  const page = targets.find((t) => t.type === "page");
  const cdp = await connect(page.webSocketDebuggerUrl);
  const evaluate = async (expression) =>
    (await cdp("Runtime.evaluate", { expression, returnByValue: true })).result
      .value;
  const shoot = async (name) => {
    const { data } = await cdp("Page.captureScreenshot", { format: "png" });
    const path = join(outDir, `${name}.png`);
    writeFileSync(path, Buffer.from(data, "base64"));
    console.log(path);
  };
  const countingDown = () =>
    evaluate(`document.body.innerText.includes("New Cycle in")`);

  await cdp("Emulation.setDeviceMetricsOverride", {
    width: Number(opts.width),
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await cdp("Page.navigate", { url });
  await wait(1500);
  await shoot("start");

  for (let round = 1; round <= lastRound; round++) {
    const played = await evaluate(`(() => {
      const card = document.querySelector('[aria-label="Player zone"] button');
      if (!card) return false;
      card.click();
      return true;
    })()`);
    if (!played) {
      console.log(`No Card to play in Round ${round}: the Run may have ended.`);
      await shoot(`r${round}-stopped`);
      break;
    }
    await wait(250);
    if (await countingDown()) {
      if (shotAt.has(round)) await shoot(`r${round}-countdown`);
      await evaluate(
        `window.dispatchEvent(new KeyboardEvent("keydown", { key: " " }))`,
      );
      await wait(250);
    }
    if (shotAt.has(round)) await shoot(`r${round}`);
    const matchEnded = await evaluate(
      `!!document.querySelector('[aria-label="End of Match"]')`,
    );
    if (matchEnded) {
      await shoot(`r${round}-match-end`);
      await evaluate(`(() => {
        const end = document.querySelector('[aria-label="End of Match"]');
        [...end.querySelectorAll("button")]
          .find((b) => b.textContent === "Continue")
          .click();
      })()`);
      await wait(250);
      await shoot(`r${round}-after-match-end`);
    }
  }
} finally {
  const exited = new Promise((r) => chrome.once("exit", r));
  chrome.kill();
  await Promise.all([exited, server.close()]);
  // Chrome's helper processes can still be writing to the profile briefly.
  rmSync(profile, { recursive: true, force: true, maxRetries: 10 });
}

/** $CHROME, else `google-chrome` on the PATH, else the cloud's Chromium. */
function findChrome() {
  if (process.env.CHROME) return { path: process.env.CHROME, args: [] };
  const onPath = (process.env.PATH ?? "")
    .split(":")
    .some((dir) => existsSync(join(dir, "google-chrome")));
  if (onPath) return { path: "google-chrome", args: [] };
  const [cloud] = globSync("/opt/pw-browsers/chromium-*/chrome-linux*/chrome");
  if (cloud) return { path: cloud, args: ["--no-sandbox"] };
  return { path: "google-chrome", args: [] };
}

/** Chrome writes the port it picked to DevToolsActivePort in its profile. */
async function devToolsPort(dir) {
  for (let i = 0; i < 100; i++) {
    try {
      return readFileSync(join(dir, "DevToolsActivePort"), "utf8").split(
        "\n",
      )[0];
    } catch {
      await wait(100);
    }
  }
  throw new Error("Chrome did not start: set $CHROME to its path.");
}

/** A minimal Chrome DevTools Protocol client: send a command, await its result. */
async function connect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  await new Promise((r) => ws.addEventListener("open", r, { once: true }));
  const pending = new Map();
  let nextId = 0;
  ws.addEventListener("message", (m) => {
    const msg = JSON.parse(m.data);
    pending.get(msg.id)?.(msg.result);
    pending.delete(msg.id);
  });
  return (method, params = {}) =>
    new Promise((r) => {
      const id = ++nextId;
      pending.set(id, r);
      ws.send(JSON.stringify({ id, method, params }));
    });
}
