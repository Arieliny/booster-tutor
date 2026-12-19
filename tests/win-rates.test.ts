import { describe, expect, it } from "vitest";
import { csvFields, newTally, summarize, tallyGames } from "../scripts/build-cube-win-rates.mjs";
import main from "../src/data/cube-win-rates.json";
import extra from "../src/data/cube-win-rates-extra.json";
import { MIN_GAMES, monthRange, signed, winRate, winRateRank } from "../src/lib/win-rates";

const HEADER = 'game_time,won,opening_hand_Sol Ring,drawn_Sol Ring,deck_Sol Ring,"opening_hand_Ajani, Pariah","drawn_Ajani, Pariah","deck_Ajani, Pariah",opening_hand_Plains,drawn_Plains,deck_Plains';

describe("reading 17Lands' game file", () => {
  it("keeps commas inside quoted card names", () => {
    expect(csvFields('a,"b, c",d')).toEqual(["a", "b, c", "d"]);
    expect(csvFields('"say ""hi""",x')).toEqual(['say "hi"', "x"]);
  });

  it("counts wins with the card in hand (opening or drawn), not just in the deck, and leaves basics out of the average", async () => {
    const t = await tallyGames(
      [
        HEADER,
        "2025-10-30 10:00:00,True,1,0,1,0,1,1,3,2,8", // both in hand, won
        "2025-11-02 10:00:00,False,0,1,1,0,0,1,3,2,8", // Sol Ring drawn, lost; Ajani only in the deck
        "2025-11-19 10:00:00,True,0,0,1,0,1,1,3,2,8", // Ajani drawn, won
      ],
      newTally(),
    );
    // Sol Ring 1 of 2, Ajani 2 of 2; the average is 3 of 4 (the Plains don't count).
    expect(summarize(t)).toEqual({
      from: "2025-10-30",
      to: "2025-11-19",
      games: 3,
      average: 75,
      cards: { "Ajani, Pariah": [100, 2], "Sol Ring": [50, 2] },
    });
  });

  it("says so when the file isn't what it expects, or was cut short", async () => {
    await expect(tallyGames(["a,b", "1,2"], newTally())).rejects.toThrow(/isn't a 17Lands game data file/);
    await expect(tallyGames([HEADER, "2025-10-30 10:00:00,True,1"], newTally())).rejects.toThrow(/cut short/);
  });
});

describe("win rates on My cube's cards", () => {
  it("compares each card with the average of its own table", () => {
    const lotus = winRate({ name: "Black Lotus" })!;
    expect(lotus.pct).toBe((main.cards as Record<string, number[]>)["Black Lotus"][0]);
    expect(lotus.diff).toBeCloseTo(lotus.pct - main.average, 5);
    const bowmasters = winRate({ name: "Orcish Bowmasters" })!;
    expect(bowmasters.average).toBe(extra.average);
    expect(bowmasters.diff).toBeCloseTo(62.5 - extra.average, 5);
  });

  it("finds a card by its front face, or by the name on Arena's copy", () => {
    expect(winRate({ name: "Life // Death" })).toBeDefined();
    expect(winRate({ name: "Spectacular Spider-Man", aka: "Ademi of the Silkchutes" })).toBeDefined();
    expect(winRate({ name: "A Card That Isn't There" })).toBeUndefined();
  });

  it("covers Arena's newer cards even when they aren't in My cube", () => {
    expect(winRate({ name: "Avacyn, Angel of Horror" })!.pct).toBe(47.6);
  });

  it("doesn't rank a card with too few games", () => {
    const lutri = winRate({ name: "Lutri, the Spellchaser" })!;
    expect(lutri.games).toBeLessThan(MIN_GAMES);
    expect(lutri.few).toBe(true);
    expect(winRateRank({ name: "Lutri, the Spellchaser" })).toBeUndefined();
  });

  it("the hand-read table only fills gaps", () => {
    expect(Object.keys(extra.cards).filter((n) => n in main.cards)).toEqual([]);
  });

  it("writes signs and dates for people", () => {
    expect([signed(7.7), signed(-2.4), signed(0)]).toEqual(["+7.7", "−2.4", "0.0"]);
    expect(monthRange("2025-10-30", "2025-11-19")).toBe("Oct–Nov 2025");
    expect(monthRange("2025-12-30", "2026-01-19")).toBe("Dec 2025–Jan 2026");
    expect(monthRange("2025-11-01", "2025-11-19")).toBe("Nov 2025");
  });
});
