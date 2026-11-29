import { describe, expect, it } from "vitest";
import {
  COUNTERS,
  MERGE_MS,
  addCounter,
  changeCmdr,
  changeCounter,
  changeLife,
  lifeAfter,
  newGame,
  parseGame,
  playerName,
  removeCounter,
  rollDice,
  setColor,
  setLife,
  setName,
  setPartners,
  setStory,
  toggleMarker,
  undo,
  untouched,
} from "../src/lib/life";

const T = 1_000_000;

describe("newGame", () => {
  it("seats 2-6 players at the starting life, clamping the count", () => {
    expect(newGame(4, 20).players.map((p) => p.life)).toEqual([20, 20, 20, 20]);
    expect(newGame(1, 20).players).toHaveLength(2);
    expect(newGame(9, 40).players).toHaveLength(6);
  });

  it("keeps each seat's color from the previous game", () => {
    const g = setColor(newGame(2, 20), 1, "orange");
    expect(newGame(3, 20, g).players.map((p) => p.color)).toEqual(["blue", "orange", "green"]);
  });
});

describe("life changes and history", () => {
  it("merges quick taps on the same player into one entry", () => {
    let g = newGame(2, 20);
    g = changeLife(g, 0, -1, T);
    g = changeLife(g, 0, -1, T + 500);
    g = changeLife(g, 0, -1, T + 1000);
    expect(g.players[0].life).toBe(17);
    expect(g.history).toHaveLength(1);
    expect(g.history[0].d).toBe(-3);
  });

  it("starts a new entry after a pause, or for another player", () => {
    let g = newGame(2, 20);
    g = changeLife(g, 0, -1, T);
    g = changeLife(g, 0, -1, T + MERGE_MS + 1);
    g = changeLife(g, 1, 2, T + MERGE_MS + 2);
    expect(g.history.map((e) => [e.p, e.d])).toEqual([
      [0, -1],
      [0, -1],
      [1, 2],
    ]);
  });

  it("undo takes back a whole merged run", () => {
    let g = newGame(2, 20);
    g = changeLife(g, 1, -5, T);
    g = changeLife(g, 0, -1, T + 1);
    g = changeLife(g, 0, -1, T + 2);
    g = undo(g);
    expect(g.players.map((p) => p.life)).toEqual([20, 15]);
    g = undo(g);
    expect(g.players.map((p) => p.life)).toEqual([20, 20]);
    expect(undo(g)).toBe(g);
  });

  it("setLife records the exact total and undoes back", () => {
    const g = setLife(newGame(2, 20), 0, 7, T);
    expect(g.players[0].life).toBe(7);
    expect(g.history[0].kind).toBe("set");
    expect(undo(g).players[0].life).toBe(20);
    expect(setLife(g, 0, 7, T + 1)).toBe(g); // no change, no entry
  });

  it("lifeAfter reports each entry's resulting total", () => {
    let g = newGame(2, 20);
    g = changeLife(g, 0, -3, T);
    g = changeLife(g, 0, -2, T + MERGE_MS + 1);
    expect([lifeAfter(g, 0), lifeAfter(g, 1)]).toEqual([17, 15]);
  });

  it("untouched is true until something happens (colors don't count)", () => {
    const g = setColor(newGame(2, 20), 0, "red");
    expect(untouched(g)).toBe(true);
    expect(untouched(changeLife(g, 0, 1, T))).toBe(false);
  });
});

describe("counters", () => {
  it("adds a counter at 0, changes it, never below 0, and hides it", () => {
    let g = addCounter(newGame(2, 20), 0, "poison");
    expect(g.players[0].counters.poison).toBe(0);
    expect(g.history).toHaveLength(0);
    g = changeCounter(g, 0, "poison", 3, T);
    expect(g.players[0].counters.poison).toBe(3);
    g = changeCounter(g, 0, "poison", -10, T + MERGE_MS + 1);
    expect(g.players[0].counters.poison).toBe(0);
    expect(g.history.at(-1)!.d).toBe(-3);
    g = removeCounter(g, 0, "poison");
    expect(g.players[0].counters.poison).toBeUndefined();
  });

  it("undoing a life change keeps a counter added since", () => {
    let g = changeLife(newGame(2, 20), 0, -2, T);
    g = addCounter(g, 0, "energy");
    g = undo(g);
    expect(g.players[0].life).toBe(20);
    expect(g.players[0].counters.energy).toBe(0);
  });
});

describe("commander damage", () => {
  it("is tracked per source seat and also takes life", () => {
    let g = newGame(4, 40);
    g = changeCmdr(g, 2, 0, 5, T, true);
    g = changeCmdr(g, 2, 3, 4, T + 1, true);
    expect(g.players[2].cmdr).toEqual({ 0: 5, 3: 4 });
    expect(g.players[2].life).toBe(31);
  });

  it("can't go below 0, and undo restores both damage and life", () => {
    let g = changeCmdr(newGame(2, 20), 0, 1, 6, T, true);
    expect(changeCmdr(g, 0, 1, -10, T + MERGE_MS + 1).players[0].cmdr[1]).toBe(0);
    g = undo(g);
    expect(g.players[0].cmdr[1]).toBe(0);
    expect(g.players[0].life).toBe(20);
  });
});

describe("markers", () => {
  it("monarch moves between players and toggles off", () => {
    let g = toggleMarker(newGame(3, 20), 0, "monarch", T);
    expect(g.markers.monarch).toBe(0);
    g = toggleMarker(g, 2, "monarch", T + 1);
    expect(g.markers.monarch).toBe(2);
    g = toggleMarker(g, 2, "monarch", T + 2);
    expect(g.markers.monarch).toBeUndefined();
    g = undo(g);
    expect(g.markers.monarch).toBe(2);
  });
});

describe("rollDice and parseGame", () => {
  it("rolls within range", () => {
    expect(rollDice(3, 6, () => 0)).toEqual([1, 1, 1]);
    expect(rollDice(1, 20, () => 0.9999)).toEqual([20]);
  });

  it("upgrades the old two-player save and rejects junk", () => {
    const g = parseGame({ start: 20, life: [14, 9] })!;
    expect(g.v).toBe(2);
    expect(g.players.map((p) => p.life)).toEqual([14, 9]);
    expect(parseGame(null)).toBeNull();
    expect(parseGame({ v: 2, players: [] })).toBeNull();
    const saved = changeLife(newGame(3, 30), 1, -4, T);
    expect(parseGame(JSON.parse(JSON.stringify(saved)))).toEqual(saved);
  });
});

describe("giving the monarch and the initiative", () => {
  it("moves the marker to the new holder, and does nothing if they already have it", async () => {
    const { giveMarker } = await import("../src/lib/life");
    let g = giveMarker(newGame(3, 20), 1, "initiative", T);
    expect(g.markers.initiative).toBe(1);
    expect(giveMarker(g, 1, "initiative", T + 1)).toBe(g);
    g = giveMarker(g, 2, "initiative", T + 2);
    expect(g.markers.initiative).toBe(2);
    expect(undo(g).markers.initiative).toBe(1);
  });
});

describe("dungeons", () => {
  it("every room is on the map and every 'leads to' room exists", async () => {
    const { DUNGEONS } = await import("../src/lib/dungeons");
    for (const d of DUNGEONS) {
      const onMap = d.rows.flat().filter(Boolean);
      expect(new Set(onMap)).toEqual(new Set(Object.keys(d.rooms)));
      for (const r of Object.values(d.rooms)) for (const n of r.next) expect(d.rooms[n], `${d.name}: ${r.name} -> ${n}`).toBeDefined();
      // Exactly one last room, at the bottom of the map.
      const last = Object.values(d.rooms).filter((r) => r.next.length === 0);
      expect(last.map((r) => r.name)).toEqual(d.rows.at(-1));
    }
  });

  it("draws a line for every move, through the gap when a move skips a row", async () => {
    const { DUNGEONS, mapLinks, roomsAhead } = await import("../src/lib/dungeons");
    for (const d of DUNGEONS) {
      const links = mapLinks(d);
      for (const r of Object.values(d.rooms))
        for (const n of r.next) expect(links.some((l) => l.a === r.name && l.b === n), `${d.name}: ${r.name} -> ${n}`).toBe(true);
      // Every arrow points straight down: it's under the room it leaves and over the one it enters.
      for (const l of links) {
        const [up, down] = [d.rows[l.row], d.rows[l.row + 1]];
        const inside = (slot: number, of: number) => l.x > (slot / of) * 100 && l.x < ((slot + 1) / of) * 100;
        expect(inside(l.from, up.length) && inside(l.to, down.length), `${d.name}: ${l.a} -> ${l.b}`).toBe(true);
      }
    }
    const tomb = DUNGEONS.find((d) => d.key === "tomb")!;
    expect(mapLinks(tomb).filter((l) => l.a === "Oubliette").map((l) => [l.row, l.from, l.to])).toEqual([
      [1, 1, 1],
      [2, 1, 0],
    ]);
    const under = DUNGEONS.find((d) => d.key === "undercity")!;
    expect([...roomsAhead(under, "Forge")].sort()).toEqual(["Archives", "Arena", "Catacombs", "Throne of the Dead Three", "Trap!"]);
  });

  it("entering, moving, completing and undoing", async () => {
    const { enterRoom, completeDungeon } = await import("../src/lib/life");
    let g = enterRoom(newGame(2, 20), 0, "undercity", "Secret Entrance", T);
    g = enterRoom(g, 0, "undercity", "Forge", T + 1);
    expect(g.players[0].dungeon).toEqual({ key: "undercity", room: "Forge" });
    expect(completeDungeon(g, 0, T + 2)).toBe(g); // not in the last room yet
    g = enterRoom(g, 0, "undercity", "Trap!", T + 3);
    g = enterRoom(g, 0, "undercity", "Archives", T + 4);
    g = enterRoom(g, 0, "undercity", "Throne of the Dead Three", T + 5);
    g = completeDungeon(g, 0, T + 6);
    expect(g.players[0].dungeon).toBeUndefined();
    expect(g.players[0].completed).toBe(1);
    g = undo(g);
    expect(g.players[0].dungeon?.room).toBe("Throne of the Dead Three");
    expect(g.players[0].completed).toBeUndefined();
    g = undo(undo(undo(undo(g))));
    expect(g.players[0].dungeon?.room).toBe("Secret Entrance");
    expect(undo(g).players[0].dungeon).toBeUndefined();
  });
});

describe("venturing into Undercity takes the initiative", () => {
  it("in one history entry, so a single undo puts back both the room and the initiative", async () => {
    const { enterRoom, giveMarker } = await import("../src/lib/life");
    let g = giveMarker(newGame(2, 20), 1, "initiative", T);
    g = enterRoom(g, 0, "undercity", "Secret Entrance", T + 1, true);
    expect(g.markers.initiative).toBe(0);
    expect(g.players[0].dungeon?.room).toBe("Secret Entrance");
    expect(g.history).toHaveLength(2);
    g = undo(g);
    expect(g.markers.initiative).toBe(1);
    expect(g.players[0].dungeon).toBeUndefined();
  });

  it("other dungeons don't touch the initiative", async () => {
    const { enterRoom } = await import("../src/lib/life");
    const g = enterRoom(newGame(2, 20), 0, "lostMine", "Cave Entrance", T, false);
    expect(g.markers.initiative).toBeUndefined();
  });
});

describe("counter caps", () => {
  it("speed stops at 4", () => {
    let g = changeCounter(newGame(2, 20), 0, "speed", 3, T);
    g = changeCounter(g, 0, "speed", 5, T + MERGE_MS + 1);
    expect(g.players[0].counters.speed).toBe(4);
    expect(changeCounter(g, 0, "speed", 1, T + 2 * MERGE_MS)).toBe(g);
  });
});

describe("counter symbols", () => {
  it("poison is the Phyrexian symbol only, even in a game saved with the old droplet; energy has its own icon", async () => {
    const { counterIcon } = await import("../src/lib/life");
    const g = newGame(2, 20);
    expect(counterIcon(g, "poison")).toBe("phyrexian");
    // Blood uses the droplet, so poison no longer offers it; a saved choice of it is ignored.
    expect(COUNTERS.find((c) => c.key === "poison")?.icons).toBeUndefined();
    expect(counterIcon({ ...g, icons: { poison: "droplet" } }, "poison")).toBe("phyrexian");
    expect(counterIcon(g, "energy")).toBe("energy");
  });
});

describe("commander damage on the card", () => {
  it("one switch shows every opponent at 0, keeps showing after damage is undone, and hides", async () => {
    const { setCmdrTracking, tracksCmdr } = await import("../src/lib/life");
    let g = setCmdrTracking(newGame(4, 40), 0, true);
    expect(g.players[0].cmdr).toEqual({ 1: 0, 2: 0, 3: 0 });
    expect(g.history).toHaveLength(0);
    g = changeCmdr(g, 0, 2, 7, T, true);
    expect(g.players[0].life).toBe(33);
    g = undo(g);
    expect(g.players[0].cmdr).toEqual({ 1: 0, 2: 0, 3: 0 });
    expect(g.players[0].life).toBe(40);
    const off = setCmdrTracking(g, 0, false);
    expect(tracksCmdr(off.players[0])).toBe(false);
    expect(off.players[0].cmdr).toEqual({});
  });

  it("a six-player game tracks all five opponents, without using up counter space", async () => {
    const { setCmdrTracking, trackedCount, maxTracked } = await import("../src/lib/life");
    let g = setCmdrTracking(newGame(6, 40), 0, true);
    expect(Object.keys(g.players[0].cmdr)).toHaveLength(5);
    g = addCounter(addCounter(g, 0, "poison"), 0, "energy");
    expect(trackedCount(g.players[0])).toBe(maxTracked(6));
  });
});

describe("commander damage and life (setting)", () => {
  it("leaves life alone by default, takes it when asked to", async () => {
    const off = changeCmdr(newGame(2, 40), 0, 1, 5, T);
    expect(off.players[0].cmdr[1]).toBe(5);
    expect(off.players[0].life).toBe(40);
    const on = changeCmdr(newGame(2, 40), 0, 1, 5, T, true);
    expect(on.players[0].life).toBe(35);
  });
});

describe("mana counters", () => {
  it("one per color plus colorless, each with its pip", () => {
    const mana = COUNTERS.filter((c) => c.pip);
    expect(mana.map((c) => c.pip)).toEqual(["W", "U", "B", "R", "G", "C"]);
    let g = addCounter(newGame(2, 20), 0, "manaG");
    g = changeCounter(g, 0, "manaG", 3, T);
    expect(g.players[0].counters.manaG).toBe(3);
  });
});

describe("seat colors", () => {
  it("adding players gives the new seats colors nobody has", async () => {
    const { seatColors } = await import("../src/lib/life");
    // Last game: two players who'd picked green and blue.
    const colors = seatColors(4, ["green", "blue"]);
    expect(colors.slice(0, 2)).toEqual(["green", "blue"]);
    expect(new Set(colors).size).toBe(4);
    expect(colors.slice(2)).toEqual(["red", "black"]);
  });

  it("every seat is different even at six players, and an old duplicate gets a free color", async () => {
    const { seatColors, newGame } = await import("../src/lib/life");
    expect(new Set(seatColors(6)).size).toBe(6);
    expect(seatColors(3, ["red", "red", "blue"])).toEqual(["red", "green", "blue"]);
    const prev = newGame(2, 20);
    const next = newGame(6, 40, { ...prev, players: prev.players.map((p) => ({ ...p, color: "pink" as const })) });
    expect(new Set(next.players.map((p) => p.color)).size).toBe(6);
  });

  it("a player can't take a color someone else has", async () => {
    const { setColor } = await import("../src/lib/life");
    const g = newGame(3, 20); // blue, red, green
    expect(setColor(g, 0, "red")).toBe(g);
    expect(setColor(g, 0, "pink").players[0].color).toBe("pink");
  });
});

describe("rows on a life card", () => {
  it("1v1: at most six counters (commander damage has its own strip)", async () => {
    const { maxTracked, setCmdrTracking, trackedCount } = await import("../src/lib/life");
    expect(maxTracked(2)).toBe(6);
    let g = setCmdrTracking(newGame(2, 20), 0, true);
    for (const key of ["poison", "energy", "experience", "manaW", "manaU", "manaB"] as const) g = addCounter(g, 0, key);
    expect(trackedCount(g.players[0])).toBe(6);
    expect(addCounter(g, 0, "manaR")).toBe(g);
    // Removing one makes room again.
    g = removeCounter(g, 0, "energy");
    expect(trackedCount(addCounter(g, 0, "manaR").players[0])).toBe(6);
  });

  it("3-4 players: at most four; 5-6 players: at most two (the cards are smaller)", async () => {
    const { maxTracked, trackedCount } = await import("../src/lib/life");
    expect([3, 4, 5, 6].map(maxTracked)).toEqual([4, 4, 2, 2]);
    let g = newGame(4, 40);
    for (const key of ["poison", "energy", "manaW", "manaU"] as const) g = addCounter(g, 0, key);
    expect(trackedCount(g.players[0])).toBe(4);
    expect(addCounter(g, 0, "speed")).toBe(g);
    const six = addCounter(addCounter(newGame(6, 40), 0, "poison"), 0, "speed");
    expect(addCounter(six, 0, "energy")).toBe(six);
  });
});

describe("seat colors that take white text", () => {
  it("every color reads with white text, and an old game's cream and gold seats move to pink and orange", async () => {
    const { COLORS, parseGame } = await import("../src/lib/life");
    expect(COLORS.every((c) => c.ink === "#ffffff")).toBe(true);
    const old = { ...newGame(3, 20), players: newGame(3, 20).players.map((p, i) => ({ ...p, color: ["white", "gold", "blue"][i] })) };
    expect(parseGame(JSON.parse(JSON.stringify(old)))?.players.map((p) => p.color)).toEqual(["pink", "orange", "blue"]);
  });
});

describe("the Ring, the city's blessing, emblems and day/night", () => {
  it("each Ring temptation, blessing and emblem change is one undo", async () => {
    const { temptRing, setBlessing, addEmblem, removeEmblem } = await import("../src/lib/life");
    let g = temptRing(temptRing(newGame(3, 20), 1, T), 1, T + 1);
    expect(g.players[1].ring).toBe(2);
    expect(undo(g).players[1].ring).toBe(1);
    expect(undo(undo(g)).players[1].ring).toBeUndefined();

    g = setBlessing(g, 0, true, T);
    expect(g.players[0].blessing).toBe(true);
    expect(setBlessing(g, 0, true, T)).toBe(g);
    expect(undo(g).players[0].blessing).toBeUndefined();

    // The same emblem twice stacks; removing takes one copy off.
    g = addEmblem(addEmblem(g, 2, "Ajani Resolute", T), 2, "Ajani Resolute", T + 1);
    expect(g.players[2].emblems).toEqual(["Ajani Resolute", "Ajani Resolute"]);
    g = removeEmblem(g, 2, "Ajani Resolute", T + 2);
    expect(g.players[2].emblems).toEqual(["Ajani Resolute"]);
    expect(undo(g).players[2].emblems).toHaveLength(2);
    expect(removeEmblem(removeEmblem(g, 2, "Ajani Resolute"), 2, "Ajani Resolute").players[2].emblems).toBeUndefined();
  });

  it("day/night is table-wide, out of the history, and a new game starts without it", async () => {
    const { setDayNight } = await import("../src/lib/life");
    const g = setDayNight(newGame(2, 20), "night");
    expect(g.dayNight).toBe("night");
    expect(g.history).toHaveLength(0);
    expect("dayNight" in setDayNight(g, undefined)).toBe(false);
    expect(newGame(2, 20, g).dayNight).toBeUndefined();
  });

  it("emblems are searchable by planeswalker or by what they do", async () => {
    const { EMBLEMS, searchEmblems, emblemText } = await import("../src/lib/emblems");
    expect(EMBLEMS.length).toBeGreaterThan(80);
    expect(EMBLEMS.some((e) => e.name === "The Ring")).toBe(false);
    expect(searchEmblems("ajani resolute").map((e) => e.name)).toEqual(["Ajani Resolute"]);
    expect(searchEmblems("+2/+2 creatures").some((e) => e.name === "Ajani Resolute")).toBe(true);
    // Name matches come before rules-text matches.
    expect(searchEmblems("elspeth")[0].name).toMatch(/^Elspeth/);
    expect(emblemText("Ajani Resolute")).toBe("Creatures you control get +2/+2.");
  });
});

describe("emblem badges on the life card", () => {
  it("names each emblem by its planeswalker, counts copies, and folds the rest past two", async () => {
    const { emblemBadges, emblemShortName } = await import("../src/lib/emblems");
    expect(emblemBadges([])).toEqual({ badges: [], more: 0 });
    expect(emblemBadges(["Elspeth, Knight-Errant"]).badges).toEqual([{ name: "Elspeth, Knight-Errant", label: "Elspeth", count: 1 }]);
    expect(emblemBadges(["Ajani Resolute", "Ajani Resolute", "Elspeth, Knight-Errant"]).badges.map((b) => [b.label, b.count])).toEqual([
      ["Ajani Resolute", 2],
      ["Elspeth", 1],
    ]);
    expect(emblemBadges(["Ajani Resolute", "Ajani Resolute", "Elspeth, Knight-Errant", "Venser, the Sojourner"])).toEqual({
      badges: [{ name: "Ajani Resolute", label: "Ajani Resolute", count: 2 }],
      more: 2,
    });
    // Long titles drop their "of the ..." / "the ..." so the name fits the badge.
    expect(emblemShortName("Liliana of the Dark Realms")).toBe("Liliana");
    expect(emblemShortName("Serra the Benevolent")).toBe("Serra");
    expect(emblemShortName("The Capitoline Triad")).toBe("The Capitoline Triad");
    expect(emblemShortName("Teferi Akosa of Zhalfir")).toBe("Teferi Akosa");
    expect(emblemShortName("Essence of Ajani")).toBe("Essence of Ajani");
  });

  it("gives two badges with the same name a second line from the title, and only then", async () => {
    const { emblemBadges, emblemTag } = await import("../src/lib/emblems");
    expect(emblemBadges(["Kaito, Bane of Nightmares", "Kaito, Cunning Infiltrator"]).badges.map((b) => [b.label, b.tag])).toEqual([
      ["Kaito", "Bane"],
      ["Kaito", "Infiltrator"],
    ]);
    // Different names: no second line. Kaito Shizuki already reads differently from Kaito.
    expect(emblemBadges(["Kaito, Bane of Nightmares", "Kaito Shizuki"]).badges.map((b) => b.tag)).toEqual([undefined, undefined]);
    expect(emblemTag("Liliana of the Dark Realms")).toBe("Dark Realms");
    expect(emblemTag("Liliana, the Last Hope")).toBe("Last Hope");
    expect(emblemTag("Elspeth, Sun's Champion")).toBe("Champion");
  });

  it("lays the badge text out centred, as big as fits, on more lines when that's bigger", async () => {
    const { badgeLayout } = await import("../src/lib/emblems");
    const one = badgeLayout("Kaito");
    expect(one).toHaveLength(1);
    expect(one[0].text).toBe("KAITO");
    // A long two-word name goes on two lines (bigger than squeezed onto one).
    expect(badgeLayout("Ajani Steadfast").map((l) => l.text)).toEqual(["AJANI", "STEADFAST"]);
    // With a tag: the name, then a smaller tag line; the block stays centred around y = 31.
    const tagged = badgeLayout("Kaito", "Bane");
    expect(tagged.map((l) => [l.text, !!l.tag])).toEqual([
      ["KAITO", false],
      ["BANE", true],
    ]);
    expect(tagged[1].size).toBeLessThan(tagged[0].size);
    for (const l of [...one, ...tagged, ...badgeLayout("Professor Dellian Fel", "X")]) {
      expect(l.y).toBeGreaterThan(10);
      expect(l.y).toBeLessThan(54);
    }
  });
});

describe("names", () => {
  it("falls back to the seat's name, trims and caps what was typed, and follows the seat into the next game", () => {
    const g = newGame(3, 40);
    expect(playerName(g, 1)).toBe("P2");
    expect(playerName(newGame(2, 20), 1)).toBe("Opponent");
    const named = setName(g, 1, "   Dan   the  Man  ");
    expect(named.players[1].name).toBe("Dan the Man");
    expect(playerName(named, 1)).toBe("Dan the Man");
    expect(setName(named, 1, "x".repeat(40)).players[1].name).toHaveLength(16);
    // Not a game action: nothing to undo.
    expect(named.history).toHaveLength(0);
    expect(playerName(newGame(3, 40, named), 1)).toBe("Dan the Man");
    // Blank goes back to the seat's name.
    expect(setName(named, 1, "  ").players[1].name).toBeUndefined();
  });
});

describe("partner commanders", () => {
  it("tracks damage from a seat's second commander on its own, undoes it, and never merges it with the first", () => {
    const g0 = setPartners(newGame(3, 40), 2, true);
    expect(g0.players[2].partners).toBe(true);
    expect(setPartners(newGame(3, 40, g0), 2, true).players[2].partners).toBe(true); // kept from game to game
    const g1 = changeCmdr(g0, 0, 2, 5, T);
    const g2 = changeCmdr(g1, 0, 2, 7, T + 100, false, true);
    expect(g2.players[0].cmdr[2]).toBe(5);
    expect(g2.players[0].cmdr2?.[2]).toBe(7);
    // Two entries (different commanders), not one merged run.
    expect(g2.history).toHaveLength(2);
    expect(g2.history[1].second).toBe(true);
    const g3 = changeCmdr(g2, 0, 2, 3, T + 200, false, true);
    expect(g3.history).toHaveLength(2);
    expect(g3.players[0].cmdr2?.[2]).toBe(10);
    const back = undo(g3);
    expect(back.players[0].cmdr2?.[2]).toBe(0);
    expect(back.players[0].cmdr[2]).toBe(5);
    expect(setPartners(g0, 2, false).players[2].partners).toBeUndefined();
  });
});

describe("the Enduring Story", () => {
  it("is given, taken back, and undone", () => {
    const g1 = setStory(newGame(2, 20), 0, true, T);
    expect(g1.players[0].story).toBe(true);
    expect(g1.history.at(-1)?.kind).toBe("story");
    expect(setStory(g1, 0, true, T)).toBe(g1); // already has it
    expect(undo(g1).players[0].story).toBeUndefined();
    expect(setStory(g1, 0, false, T + 1).players[0].story).toBeUndefined();
  });
});

describe("custom counters", () => {
  it("are named per game, keep the name for the next game, and read as their name", async () => {
    const { CUSTOM_PRESETS, counterIcon, counterLabel, setCustom } = await import("../src/lib/life");
    const g0 = newGame(2, 20);
    expect(counterLabel(g0, "custom1")).toBe("Custom 1");
    expect(counterIcon(g0, "custom1")).toBe("sparkle");
    const g1 = setCustom(g0, "custom1", CUSTOM_PRESETS[0]);
    expect(counterLabel(g1, "custom1")).toBe("Treasure");
    expect(counterIcon(g1, "custom1")).toBe("chest");
    expect(g1.history).toHaveLength(0);
    const g2 = setCustom(g1, "custom2", { name: "  Dragons   seen ", icon: "flame" });
    expect(counterLabel(g2, "custom2")).toBe("Dragons seen");
    expect(setCustom(g2, "custom2", { name: "   ", icon: "flame" })).toBe(g2);
    expect(counterLabel(newGame(3, 40, g2), "custom1")).toBe("Treasure");
    // It counts like any other counter.
    const g3 = changeCounter(addCounter(g2, 0, "custom1"), 0, "custom1", 3, T);
    expect(g3.players[0].counters.custom1).toBe(3);
  });

  it("drops tickets and rad from a saved game", () => {
    const old = JSON.parse(JSON.stringify(newGame(2, 20)));
    old.players[0].counters = { poison: 2, ticket: 4, rad: 1 };
    const g = parseGame(old)!;
    expect(g.players[0].counters).toEqual({ poison: 2 });
  });
});

describe("out of the game", () => {
  it("marks a player out, frees a marker they held, and undoes both", async () => {
    const { giveMarker, setOut } = await import("../src/lib/life");
    const g0 = giveMarker(newGame(4, 40), 2, "monarch", T);
    const g1 = setOut(g0, 2, true, T + 1);
    expect(g1.players[2].out).toBe(true);
    expect(g1.markers.monarch).toBeUndefined();
    expect(g1.history.at(-1)?.kind).toBe("out");
    const back = undo(g1);
    expect(back.players[2].out).toBeUndefined();
    expect(back.markers.monarch).toBe(2);
    expect(setOut(g1, 2, true, T + 2)).toBe(g1);
    expect(setOut(g1, 2, false, T + 2).players[2].out).toBeUndefined();
    // A new game starts everyone in.
    expect(newGame(4, 40, g1).players[2].out).toBeUndefined();
  });
});

describe("the round timer", () => {
  it("counts while running, pauses, resets, keeps its countdown for the next game, and formats", async () => {
    const { formatClock, pauseTimer, resetTimer, setTimerLimit, startTimer, timerElapsed } = await import("../src/lib/life");
    const g0 = newGame(2, 20);
    expect(timerElapsed(g0.timer, T)).toBe(0);
    const g1 = startTimer(g0, T);
    expect(timerElapsed(g1.timer, T + 5000)).toBe(5000);
    expect(startTimer(g1, T + 100)).toBe(g1);
    const g2 = pauseTimer(g1, T + 5000);
    expect(g2.timer).toEqual({ elapsed: 5000 });
    expect(timerElapsed(g2.timer, T + 99_000)).toBe(5000);
    const g3 = startTimer(g2, T + 10_000);
    expect(timerElapsed(g3.timer, T + 12_000)).toBe(7000);
    const g4 = setTimerLimit(g3, 50 * 60_000);
    expect(g4.timer?.limit).toBe(3_000_000);
    expect(g4.timer?.running).toBe(T + 10_000);
    expect(resetTimer(g4).timer).toEqual({ elapsed: 0, limit: 3_000_000 });
    expect(newGame(2, 20, g4).timer).toEqual({ elapsed: 0, limit: 3_000_000 });
    expect(newGame(2, 20, g3).timer).toBeUndefined();
    expect(g4.history).toHaveLength(0);
    expect(formatClock(65_000)).toBe("1:05");
    expect(formatClock(3_725_000)).toBe("1:02:05");
    expect(formatClock(-42_000)).toBe("−0:42");
  });
});

describe("four custom slots", () => {
  it("has four custom keys, with tickets and rad as presets and no powerstone", async () => {
    const { CUSTOM_PRESETS, isCustomKey } = await import("../src/lib/life");
    expect(["custom1", "custom2", "custom3", "custom4"].every((k) => isCustomKey(k as never))).toBe(true);
    expect(isCustomKey("poison")).toBe(false);
    expect(COUNTERS.filter((c) => c.custom).map((c) => c.key)).toEqual(["custom1", "custom2", "custom3", "custom4"]);
    const names = CUSTOM_PRESETS.map((p) => p.name);
    expect(names).toContain("Tickets");
    expect(names).toContain("Rad");
    expect(names).not.toContain("Powerstone");
  });
});
