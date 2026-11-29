import { isLastRoom, type DungeonKey } from "./dungeons";

/**
 * The life counter's game state: pure functions, no React, so it's testable.
 *
 * Every change returns a new Game and records a history entry holding the
 * affected players as they were BEFORE the change, so undo is just "put them
 * back". Quick repeated taps on the same thing merge into one entry (−3, not
 * −1 −1 −1), and undo takes back the whole merged change.
 */

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;
/** The usual totals; New game also takes a custom number. */
export const STARTING_LIFE = [20, 40];
/** Taps on the same thing this close together become one history entry. */
export const MERGE_MS = 4000;
const MAX_HISTORY = 200;

export type CounterKey =
  | "poison"
  | "energy"
  | "experience"
  | "tax"
  | "speed"
  | "storm"
  | "custom1"
  | "custom2"
  | "custom3"
  | "custom4"
  | "manaW"
  | "manaU"
  | "manaB"
  | "manaR"
  | "manaG"
  | "manaC";
/** Each counter's symbol: names from components/Icon.tsx. */
export type CounterIcon = "phyrexian" | "energy" | "star" | "coins" | "gauge" | "storm" | CustomIcon;
/** The symbols a custom counter can have. */
export type CustomIcon = "chest" | "food" | "search" | "droplet" | "map" | "flame" | "ticket" | "rad" | "sparkle";
export type CustomKey = "custom1" | "custom2" | "custom3" | "custom4";
/** What a custom counter counts this game: its name and symbol. */
export interface CustomDef {
  name: string;
  icon: CustomIcon;
}
/** Ready-made custom counters: the things tables count most (Ari, 2026-11-03). */
export const CUSTOM_PRESETS: CustomDef[] = [
  { name: "Treasure", icon: "chest" },
  { name: "Food", icon: "food" },
  { name: "Clue", icon: "search" },
  { name: "Blood", icon: "droplet" },
  { name: "Map", icon: "map" },
  { name: "Prowess", icon: "flame" },
  { name: "Tickets", icon: "ticket" },
  { name: "Rad", icon: "rad" },
];
export const CUSTOM_ICONS: CustomIcon[] = ["chest", "food", "search", "droplet", "map", "flame", "ticket", "rad", "sparkle"];
/** Counters this version no longer has of its own (now custom presets); stripped from saved games (parseGame). */
const RETIRED_COUNTERS = ["ticket", "rad"];
/**
 * Player counters, each with its symbol: an icon (`icons` lists the ones a
 * player can switch between, default first; none has a choice now), or for
 * unspent mana a mana pip. Custom counters get
 * their name and symbol from the game (Game.custom).
 */
export interface CounterDef {
  key: CounterKey;
  label: string;
  icon?: CounterIcon;
  icons?: CounterIcon[];
  /** Mana counters: the mana symbol (W, U, B, R, G, C) shown instead of an icon. */
  pip?: string;
  /** A custom counter: named by the player (see CUSTOM_PRESETS). */
  custom?: true;
  step?: number;
  lethal?: number;
  max?: number;
}

export const COUNTERS: CounterDef[] = [
  // Poison is the Phyrexian symbol only: the droplet it could switch to is Blood's (Ari 2026-11-29).
  { key: "poison", label: "Poison", icon: "phyrexian", lethal: 10 },
  // The energy symbol, drawn in the app's own line style rather than Scryfall's black card symbol.
  { key: "energy", label: "Energy", icon: "energy" },
  { key: "experience", label: "Experience", icon: "star" },
  // Each cast of the commander costs 2 more.
  { key: "tax", label: "Commander tax", icon: "coins", step: 2 },
  // Speed (Aetherdrift) tops out at 4.
  { key: "speed", label: "Speed", icon: "gauge", max: 4 },
  { key: "storm", label: "Storm count", icon: "storm" },
  // Four slots the player names (Treasure, Food, ...): the grid stays even at ten.
  { key: "custom1", label: "Custom 1", icon: "sparkle", custom: true },
  { key: "custom2", label: "Custom 2", icon: "sparkle", custom: true },
  { key: "custom3", label: "Custom 3", icon: "sparkle", custom: true },
  { key: "custom4", label: "Custom 4", icon: "sparkle", custom: true },
  // Unspent (floating) mana, one counter per color plus colorless.
  { key: "manaW", label: "White mana", pip: "W" },
  { key: "manaU", label: "Blue mana", pip: "U" },
  { key: "manaB", label: "Black mana", pip: "B" },
  { key: "manaR", label: "Red mana", pip: "R" },
  { key: "manaG", label: "Green mana", pip: "G" },
  { key: "manaC", label: "Colorless mana", pip: "C" },
];

export type MarkerKey = "monarch" | "initiative";
export const MARKERS: { key: MarkerKey; label: string }[] = [
  { key: "monarch", label: "Monarch" },
  { key: "initiative", label: "Initiative" },
];

export type ColorKey = "orange" | "blue" | "black" | "red" | "green" | "pink" | "gray";
/**
 * Bright, solid seat colors; `ink` is the text color that reads on each.
 * All of them take white text (the cream "white" and "gold" that needed dark
 * text were swapped for orange and pink; old games are moved over in parseGame).
 */
export const COLORS: { key: ColorKey; label: string; hex: string; ink: string }[] = [
  { key: "orange", label: "Orange", hex: "#EA580C", ink: "#ffffff" },
  { key: "blue", label: "Blue", hex: "#2E7CF6", ink: "#ffffff" },
  { key: "black", label: "Purple", hex: "#8E4EC6", ink: "#ffffff" },
  { key: "red", label: "Red", hex: "#E5484D", ink: "#ffffff" },
  { key: "green", label: "Green", hex: "#1FA463", ink: "#ffffff" },
  { key: "pink", label: "Pink", hex: "#DB2777", ink: "#ffffff" },
  { key: "gray", label: "Gray", hex: "#64748B", ink: "#ffffff" },
];
/** Colors from before the swap. */
const RETIRED_COLORS: Record<string, ColorKey> = { white: "pink", gold: "orange" };
export const colorHex = (c: ColorKey) => COLORS.find((x) => x.key === c)?.hex ?? "#64748B";
export const colorInk = (c: ColorKey) => COLORS.find((x) => x.key === c)?.ink ?? "#ffffff";
/** Seat colors for a new game, in seat order (then any other free color). */
const SEAT_COLORS: ColorKey[] = ["blue", "red", "green", "black", "orange", "pink"];

/**
 * A different color for every seat: seats keep last game's color when no
 * earlier seat has it, and the rest (new seats, or a clash) get their usual
 * seat color, or the first color nobody has yet when that's taken. There are more colors than seats, so one is always free.
 */
export function seatColors(count: number, previous: (ColorKey | undefined)[] = []): ColorKey[] {
  const out: (ColorKey | undefined)[] = [];
  const used = new Set<ColorKey>();
  for (let i = 0; i < count; i++) {
    const c = previous[i];
    if (c && COLORS.some((x) => x.key === c) && !used.has(c)) {
      out[i] = c;
      used.add(c);
    }
  }
  const free = [...SEAT_COLORS, ...COLORS.map((x) => x.key)].filter((c, k, all) => all.indexOf(c) === k);
  for (let i = 0; i < count; i++) {
    if (out[i]) continue;
    // The seat's usual color if it's free, otherwise the first one nobody has.
    const c = (!used.has(SEAT_COLORS[i]) && SEAT_COLORS[i]) || free.find((x) => !used.has(x)) || "gray";
    out[i] = c;
    used.add(c);
  }
  return out as ColorKey[];
}

export interface Player {
  life: number;
  color: ColorKey;
  /** What this player is called at the table (empty or missing: the seat's name). Kept from game to game, like the color. */
  name?: string;
  /** This deck has two commanders (partners, a Background, a Doctor's companion): opponents track damage from each. */
  partners?: boolean;
  /** Only counters that have been added to this player appear here. */
  counters: Partial<Record<CounterKey, number>>;
  /** Commander damage taken, by the seat it came from. */
  cmdr: Partial<Record<number, number>>;
  /** Commander damage taken from a seat's SECOND commander (only seats with partners). */
  cmdr2?: Partial<Record<number, number>>;
  /** The dungeon room this player is in, if any. */
  dungeon?: { key: DungeonKey; room: string };
  /** Dungeons completed this game. */
  completed?: number;
  /** How many times the Ring has tempted this player (its abilities: the first four). */
  ring?: number;
  /** The city's blessing (Ascend): once a player has it, it stays. */
  blessing?: boolean;
  /** Emblems this player has, by name (see emblems.ts); the same one can be there twice. */
  emblems?: string[];
  /** The Enduring Story (storied: three permanents that are artifacts, Sagas and/or legendary). Once a player has it, it stays. */
  story?: boolean;
  /** Out of the game (eliminated): the card dims, life taps are off, opponents stop tracking their commanders. */
  out?: boolean;
}

export type EntryKind = "life" | "set" | "counter" | "cmdr" | "marker" | "color" | "dungeon" | "ring" | "blessing" | "emblem" | "story" | "out";

/** The round timer: a clock that survives a reload, with an optional countdown (a store round). */
export interface Timer {
  /** When it was last started (epoch ms), while running. */
  running?: number;
  /** Time counted before that, ms. */
  elapsed: number;
  /** A countdown, ms, if one was set. */
  limit?: number;
}

export interface Entry {
  t: number;
  /** The player it happened to. */
  p: number;
  kind: EntryKind;
  key?: CounterKey | MarkerKey;
  /** Dungeon moves: the room entered, or "" for a completed dungeon. */
  room?: string;
  /** Emblems: which one was added or removed. */
  name?: string;
  /** Commander damage that also took life. */
  withLife?: boolean;
  /** Commander damage: the seat it came from. */
  from?: number;
  /** Commander damage from that seat's second commander. */
  second?: boolean;
  /** Net change (life, counter or commander damage); for "set", the new life. */
  d: number;
  /** The players this changed, as they were before it. */
  before: { i: number; player: Player }[];
  markersBefore?: Partial<Record<MarkerKey, number>>;
}

export interface Game {
  v: 2;
  start: number;
  players: Player[];
  /** Who holds each table-wide marker, by seat. */
  markers: Partial<Record<MarkerKey, number>>;
  /** Symbols picked for counters that have a choice (e.g. poison: Phyrexian or droplet). */
  icons?: Partial<Record<CounterKey, CounterIcon>>;
  /** What the custom counters count this game (kept for the next one, like `icons`). */
  custom?: Partial<Record<CustomKey, CustomDef>>;
  /** Day or night, once a card has started it (it's never neither again that game). */
  dayNight?: DayNight;
  /** The round timer, once it has been used. */
  timer?: Timer;
  history: Entry[];
}

export type DayNight = "day" | "night";

export function newGame(count: number, start: number, previous?: Game): Game {
  const n = Math.min(MAX_PLAYERS, Math.max(MIN_PLAYERS, Math.round(count)));
  const colors = seatColors(n, previous?.players.map((p) => p.color));
  return {
    v: 2,
    start,
    // Seats keep the colors (and names, and whether they run partners) they had last game; added seats get colors nobody has.
    players: Array.from({ length: n }, (_, i) => ({
      life: start,
      color: colors[i],
      ...(previous?.players[i]?.name && { name: previous.players[i].name }),
      ...(previous?.players[i]?.partners && { partners: true }),
      counters: {},
      cmdr: {},
    })),
    markers: {},
    // The symbols picked, and what the custom counters count, carry over to the next game.
    ...(previous?.icons && { icons: { ...previous.icons } }),
    ...(previous?.custom && { custom: { ...previous.custom } }),
    // A countdown stays set (a store's rounds are all the same length); the clock itself starts over.
    ...(previous?.timer?.limit && { timer: { elapsed: 0, limit: previous.timer.limit } }),
    history: [],
  };
}

/** True when nothing has happened yet this game (safe to replace without asking). */
export function untouched(g: Game): boolean {
  return g.history.every((e) => e.kind === "color");
}

const clone = (p: Player): Player => ({
  ...p,
  counters: { ...p.counters },
  cmdr: { ...p.cmdr },
  ...(p.cmdr2 && { cmdr2: { ...p.cmdr2 } }),
  ...(p.dungeon && { dungeon: { ...p.dungeon } }),
  ...(p.emblems && { emblems: [...p.emblems] }),
});

/** Apply a change to some players, recording (or merging into) a history entry. */
function record(
  g: Game,
  entry: Omit<Entry, "before" | "markersBefore" | "t">,
  touched: number[],
  change: (players: Player[], markers: Partial<Record<MarkerKey, number>>) => void,
  now: number,
  mergeable: boolean,
  snapMarkers = false,
): Game {
  const players = g.players.map(clone);
  const markers = { ...g.markers };
  change(players, markers);

  const last = g.history[g.history.length - 1];
  const merge =
    mergeable &&
    last &&
    now - last.t <= MERGE_MS &&
    last.p === entry.p &&
    last.kind === entry.kind &&
    last.key === entry.key &&
    last.from === entry.from &&
    last.second === entry.second;
  const history = merge
    ? [...g.history.slice(0, -1), { ...last, t: now, d: last.d + entry.d }]
    : [
        ...g.history,
        {
          ...entry,
          t: now,
          before: touched.map((i) => ({ i, player: clone(g.players[i]) })),
          ...((entry.kind === "marker" || snapMarkers) && { markersBefore: { ...g.markers } }),
        },
      ].slice(-MAX_HISTORY);
  return { ...g, players, markers, history };
}

export function changeLife(g: Game, p: number, by: number, now = Date.now()): Game {
  if (!by) return g;
  return record(g, { p, kind: "life", d: by }, [p], (ps) => void (ps[p].life += by), now, true);
}

/** "Your life total becomes N." */
export function setLife(g: Game, p: number, life: number, now = Date.now()): Game {
  if (!Number.isFinite(life) || life === g.players[p].life) return g;
  const v = Math.round(life);
  return record(g, { p, kind: "set", d: v }, [p], (ps) => void (ps[p].life = v), now, false);
}

/** Show a counter on a player (at 0) without changing anything else. */
/**
 * The most counter rows (counters and unspent mana) a life card shows under
 * the total, by how big the cards are: 6 in a 1v1, 4 with 3-4 players, 2 with
 * 5-6 (more get cut off at the edges of those small cards). Commander damage
 * has its own one-line strip and doesn't count.
 */
export function maxTracked(players: number): number {
  return players <= 2 ? 6 : players <= 4 ? 4 : 2;
}

/** How many counter rows this player's card shows under the total. */
export function trackedCount(pl: Player): number {
  return Object.keys(pl.counters).length;
}

export function addCounter(g: Game, p: number, key: CounterKey): Game {
  if (g.players[p].counters[key] !== undefined || trackedCount(g.players[p]) >= maxTracked(g.players.length)) return g;
  const players = g.players.map((pl, i) => (i === p ? { ...pl, counters: { ...pl.counters, [key]: 0 } } : pl));
  return { ...g, players };
}

export function removeCounter(g: Game, p: number, key: CounterKey): Game {
  const players = g.players.map((pl, i) => {
    if (i !== p) return pl;
    const counters = { ...pl.counters };
    delete counters[key];
    return { ...pl, counters };
  });
  return { ...g, players };
}

export function changeCounter(g: Game, p: number, key: CounterKey, by: number, now = Date.now()): Game {
  const cur = g.players[p].counters[key] ?? 0;
  const max = COUNTERS.find((c) => c.key === key)?.max ?? Infinity;
  const by2 = Math.min(max - cur, Math.max(-cur, by)); // counters don't go below 0 (or past a cap)
  if (!by2) return g;
  return record(g, { p, kind: "counter", key, d: by2 }, [p], (ps) => void (ps[p].counters[key] = cur + by2), now, true);
}

/** Whether p's card shows its commander damage strip. */
export const tracksCmdr = (pl: Player): boolean => Object.keys(pl.cmdr).length > 0;

/**
 * Show or hide p's commander damage: one strip with every opponent (at 0, or
 * what they'd already dealt). Hiding it clears the numbers.
 */
export function setCmdrTracking(g: Game, p: number, on: boolean): Game {
  if (on === tracksCmdr(g.players[p])) return g;
  return {
    ...g,
    players: g.players.map((pl, i) => {
      if (i !== p) return pl;
      if (!on) return { ...pl, cmdr: {} };
      const cmdr: Player["cmdr"] = {};
      g.players.forEach((_, j) => {
        if (j !== p) cmdr[j] = pl.cmdr[j] ?? 0;
      });
      return { ...pl, cmdr };
    }),
  };
}

/**
 * Commander damage to p from seat `from` (its second commander with `second`:
 * each of a pair counts to 21 on its own). With `takesLife` (a setting, off by
 * default) it's also taken off p's life; otherwise players adjust life themselves.
 */
export function changeCmdr(g: Game, p: number, from: number, by: number, now = Date.now(), takesLife = false, second = false): Game {
  const cur = (second ? g.players[p].cmdr2?.[from] : g.players[p].cmdr[from]) ?? 0;
  const by2 = Math.max(-cur, by);
  if (!by2) return g;
  return record(
    g,
    { p, kind: "cmdr", from, d: by2, ...(takesLife && { withLife: true }), ...(second && { second: true }) },
    [p],
    (ps) => {
      if (second) ps[p].cmdr2 = { ...ps[p].cmdr2, [from]: cur + by2 };
      else ps[p].cmdr[from] = cur + by2;
      if (takesLife) ps[p].life -= by2;
    },
    now,
    true,
  );
}

/** p's deck has two commanders (or one again). Not a game action: no history. */
export function setPartners(g: Game, p: number, on: boolean): Game {
  if (on === !!g.players[p].partners) return g;
  return {
    ...g,
    players: g.players.map((pl, i) => {
      if (i !== p) return pl;
      const out = { ...pl };
      if (on) out.partners = true;
      else delete out.partners;
      return out;
    }),
  };
}

/** What seat i is called when nobody has named it. */
export function seatName(count: number, i: number): string {
  return count === 2 ? (i === 0 ? "You" : "Opponent") : `P${i + 1}`;
}

export const MAX_NAME = 16;

/** The player's name at the table: what they typed, or their seat's name. */
export function playerName(g: Pick<Game, "players">, i: number): string {
  return g.players[i]?.name?.trim() || seatName(g.players.length, i);
}

/** Name p (empty: back to the seat's name). Not a game action: no history. */
export function setName(g: Game, p: number, name: string): Game {
  const clean = name.replace(/\s+/g, " ").trim().slice(0, MAX_NAME);
  if (clean === (g.players[p].name ?? "")) return g;
  return {
    ...g,
    players: g.players.map((pl, i) => {
      if (i !== p) return pl;
      const out = { ...pl };
      if (clean) out.name = clean;
      else delete out.name;
      return out;
    }),
  };
}

/** p takes a table-wide marker (from whoever had it). No change if p already has it. */
export function giveMarker(g: Game, p: number, key: MarkerKey, now = Date.now()): Game {
  if (g.markers[key] === p) return g;
  return record(g, { p, kind: "marker", key, d: 1 }, [], (_, m) => void (m[key] = p), now, false);
}

/**
 * Move p into a dungeon room (entering the dungeon if it's the first room).
 * Venturing into Undercity happens through the initiative, so with
 * `takeInitiative` p also takes it, in the same history entry (one undo).
 */
export function enterRoom(g: Game, p: number, key: DungeonKey, room: string, now = Date.now(), takeInitiative = false): Game {
  const take = takeInitiative && g.markers.initiative !== p;
  return record(
    g,
    { p, kind: "dungeon", room, d: 0 },
    [p],
    (ps, m) => {
      ps[p].dungeon = { key, room };
      if (take) m.initiative = p;
    },
    now,
    false,
    take,
  );
}

/** p finished the last room: the dungeon is removed and counts as completed. */
export function completeDungeon(g: Game, p: number, now = Date.now()): Game {
  const cur = g.players[p].dungeon;
  if (!cur || !isLastRoom(cur.key, cur.room)) return g;
  return record(
    g,
    { p, kind: "dungeon", room: "", d: 1 },
    [p],
    (ps) => {
      delete ps[p].dungeon;
      ps[p].completed = (ps[p].completed ?? 0) + 1;
    },
    now,
    false,
  );
}

/** The Ring tempts p: its emblem gains its next ability (counting on past four, for cards that ask how many times). */
export function temptRing(g: Game, p: number, now = Date.now()): Game {
  return record(g, { p, kind: "ring", d: 1 }, [p], (ps) => void (ps[p].ring = (ps[p].ring ?? 0) + 1), now, false);
}

/** Give p the city's blessing, or take it back (a mistap). */
export function setBlessing(g: Game, p: number, on: boolean, now = Date.now()): Game {
  if (on === !!g.players[p].blessing) return g;
  return record(
    g,
    { p, kind: "blessing", d: on ? 1 : -1 },
    [p],
    (ps) => {
      if (on) ps[p].blessing = true;
      else delete ps[p].blessing;
    },
    now,
    false,
  );
}

/**
 * p is out of the game (or back in). Going out releases the monarch or the
 * initiative if p held it, for the table to give out again (the rules pass
 * it to the active player, whom the counter doesn't track).
 */
export function setOut(g: Game, p: number, on: boolean, now = Date.now()): Game {
  if (on === !!g.players[p].out) return g;
  return record(
    g,
    { p, kind: "out", d: on ? 1 : -1 },
    [p],
    (ps, m) => {
      if (on) {
        ps[p].out = true;
        for (const { key } of MARKERS) if (m[key] === p) delete m[key];
      } else delete ps[p].out;
    },
    now,
    false,
    true,
  );
}

// ---------------------------------------------------------------- the round timer

/** Time on the clock, ms. */
export function timerElapsed(t: Timer | undefined, now = Date.now()): number {
  return t ? t.elapsed + (t.running ? Math.max(0, now - t.running) : 0) : 0;
}

/** Not game actions (no history): the clock is bookkeeping around the game. */
export function startTimer(g: Game, now = Date.now()): Game {
  if (g.timer?.running) return g;
  return { ...g, timer: { ...g.timer, elapsed: g.timer?.elapsed ?? 0, running: now } };
}

export function pauseTimer(g: Game, now = Date.now()): Game {
  if (!g.timer?.running) return g;
  return { ...g, timer: { elapsed: timerElapsed(g.timer, now), ...(g.timer.limit && { limit: g.timer.limit }) } };
}

export function resetTimer(g: Game): Game {
  if (!g.timer) return g;
  return { ...g, timer: { elapsed: 0, ...(g.timer.limit && { limit: g.timer.limit }) } };
}

/** Set (or clear) the countdown; the clock keeps going as it was. */
export function setTimerLimit(g: Game, ms: number | undefined): Game {
  const t = g.timer ?? { elapsed: 0 };
  return { ...g, timer: { elapsed: t.elapsed, ...(t.running && { running: t.running }), ...(ms && { limit: ms }) } };
}

/** "12:05", or "1:02:05" past an hour; a countdown past zero shows how far over ("−0:42"). */
export function formatClock(ms: number): string {
  const neg = ms < 0;
  const s = Math.round(Math.abs(ms) / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const pad = (n: number) => String(n).padStart(2, "0");
  return (neg ? "−" : "") + (h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`);
}

/** Give p the Enduring Story, or take it back (a mistap). */
export function setStory(g: Game, p: number, on: boolean, now = Date.now()): Game {
  if (on === !!g.players[p].story) return g;
  return record(
    g,
    { p, kind: "story", d: on ? 1 : -1 },
    [p],
    (ps) => {
      if (on) ps[p].story = true;
      else delete ps[p].story;
    },
    now,
    false,
  );
}

/** p gets an emblem (another copy if they already have it: they stack). */
export function addEmblem(g: Game, p: number, name: string, now = Date.now()): Game {
  return record(g, { p, kind: "emblem", name, d: 1 }, [p], (ps) => void (ps[p].emblems = [...(ps[p].emblems ?? []), name]), now, false);
}

/** Take one copy of an emblem off p. */
export function removeEmblem(g: Game, p: number, name: string, now = Date.now()): Game {
  const at = g.players[p].emblems?.indexOf(name) ?? -1;
  if (at < 0) return g;
  return record(
    g,
    { p, kind: "emblem", name, d: -1 },
    [p],
    (ps) => {
      const left = ps[p].emblems!.filter((_, k) => k !== at);
      if (left.length) ps[p].emblems = left;
      else delete ps[p].emblems;
    },
    now,
    false,
  );
}

/** Day, night, or back to neither (a mistap). Table-wide, flipped by hand; not in the history. */
export function setDayNight(g: Game, to: DayNight | undefined): Game {
  if (g.dayNight === to) return g;
  const out = { ...g, dayNight: to };
  if (!to) delete out.dayNight;
  return out;
}

/** Give a table-wide marker to p, or take it back if p already has it. */
export function toggleMarker(g: Game, p: number, key: MarkerKey, now = Date.now()): Game {
  const holds = g.markers[key] === p;
  return record(
    g,
    { p, kind: "marker", key, d: holds ? -1 : 1 },
    [],
    (_, m) => {
      if (holds) delete m[key];
      else m[key] = p;
    },
    now,
    false,
  );
}

export const isCustomKey = (key: CounterKey): key is CustomKey => /^custom[1-4]$/.test(key);

/** The symbol a counter shows in this game (a custom one: whatever it was set to count). */
export function counterIcon(g: Pick<Game, "icons" | "custom">, key: CounterKey): CounterIcon {
  if (isCustomKey(key)) return g.custom?.[key]?.icon ?? "sparkle";
  const def = COUNTERS.find((c) => c.key === key);
  // A choice only counts while the counter still offers it (old games may hold poison's retired droplet).
  const chosen = g.icons?.[key];
  return chosen && def?.icons?.includes(chosen) ? chosen : (def?.icon ?? "star");
}

/** What a counter is called in this game (a custom one: its name, or "Custom N" until it's set). */
export function counterLabel(g: Pick<Game, "custom">, key: CounterKey): string {
  if (isCustomKey(key) && g.custom?.[key]?.name) return g.custom[key]!.name;
  return COUNTERS.find((c) => c.key === key)?.label ?? key;
}

export const MAX_COUNTER_NAME = 14;

/** Set what a custom counter counts (a preference, not a game action: no history). */
export function setCustom(g: Game, key: CustomKey, def: CustomDef): Game {
  const name = def.name.replace(/\s+/g, " ").trim().slice(0, MAX_COUNTER_NAME);
  if (!name) return g;
  return { ...g, custom: { ...g.custom, [key]: { name, icon: def.icon } } };
}

/** Pick a counter's symbol (a preference, not a game action: no history). */
export function setCounterIcon(g: Game, key: CounterKey, icon: CounterIcon): Game {
  return { ...g, icons: { ...g.icons, [key]: icon } };
}

export function setColor(g: Game, p: number, color: ColorKey): Game {
  // Two players can't share a color.
  if (g.players.some((pl, i) => i !== p && pl.color === color)) return g;
  // Not a game action: no history entry, and undo never changes colors back.
  return { ...g, players: g.players.map((pl, i) => (i === p ? { ...pl, color } : pl)) };
}

/** Take back the last change (a merged run of taps comes back as one). */
export function undo(g: Game): Game {
  const last = g.history[g.history.length - 1];
  if (!last) return g;
  const players = g.players.map(clone);
  // Put back only what this entry changed (a counter added since stays shown).
  const was = last.before.find((b) => b.i === last.p)?.player;
  const p = players[last.p];
  if (was) {
    if (last.kind === "life" || last.kind === "set") p.life = was.life;
    if (last.kind === "counter" && last.key) p.counters[last.key as CounterKey] = was.counters[last.key as CounterKey] ?? 0;
    if (last.kind === "cmdr" && last.from !== undefined) {
      if (last.second) p.cmdr2 = { ...p.cmdr2, [last.from]: was.cmdr2?.[last.from] ?? 0 };
      else p.cmdr[last.from] = was.cmdr[last.from] ?? 0;
      p.life = was.life;
    }
    if (last.kind === "dungeon") {
      if (was.dungeon) p.dungeon = { ...was.dungeon };
      else delete p.dungeon;
      if (was.completed) p.completed = was.completed;
      else delete p.completed;
    }
    if (last.kind === "ring") {
      if (was.ring) p.ring = was.ring;
      else delete p.ring;
    }
    if (last.kind === "blessing") {
      if (was.blessing) p.blessing = true;
      else delete p.blessing;
    }
    if (last.kind === "story") {
      if (was.story) p.story = true;
      else delete p.story;
    }
    if (last.kind === "out") {
      if (was.out) p.out = true;
      else delete p.out;
    }
    if (last.kind === "emblem") {
      if (was.emblems) p.emblems = [...was.emblems];
      else delete p.emblems;
    }
  }
  return {
    ...g,
    players,
    markers: last.markersBefore ? { ...last.markersBefore } : g.markers,
    history: g.history.slice(0, -1),
  };
}

/** Life after the entry, for the history list. */
export function lifeAfter(g: Game, index: number): number {
  const e = g.history[index];
  const next = g.history.slice(index + 1).find((x) => x.before.some((b) => b.i === e.p));
  return next ? next.before.find((b) => b.i === e.p)!.player.life : g.players[e.p].life;
}

export function rollDice(count: number, sides: number, random = Math.random): number[] {
  return Array.from({ length: count }, () => 1 + Math.floor(random() * sides));
}

/** A saved game, or null if it isn't one we can read (old versions are upgraded). */
export function parseGame(raw: unknown): Game | null {
  if (!raw || typeof raw !== "object") return null;
  const g = raw as Record<string, unknown>;
  // Version 1: two players, { start, life: [you, opponent] }.
  if (g.v === undefined && Array.isArray(g.life) && g.life.length === 2 && typeof g.start === "number") {
    const out = newGame(2, g.start);
    out.players[0].life = Number(g.life[0]);
    out.players[1].life = Number(g.life[1]);
    return out;
  }
  if (g.v !== 2 || !Array.isArray(g.players) || g.players.length < MIN_PLAYERS || g.players.length > MAX_PLAYERS) return null;
  const game = g as unknown as Game;
  // Seats on a retired color (cream "white", "gold") move to its replacement, and
  // counters this version no longer has (tickets, rad) are dropped.
  const stale = (p: Player) => !!RETIRED_COLORS[p.color] || RETIRED_COUNTERS.some((k) => k in p.counters);
  if (!game.players.some(stale)) return game;
  return {
    ...game,
    players: game.players.map((p) => {
      if (!stale(p)) return p;
      const counters = { ...p.counters } as Record<string, number>;
      for (const k of RETIRED_COUNTERS) delete counters[k];
      return { ...p, color: RETIRED_COLORS[p.color] ?? p.color, counters };
    }),
  };
}
