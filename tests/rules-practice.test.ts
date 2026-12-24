import { existsSync, readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CARD_TEXT,
  CONCEPTS,
  INTERVALS,
  PROGRESS_KEY,
  QUESTIONS,
  TIERS,
  UNITS,
  addDays,
  addRetest,
  buildLevelSet,
  buildPlacement,
  buildReview,
  conceptStatus,
  courseState,
  dayKey,
  levelState,
  loadMarks,
  loadProgress,
  markAfterAnswer,
  markAfterPlacement,
  newSession,
  nextUp,
  pickQuestion,
  placementResult,
  questionById,
  recordAnswer,
  reviewConcepts,
  saveConceptProgress,
  saveUnitMark,
  shuffledOrder,
  unitOf,
  unitQuestions,
  type ConceptProgress,
  type Marks,
  type Progress,
  type Session,
  type Tier,
} from "../src/lib/rules-practice";
import { installBrowserStubs } from "./helpers/browser-stubs";

const TODAY = "2026-12-23";
const fixed = () => 0.5;

/** Progress as if the concept was answered right on `day`, sitting in `box`. */
function learned(box: number, due: string, seen: Record<string, number> = {}): ConceptProgress {
  return { t: 1, box, due, retest: false, seen, right: box, wrong: 0 };
}

/** Progress after answering these questions, in order (true = right). */
function answer(progress: Progress, results: Record<string, boolean>, start = 100): Progress {
  const next = { ...progress };
  let now = start;
  for (const [id, correct] of Object.entries(results)) {
    const q = questionById(id)!;
    next[q.concept] = recordAnswer(next[q.concept], id, correct, TODAY, now++);
  }
  return next;
}

/** Every question of a level answered right. */
function passLevel(progress: Progress, unit: string, tier: Tier): Progress {
  return answer(progress, Object.fromEntries(unitQuestions(unit, tier).map((q) => [q.id, true])));
}

/** A passed level, then just enough of its questions missed to fall one short of the pass mark. */
function passThenSlip(unit: string, tier: Tier): Progress {
  const passed = passLevel({}, unit, tier);
  const { right, need } = levelState(unit, tier, passed, {});
  const missed = unitQuestions(unit, tier).slice(0, right - need + 1);
  return answer(passed, Object.fromEntries(missed.map((q) => [q.id, false])), 500);
}

const unitState = (unit: string, progress: Progress, marks: Marks = {}) => courseState(progress, marks).find((u) => u.unit.id === unit)!;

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
      expect(TIERS, `${q.id}: level`).toContain(q.tier);
      expect(q.scene.length && q.why.length && q.rules.length, `${q.id}: missing scene, why or rules`).toBeTruthy();
      for (const [num] of q.rules) expect(num, `${q.id}: odd rule reference`).toMatch(/^(\d{3}(\.\d+[a-z]?)?|Ruling)$/);
    }
  });

  it("puts every rule idea in a unit, with a name, a lesson and at least one question", () => {
    const unitIds = new Set(UNITS.map((u) => u.id));
    for (const c of CONCEPTS) {
      expect(unitIds.has(c.unit), `${c.id}: unknown unit ${c.unit}`).toBe(true);
      expect(c.name && c.lesson, c.id).toBeTruthy();
      expect(QUESTIONS.some((q) => q.concept === c.id), `${c.id}: no questions`).toBe(true);
    }
  });

  it("builds each unit only on units that come before it", () => {
    UNITS.forEach((u, i) => {
      const earlier = new Set(UNITS.slice(0, i).map((x) => x.id));
      for (const need of u.needs) expect(earlier.has(need), `${u.id} needs ${need}`).toBe(true);
    });
    expect(UNITS[0].needs).toEqual([]);
  });

  it("gives every unit at least four Basics questions, and no level above an empty one", () => {
    for (const u of UNITS) {
      expect(unitQuestions(u.id, 1).length, `${u.id}: Basics`).toBeGreaterThanOrEqual(4);
      for (const t of [2, 3, 4] as Tier[]) {
        if (unitQuestions(u.id, t).length) expect(unitQuestions(u.id, (t - 1) as Tier).length, `${u.id}: level ${t - 1} is empty`).toBeGreaterThan(0);
      }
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
    expect(p.ok).toEqual({ "ballista-bolt": true });
  });

  it("a wrong answer starts the idea over and marks it for a retest today", () => {
    const p = recordAnswer(learned(3, TODAY), "ballista-bolt", false, TODAY, 9);
    expect(p).toMatchObject({ box: 0, due: TODAY, retest: true, wrong: 1 });
    expect(p.ok).toEqual({ "ballista-bolt": false });
  });

  it("a right retest clears it and brings it back tomorrow", () => {
    const missed = recordAnswer(learned(2, TODAY), "ballista-bolt", false, TODAY, 9);
    const p = recordAnswer(missed, "grief-evoke-order", true, TODAY, 10);
    expect(p).toMatchObject({ box: 1, due: "2026-12-24", retest: false });
    // The missed question stays missed until it's answered right itself.
    expect(p.ok).toEqual({ "ballista-bolt": false, "grief-evoke-order": true });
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

describe("levels and units", () => {
  it("starts with only the first unit open, everything on Basics", () => {
    const course = courseState({}, {});
    expect(course.map((u) => u.unit.id)).toEqual(UNITS.map((u) => u.id));
    expect(course.filter((u) => !u.locked).map((u) => u.unit.id)).toEqual(UNITS.filter((u) => !u.needs.length).map((u) => u.id));
    for (const u of course) expect(u).toMatchObject({ reached: 0, current: 1, started: false });
    expect(unitState("layers", {}).waitingOn.map((w) => w.id)).toEqual(["copy", "control"]);
  });

  it("passes a level once enough of its questions were last answered right", () => {
    const [a, b, c, d] = unitQuestions("stack", 1).map((q) => q.id);
    let progress = answer({}, { [a]: true, [b]: true, [c]: true });
    expect(levelState("stack", 1, progress, {})).toMatchObject({ right: 3, need: 4, answered: 3, passed: false });
    progress = answer(progress, { [d]: true });
    expect(levelState("stack", 1, progress, {}).passed).toBe(true);
    expect(unitState("stack", progress)).toMatchObject({ reached: 1, current: 2, started: true });
  });

  it("a later miss takes the question back out of the count", () => {
    const progress = passThenSlip("stack", 1);
    const { need } = levelState("stack", 1, progress, {});
    expect(levelState("stack", 1, progress, {})).toMatchObject({ right: need - 1, passed: false });
    expect(unitState("stack", progress).current).toBe(1);
  });

  it("opens the units that build on a unit when its Basics are passed", () => {
    const progress = passLevel({}, "stack", 1);
    const open = courseState(progress, {})
      .filter((u) => !u.locked)
      .map((u) => u.unit.id);
    expect(open).toEqual(UNITS.filter((u) => u.needs.every((n) => n === "stack")).map((u) => u.id));
    expect(unitState("layers", progress).locked).toBe(true);
  });

  it("keeps what a unit opened open after a later miss in it", () => {
    const passed = passLevel({}, "stack", 1);
    const mark = markAfterAnswer("stack", passed, {}, 500);
    expect(mark).toEqual({ t: 500, placed: 0, best: 1 });
    expect(markAfterAnswer("stack", passed, { stack: mark! }, 600)).toBeNull();
    const missed = passThenSlip("stack", 1);
    expect(unitState("triggers", missed, {}).locked).toBe(true);
    expect(unitState("triggers", missed, { stack: mark! }).locked).toBe(false);
  });

  it("stops at the last level that has questions", () => {
    let progress: Progress = {};
    const withQuestions = TIERS.filter((t) => unitQuestions("combat", t).length);
    for (const t of withQuestions) progress = passLevel(progress, "combat", t);
    expect(unitState("combat", progress)).toMatchObject({ reached: withQuestions.length, current: null });
  });

  it("'Keep going' takes the Basics of every open unit before anyone's second level, but finishes a level already begun", () => {
    expect(nextUp(courseState({}, {}), {})).toMatchObject({ unit: { id: "stack" }, tier: 1 });
    const afterStack = passLevel({}, "stack", 1);
    expect(nextUp(courseState(afterStack, {}), afterStack)).toMatchObject({ unit: { id: "triggers" }, tier: 1 });
    // One Targets question answered: that level is begun, so it comes first.
    const begun = answer(afterStack, { [unitQuestions("targets", 1)[0].id]: false }, 900);
    expect(nextUp(courseState(begun, {}), begun)).toMatchObject({ unit: { id: "targets" }, tier: 1 });
  });

  it("has nowhere to go once every level with questions is passed", () => {
    let progress: Progress = {};
    for (const u of UNITS) for (const t of TIERS) if (unitQuestions(u.id, t).length) progress = passLevel(progress, u.id, t);
    const course = courseState(progress, {});
    expect(course.every((u) => !u.locked && u.current === null)).toBe(true);
    expect(nextUp(course, progress)).toBeNull();
  });
});

describe("picking questions", () => {
  it("offers a never-answered question first, lowest level first", () => {
    const q = pickQuestion("abilities-alone", {});
    expect(q?.tier).toBe(1);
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

  it("stays at or below the level asked for", () => {
    const low = QUESTIONS.filter((q) => q.concept === "layers-timestamp" && q.tier === 1).map((q) => q.id);
    expect(pickQuestion("layers-timestamp", {}, new Set(low), 1)).toBeNull();
    expect(pickQuestion("layers-timestamp", {}, new Set(low), 2)?.tier).toBe(2);
  });
});

describe("a level's set", () => {
  it("starts with the level's questions never answered, at most five", () => {
    const set = buildLevelSet("stack", 2, {});
    expect(set.length).toBe(Math.min(5, unitQuestions("stack", 2).length));
    for (const id of set) expect(questionById(id)).toMatchObject({ tier: 2 });
    for (const id of set) expect(unitOf(questionById(id)!)).toBe("stack");
  });

  it("brings back the ones missed, filled up to three with ones already right", () => {
    const [a, b, c] = unitQuestions("stack", 1).map((q) => q.id);
    // Every question answered right in order, then the third one missed.
    const progress = answer(passLevel({}, "stack", 1), { [c]: false }, 500);
    // The miss first, then the two answered right longest ago.
    expect(buildLevelSet("stack", 1, progress)).toEqual([c, a, b]);
  });

  it("is a full set of practice, oldest first, once nothing is left to fix", () => {
    const progress = passLevel({}, "stack", 1);
    expect(buildLevelSet("stack", 1, progress)).toEqual(
      unitQuestions("stack", 1)
        .slice(0, 5)
        .map((q) => q.id),
    );
  });
});

describe("review", () => {
  it("is empty for a newcomer: ideas arrive through the levels", () => {
    expect(reviewConcepts({}, TODAY)).toEqual([]);
    expect(buildReview({}, {}, TODAY)).toEqual([]);
  });

  it("puts missed ideas first, with a different question from the one missed", () => {
    const due: Progress = { sba: learned(1, "2026-12-20") };
    const progress = answer(due, { "ballista-bolt": false });
    expect(reviewConcepts(progress, TODAY).map((c) => c.id)).toEqual(["abilities-alone", "sba"]);
    const set = buildReview(progress, {}, TODAY);
    expect(set).toHaveLength(2);
    expect(questionById(set[0])).toMatchObject({ concept: "abilities-alone" });
    expect(set[0]).not.toBe("ballista-bolt");
    expect(conceptStatus(progress["abilities-alone"], TODAY)).toBe("retest");
  });

  it("asks only from the levels already opened in the idea's unit", () => {
    const progress: Progress = { "layers-timestamp": learned(1, "2026-12-20") };
    const basics = QUESTIONS.filter((q) => q.concept === "layers-timestamp" && q.tier === 1).map((q) => q.id);
    expect(questionById(buildReview(progress, {}, TODAY)[0])!.tier).toBe(1);
    // With its Basics questions set aside there's nothing it may ask yet.
    expect(buildReview(progress, {}, TODAY, 5, new Set(basics))).toEqual([]);
  });

  it("leaves out ideas that aren't due yet", () => {
    const progress: Progress = { sba: learned(2, addDays(TODAY, 2)) };
    expect(buildReview(progress, {}, TODAY)).toEqual([]);
  });
});

describe("'Test out'", () => {
  const take = (queue: string[], upTo = queue.length): Session => {
    const s = newSession("placement", queue, TODAY, { unit: "stack" }, fixed);
    for (const id of queue.slice(0, upTo)) s.picks[id] = questionById(id)!.a;
    return s;
  };

  it("asks two questions from each level not passed yet, lowest first", () => {
    const queue = buildPlacement("stack", {}, {});
    const tiers = queue.map((id) => questionById(id)!.tier);
    expect(tiers).toEqual([...tiers].sort());
    for (const t of TIERS) expect(tiers.filter((x) => x === t).length).toBe(Math.min(2, unitQuestions("stack", t).length));
    // With Basics passed, the test starts at the second level.
    const later = buildPlacement("stack", passLevel({}, "stack", 1), {});
    expect(Math.min(...later.map((id) => questionById(id)!.tier))).toBe(2);
  });

  it("passes each level whose questions were all right, up to the first miss", () => {
    const queue = buildPlacement("stack", {}, {});
    expect(placementResult(take(queue))).toBe(Math.max(...queue.map((id) => questionById(id)!.tier)));
    expect(placementResult(take(queue, 2))).toBe(1);
    expect(placementResult(take(queue, 1))).toBe(0);
    const missThird = take(queue);
    missThird.picks[queue[2]] = (questionById(queue[2])!.a + 1) % 4;
    expect(placementResult(missThird)).toBe(1);
  });

  it("is remembered on the unit, passes its levels and opens what builds on it", () => {
    const queue = buildPlacement("stack", {}, {});
    const mark = markAfterPlacement(take(queue, 2), {}, 700)!;
    expect(mark).toEqual({ t: 700, placed: 1, best: 1 });
    expect(markAfterPlacement(take(queue, 2), { stack: mark }, 800)).toBeNull();
    expect(levelState("stack", 1, {}, { stack: mark }).passed).toBe(true);
    expect(unitState("stack", {}, { stack: mark }).current).toBe(2);
    expect(unitState("triggers", {}, { stack: mark }).locked).toBe(false);
  });
});

describe("a set in progress", () => {
  it("shuffles each question's options so the letters can't be memorized", () => {
    const order = shuffledOrder(4, fixed);
    expect([...order].sort()).toEqual([0, 1, 2, 3]);
    const s = newSession("level", ["ballista-bolt"], TODAY, { unit: "stack", tier: 1 }, fixed);
    expect([...s.order["ballista-bolt"]].sort()).toEqual([0, 1, 2, 3]);
    expect(s).toMatchObject({ kind: "level", unit: "stack", tier: 1, i: 0 });
  });

  it("'Try one like it' puts another question on the same idea straight after the miss", () => {
    const s = newSession("review", ["ballista-bolt", "oath-target"], TODAY, {}, fixed);
    const next = addRetest(s, "ballista-bolt", {}, 4, fixed);
    expect(next.queue).toHaveLength(3);
    const added = next.queue[1];
    expect(questionById(added)!.concept).toBe("abilities-alone");
    expect(added).not.toBe("ballista-bolt");
    expect(next.retestOf[added]).toBe("ballista-bolt");
    expect(next.order[added]).toHaveLength(4);
  });

  it("leaves the set alone when the idea has no other question to offer", () => {
    const ids = QUESTIONS.filter((q) => q.concept === "legend-rule").map((q) => q.id);
    const s = newSession("review", ids, TODAY, {}, fixed);
    expect(addRetest(s, ids[0], {}, 4, fixed)).toBe(s);
    // ...or none at a level that's open yet.
    const basics = QUESTIONS.filter((q) => q.concept === "layers-timestamp" && q.tier === 1).map((q) => q.id);
    const low = newSession("level", basics, TODAY, { unit: "layers", tier: 1 }, fixed);
    expect(addRetest(low, basics[0], {}, 1, fixed)).toBe(low);
  });
});

describe("what's stored", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("keeps ideas and units in one synced map, and reads them back apart", () => {
    const { storage, win } = installBrowserStubs();
    let told = 0;
    win.addEventListener("bt-userdata-local", () => told++);
    const entry = recordAnswer(undefined, "ballista-bolt", true, TODAY, 5);
    saveConceptProgress("abilities-alone", entry);
    saveUnitMark("stack", { t: 6, placed: 1, best: 1 });
    expect(Object.keys(JSON.parse(storage.getItem(PROGRESS_KEY)!)).sort()).toEqual(["abilities-alone", "unit:stack"]);
    expect(loadProgress()).toEqual({ "abilities-alone": entry });
    expect(loadMarks()).toEqual({ stack: { t: 6, placed: 1, best: 1 } });
    expect(told).toBe(2);
  });

  it("reads progress saved before levels existed", () => {
    const { storage } = installBrowserStubs();
    storage.setItem(PROGRESS_KEY, JSON.stringify({ targets: learned(1, TODAY, { "oath-target": 3 }) }));
    const progress = loadProgress();
    expect(loadMarks()).toEqual({});
    // Seen, but with no result kept: it doesn't count towards the level either way.
    expect(levelState("targets", 2, progress, {})).toMatchObject({ right: 0, answered: 0 });
    expect(unitState("targets", progress).started).toBe(true);
  });
});
