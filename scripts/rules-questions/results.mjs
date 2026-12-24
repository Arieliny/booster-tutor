/**
 * READ-ONLY look-up of the owner's Rules practice results in the LIVE database, so new
 * questions can be aimed at what was actually missed. Ari asked for this on 2026-12-24.
 *
 *   npm run practice-results              the report
 *   npm run practice-results -- --json    the same as JSON
 *
 * Safety, three layers:
 *   1. It uses BT_READONLY_REDIS_URL / BT_READONLY_REDIS_TOKEN only (in .env.local, which git
 *      ignores), never the app's KV_* names, so the app and its tests can't pick this key up.
 *   2. The token must be Upstash's READ-ONLY token. It asks the database "who am I?"
 *      (ACL WHOAMI, which changes nothing): a full-access token can answer, a read-only one
 *      is refused. If the question is answered, the script stops without reading anything.
 *   3. It sends three fixed commands and nothing else: that question, GET auth:owner, and
 *      HGETALL ud:<owner>:practice. There is no way to pass it a command.
 *
 * Privacy: it reads the owner's practice results only. Not other people, not sign-ins, not
 * the cube. The token and the address are never printed.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { report, summarize } from "./results-summary.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const url = process.env.BT_READONLY_REDIS_URL?.trim().replace(/\/+$/, "");
const token = process.env.BT_READONLY_REDIS_TOKEN?.trim();

function stop(message, code = 2) {
  console.error(message);
  process.exit(code);
}

if (!url || !token) {
  stop(
    "Can't look up practice results: BT_READONLY_REDIS_URL and BT_READONLY_REDIS_TOKEN are not both set in .env.local.\n" +
      "Why: this script only ever uses the database's read-only key, and it has not been pasted in yet.\n" +
      "Next: in Vercel > booster-tutor > Storage > the Redis store, copy KV_REST_API_URL and KV_REST_API_READ_ONLY_TOKEN into those two lines of .env.local.",
  );
}
if (!/^https:\/\//.test(url)) {
  stop("Can't look up practice results: BT_READONLY_REDIS_URL is not an https address.\nNext: paste the value of KV_REST_API_URL (it starts with https://) into .env.local.");
}

/** One command over Upstash's REST API. Returns { result } or { error }. */
async function send(command) {
  let res;
  try {
    res = await fetch(url, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(command) });
  } catch (e) {
    stop(`Can't reach the database: ${e instanceof Error ? e.message : String(e)}.\nWhy: no connection, or the address in BT_READONLY_REDIS_URL is wrong.\nNext: check the connection, then the address in .env.local.`, 1);
  }
  const body = await res.json().catch(() => null);
  if (body && typeof body === "object" && "result" in body) return { result: body.result };
  return { error: String(body?.error ?? `HTTP ${res.status}`), status: res.status };
}

// Layer 2: a read-only token may not ask this; a full-access one may.
const who = await send(["ACL", "WHOAMI"]);
if ("result" in who) {
  stop(
    "Refusing to run: BT_READONLY_REDIS_TOKEN is a FULL-ACCESS key, not the read-only one.\n" +
      "Why: this script must never hold a key that can change the live data.\n" +
      "Next: replace it in .env.local with the value of KV_REST_API_READ_ONLY_TOKEN.",
  );
}
if (who.status === 401 || /unauthori[sz]ed|invalid token|wrongpass/i.test(who.error)) {
  stop("The database did not accept the key in BT_READONLY_REDIS_TOKEN.\nWhy: it was mistyped, cut short, or the key has been replaced since.\nNext: copy KV_REST_API_READ_ONLY_TOKEN again into .env.local.", 1);
}
if (!/noperm|permission|not allowed|not permitted|read.?only/i.test(who.error)) {
  stop(`Stopped before reading anything: the database gave an answer this script does not know (${who.error}).\nWhy: it could not confirm the key is read-only.\nNext: check scripts/rules-questions/results.mjs against Upstash's current behaviour.`, 1);
}

async function read(command) {
  const r = await send(command);
  if ("error" in r) stop(`The database refused ${command[0]}: ${r.error}.\nWhy: the read-only key may not cover it, or the database is paused.\nNext: open the store in Vercel > Storage and check it is active.`, 1);
  return r.result;
}

const owner = await read(["GET", "auth:owner"]);
if (typeof owner !== "string" || !/^[\w-]{1,64}$/.test(owner)) {
  stop("No owner account is recorded in this database.\nWhy: this may be a different database from the live app's.\nNext: check that the address in .env.local is the booster-tutor store's.", 1);
}

// HGETALL comes back as a flat [field, value, field, value, ...] list, values as JSON text.
const flat = (await read(["HGETALL", `ud:${owner}:practice`])) ?? [];
const stored = {};
for (let i = 0; i + 1 < flat.length; i += 2) {
  try {
    stored[flat[i]] = typeof flat[i + 1] === "string" ? JSON.parse(flat[i + 1]) : flat[i + 1];
  } catch {
    // An entry that isn't JSON is not one of ours: leave it out.
  }
}

const bank = JSON.parse(readFileSync(join(here, "..", "..", "src", "data", "rules-practice.json"), "utf8"));
const summary = summarize(bank, stored);
console.log(process.argv.includes("--json") ? JSON.stringify(summary, null, 2) : report(summary));
