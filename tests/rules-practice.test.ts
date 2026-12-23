import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  CARD_TEXT,
  CONCEPTS,
  INTERVALS,
  QUESTIONS,
  addDays,
  addRetest,
  buildSet,
  conceptStatus,
  dayKey,
  describeSet,
  newSession,
  pickQuestion,
  questionById,
  recordAnswer,
  shuffledOrder,
  type ConceptProgress,
  type Progress,
} from "../src/lib/rules-practice";

const TODAY = "2026-12-23";
const fixed = () => 0.5;

/** Progress as if the concept was answered right on `day`, sitting in `box`. */
function learned(box: number, due: string, seen: Record<string, number> = {}): ConceptProgress {
  return { t: 1, box, due, retest: false, seen, right: box, wrong: 0 };
}

describe("the question bank", () => {
  it("has unique ids, known rule ideas and well-formed answers", () => {
    const ids = new Set<string>();
    const conceptIds = new Set(CONCEPTS.map((c) => c.id));
    for (const q of QUESTIONS) {
      expect(ids.has(q.id), `duplicate id ${q.id}`).toBe(false);
      ids.add(q.id);
      expect(conceptIds.has(q.concept), `${q.id}: unknown concept ${q.concept}`).toBe(true);
      expect(q.opts, q.id).toHaveLength(4);
      expect(new Set(q.opts).size, `${q.id}: repeated option`).toBe(4);
      expect(q.a >= 0 && q.a < q.opts.length, `${q.id}: answer out of range`).toBe(true);
      expect(["Easy", "Medium", "Hard"]).toContain(q.level);
      expect(q.scene.length && q.why.length && q.rules.length, `${q.id}: missing scene, why or rules`).toBeTruthy();
      for (const [num] of q.rules) expect(num, `${q.id}: odd rule reference`).toMatch(/^(\d{3}(\.\d+[a-z]?)?|Ruling)$/);
    }
  });

  it("gives every rule idea at least three questions, so a missed one can be retested", () => {
    for (const c of CONCEPTS) {
      expect(QUESTIONS.filter((q) => q.concept === c.id).length, c.id).toBeGreaterThanOrEqual(3);
      expect(c.name && c.lesson, c.id).toBeTruthy();
    }
  });

  it("has the Oracle text of every card a question shows (run scripts/build-rules-practice-cards.mjs if not)", () => {
    for (const q of QUESTIONS) for (const name of q.cards) expect(CARD_TEXT[name]?.text, `${q.id}: ${name}`).toBeTruthy();
  });

  // data/cr.json is downloaded at build time (scripts/fetch-cr.mjs), so this runs wherever it's present.
  it.skipIf(!existsSync("data/cr.json"))("cites only rule numbers that exist in the Comprehensive Rules", () => {
    const cr = JSON.parse(readFileSync("data/cr.json", "utf8")) as { rules: Record<string, string> };
    for (const q of QUESTIONS) {
      for (const [num] of q.rules) if (num !== "Ruling") expect(cr.rules[num], `${q.id} cites ${num}`).toBeTruthy();
    }
  });
});

describe("recordAnswer", () => {
  it("a first right answer moves a new idea to box 1, back tomorrow", () => {
    const p = recordAnswer(undefined, "ballista-bolt", true, TODAY, 5);
    expect(p).toMatchObject({ box: 1, due: "2026-12-24", retest: false, right: 1, wrong: 0, t: 5 });
    expect(p.seen["ballista-bolt"]).toBe(5);
  });

  it("a wrong answer starts the idea over and marks it for a retest today", () => {
    const p = recordAnswer(learned(3, TODAY), "ballista-bolt", false, TODAY, 9);
    expect(p).toMatchObject({ box: 0, due: TODAY, retest: true, wrong: 1 });
  });

  it("a right retest clears it and brings it back tomorrow", () => {
    const missed = recordAnswer(learned(2, TODAY), "ballista-bolt", false, TODAY, 9);
    const p = recordAnswer(missed, "grief-evoke-order", true, TODAY, 10);
    expect(p).toMatchObject({ box: 1, due: "2026-12-24", retest: false });
  });

  it("right answers on an idea that isn't due don't push it further out", () => {
    const before = learned(2, "2026-12-26");
    const p = recordAnswer(before, "ballista-bolt", true, TODAY, 9);
    expect(p).toMatchObject({ box: 2, due: "2026-12-26", right: before.right + 1 });
  });

  it("each due right answer waits longer, up to the last box", () => {
    let p: ConceptProgress | undefined;
    let day = TODAY;
    const gaps: number[] = [];
    for (let n = 0; n < 7; n++) {
      p = recordAnswer(p, "ballista-bolt", true, day, n);
      gaps.push(INTERVALS[p.box]);
      day = p.due;
    }
    expect(gaps).toEqual([1, 3, 7, 21, 60, 60, 60]);
  });
});

describe("dates", () => {
  it("counts local days across month and year ends", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-02-28", 1)).toBe("2027-03-01");
    expect(dayKey(new Date(2026, 0, 5))).toBe("2026-01-05");
  });
});

describe("picking questions", () => {
  it("offers a never-answered question first, easiest first", () => {
    const q = pickQuestion("abilities-alone", {});
    expect(q?.level).toBe("Easy");
    const seenFirst: Progress = { "abilities-alone": learned(1, TODAY, { [q!.id]: 100 }) };
    expect(pickQuestion("abilities-alone", seenFirst)?.id).not.toBe(q!.id);
  });

  it("falls back to the one answered longest ago once all have been seen", () => {
    const ids = QUESTIONS.filter((q) => q.concept === "legend-rule").map((q) => q.id);
    const seen = Object.fromEntries(ids.map((id, i) => [id, 100 - i]));
    expect(pickQuestion("legend-rule", { "legend-rule": learned(1, TODAY, seen) })?.id).toBe(ids[ids.length - 1]);
  });

  it("returns null when every question on the idea is excluded", () => {
    const ids = QUESTIONS.filter((q) => q.concept === "sba").map((q) => q.id);
    expect(pickQuestion("sba", {}, new Set(ids))).toBeNull();
  });
});

describe("buildSet", () => {
  it("starts a newcomer on the first five ideas, one question each", () => {
    const set = buildSet({}, TODAY);
    expect(set.map((id) => questionById(id)!.concept)).toEqual(CONCEPTS.slice(0, 5).map((c) => c.id));
    expect(describeSet(set, {}, TODAY)).toEqual({ retest: 0, review: 0, fresh: 5 });
  });

  it("puts retests first, with a different question from the one missed", () => {
    const missed = recordAnswer(undefined, "fury-divided", false, TODAY, 50);
    const progress: Progress = { targets: missed };
    const set = buildSet(progress, TODAY);
    const first = questionById(set[0])!;
    expect(first.concept).toBe("targets");
    expect(first.id).not.toBe("fury-divided");
    expect(conceptStatus(progress.targets, TODAY)).toBe("retest");
  });

  it("keeps two places for new ideas when reviews would fill the set", () => {
    const progress: Progress = {};
    for (const c of CONCEPTS.slice(0, 7)) progress[c.id] = learned(1, "2026-12-20");
    const kinds = describeSet(buildSet(progress, TODAY), progress, TODAY);
    expect(kinds).toEqual({ retest: 0, review: 3, fresh: 2 });
  });

  it("reviews ahead when nothing is due and nothing is new", () => {
    const progress: Progress = {};
    CONCEPTS.forEach((c, i) => (progress[c.id] = learned(2, addDays(TODAY, 1 + i))));
    const set = buildSet(progress, TODAY);
    expect(set).toHaveLength(5);
    // Soonest due first.
    expect(questionById(set[0])!.concept).toBe(CONCEPTS[0].id);
  });

  it("never repeats a question in a set, or one passed in to leave out", () => {
    const first = buildSet({}, TODAY);
    const second = buildSet({}, TODAY, 5, new Set(first));
    expect(new Set([...first, ...second]).size).toBe(10);
  });
});

describe("a set in progress", () => {
  it("shuffles each question's options so the letters can't be memorized", () => {
    const order = shuffledOrder(4, fixed);
    expect([...order].sort()).toEqual([0, 1, 2, 3]);
    const s = newSession("daily", ["ballista-bolt"], TODAY, fixed);
    expect([...s.order["ballista-bolt"]].sort()).toEqual([0, 1, 2, 3]);
  });

  it("'Try one like it' puts another question on the same idea straight after the miss", () => {
    const s = newSession("daily", ["ballista-bolt", "oath-target"], TODAY, fixed);
    const next = addRetest(s, "ballista-bolt", {}, fixed);
    expect(next.queue).toHaveLength(3);
    const added = next.queue[1];
    expect(questionById(added)!.concept).toBe("abilities-alone");
    expect(added).not.toBe("ballista-bolt");
    expect(next.retestOf[added]).toBe("ballista-bolt");
    expect(next.order[added]).toHaveLength(4);
  });

  it("leaves the set alone when the idea has no other question to offer", () => {
    const ids = QUESTIONS.filter((q) => q.concept === "legend-rule").map((q) => q.id);
    const s = newSession("topic", ids, TODAY, fixed);
    expect(addRetest(s, ids[0], {}, fixed)).toBe(s);
  });
});
