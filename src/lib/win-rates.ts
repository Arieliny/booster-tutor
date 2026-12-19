import main from "../data/cube-win-rates.json";
import extra from "../data/cube-win-rates-extra.json";
import type { ReviewCard } from "./cube-review";

/**
 * How My cube's cards did in Arena's Powered Cube, from 17Lands (Ari, 2026-12-19). The number is
 * 17Lands' "win rate in hand": of the games where the card was in the opening hand or drawn, the
 * share won. Always shown next to how far that is from the cube's average card, because the average
 * isn't 50% (17Lands' players win more than they lose).
 *
 * Two tables, each with its OWN average, so a card is only ever compared with its own games:
 *   - cube-win-rates.json: every game in 17Lands' public file (scripts/build-cube-win-rates.mjs).
 *   - cube-win-rates-extra.json: every card that file doesn't have (Arena added them in later
 *     runs), in My cube or not, read by hand from 17Lands' Card Data page (Cube - Powered, PremierDraft, All Time). Not automated:
 *     17Lands asks tools not to call their site. Drop this file once their public file covers them.
 */
export const WIN_RATE_SOURCE = "https://www.17lands.com/card_data?expansion=Cube+-+Powered&format=PremierDraft";

/** Below this many games 17Lands doesn't show a win rate either: too much luck in it. */
export const MIN_GAMES = 500;

export interface WinRate {
  /** Win rate in hand, in percent. */
  pct: number;
  /** Games it was in hand. */
  games: number;
  average: number;
  /** pct minus average, in percentage points. */
  diff: number;
  /** Too few games to trust: lists leave it out. */
  few: boolean;
  /** When the games were played, for people. */
  when: string;
}

const month = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", timeZone: "UTC" });

/** "Oct–Nov 2025", or "Dec 2025–Jan 2026" across a new year. */
export function monthRange(from: string, to: string): string {
  const [y1, y2] = [from.slice(0, 4), to.slice(0, 4)];
  if (y1 !== y2) return `${month(from)} ${y1}–${month(to)} ${y2}`;
  return from.slice(0, 7) === to.slice(0, 7) ? `${month(from)} ${y1}` : `${month(from)}–${month(to)} ${y1}`;
}

/** The average card in the main table, for the line that explains the numbers. */
export const WIN_RATE_AVERAGE = main.average;

const key = (name: string) => name.split(" // ")[0].toLowerCase();

const byName = new Map<string, WinRate>();
function load(table: { average: number; cards: Record<string, number[]> }, when: string) {
  for (const [name, [pct, games]] of Object.entries(table.cards)) {
    if (byName.has(key(name))) continue;
    const diff = Math.round((pct - table.average) * 10) / 10;
    byName.set(key(name), { pct, games, average: table.average, diff, few: games < MIN_GAMES, when });
  }
}
load(main, monthRange(main.from, main.to));
load(extra, `every run up to ${month(extra.readOn)} ${extra.readOn.slice(0, 4)}`);

/** A card's win rate, by its name or the name on Arena's copy (`aka`); undefined when 17Lands has no games with it. */
export function winRate(c: Pick<ReviewCard, "name" | "aka">): WinRate | undefined {
  return byName.get(key(c.name)) ?? (c.aka ? byName.get(key(c.aka)) : undefined);
}

/** "+7.7", "−2.4", "0.0" (a real minus sign). */
export const signed = (n: number) => (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n).toFixed(1);

/** For sorting by win rate: how far above average, or undefined (listed last) without enough games. */
export function winRateRank(c: Pick<ReviewCard, "name" | "aka">): number | undefined {
  const w = winRate(c);
  return w && !w.few ? w.diff : undefined;
}
