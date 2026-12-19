/**
 * Win rates for Arena's Powered Cube, from 17Lands' public game data, for the cards in My cube:
 *
 *   node scripts/build-cube-win-rates.mjs <game_data_public.Cube_-_Powered.*.csv.gz> [more files]
 *
 * -> src/data/cube-win-rates.json (committed; the app reads only that)
 *
 * Run by hand, not by the Vercel build: 17Lands asks tools to use the files on
 * https://www.17lands.com/public_datasets (CC BY 4.0, credit 17Lands) and not to call their site
 * automatically. Download the PremierDraft and TradDraft "Game Data" files for "Cube - Powered"
 * there when they're updated, then run this.
 *
 * The number is 17Lands' "win rate in hand": of the games where the card was in the opening hand or
 * drawn later, the share that were won. `average` is the same figure over every card that isn't a
 * basic land, so a card's difference from it says how it did against the cube's typical card.
 */
import { createReadStream, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createInterface } from "node:readline";
import { createGunzip } from "node:zlib";

const BASICS = new Set(["Plains", "Island", "Swamp", "Mountain", "Forest"]);

/** One CSV line into fields ("a, b" in quotes stays whole; "" inside quotes is a quote). */
export function csvFields(line) {
  if (!line.includes('"')) return line.split(",");
  const out = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch !== '"') field += ch;
      else if (line[i + 1] === '"') (field += '"'), i++;
      else quoted = false;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") out.push(field), (field = "");
    else field += ch;
  }
  out.push(field);
  return out;
}

/** Adds one file's lines (an async iterable, header first) into `tally`. */
export async function tallyGames(lines, tally) {
  let cards = null;
  let won = -1;
  let time = -1;
  let width = 0;
  for await (const line of lines) {
    if (!line) continue;
    const f = csvFields(line);
    if (!cards) {
      won = f.indexOf("won");
      time = f.indexOf("game_time");
      const drawn = new Map(f.map((h, i) => [h, i]).filter(([h]) => h.startsWith("drawn_")));
      cards = f
        .map((h, i) => [h, i])
        .filter(([h]) => h.startsWith("opening_hand_"))
        .map(([h, i]) => ({ name: h.slice("opening_hand_".length), hand: i, drawn: drawn.get(`drawn_${h.slice("opening_hand_".length)}`) }));
      if (won < 0 || time < 0 || !cards.length || cards.some((c) => c.drawn === undefined))
        throw new Error("This isn't a 17Lands game data file as expected (no won / game_time / opening_hand_ / drawn_ columns). Their format may have changed.");
      width = f.length;
      continue;
    }
    if (f.length !== width) throw new Error(`Row ${tally.games + 1} has ${f.length} fields, not ${width}: the file may be cut short. Download it again.`);
    const win = f[won] === "True";
    if (!win && f[won] !== "False") throw new Error(`Row ${tally.games + 1}: "won" is "${f[won]}", not True or False.`);
    tally.games++;
    const day = f[time].slice(0, 10);
    if (!tally.from || day < tally.from) tally.from = day;
    if (!tally.to || day > tally.to) tally.to = day;
    for (const c of cards) {
      const n = Number(f[c.hand]) + Number(f[c.drawn]);
      if (!n) continue;
      const t = tally.cards.get(c.name) ?? { seen: 0, won: 0 };
      t.seen += n;
      if (win) t.won += n;
      tally.cards.set(c.name, t);
    }
  }
  return tally;
}

export const newTally = () => ({ games: 0, from: "", to: "", cards: new Map() });

/** Rounded to a tenth of a percentage point. */
const pct = (won, seen) => Math.round((won / seen) * 1000) / 10;

/** What the app stores: the average, and [win rate %, times seen] per card name. */
export function summarize(tally) {
  let seen = 0;
  let won = 0;
  const cards = {};
  for (const [name, t] of [...tally.cards].sort((a, b) => a[0].localeCompare(b[0]))) {
    if (BASICS.has(name)) continue;
    seen += t.seen;
    won += t.won;
    cards[name] = [pct(t.won, t.seen), t.seen];
  }
  return { from: tally.from, to: tally.to, games: tally.games, average: pct(won, seen), cards };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const files = process.argv.slice(2);
  if (!files.length) {
    console.error("Give the downloaded 17Lands game data files (.csv.gz). See the top of this script.");
    process.exit(1);
  }
  const all = newTally();
  for (const file of files) {
    const before = all.games;
    await tallyGames(createInterface({ input: createReadStream(file).pipe(createGunzip()), crlfDelay: Infinity }), all);
    console.log(`${file}: ${all.games - before} games`);
  }
  const out = summarize(all);
  const path = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "data", "cube-win-rates.json");
  writeFileSync(path, JSON.stringify(out) + "\n");
  console.log(`${out.games} games, ${out.from} to ${out.to}; average ${out.average}%; ${Object.keys(out.cards).length} cards -> ${path}`);
}
