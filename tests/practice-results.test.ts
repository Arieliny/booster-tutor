import { describe, expect, it } from "vitest";
import { report, summarize } from "../scripts/rules-questions/results-summary.mjs";
import bank from "../src/data/rules-practice.json";
import { courseState, recordAnswer, unitQuestions, type Marks, type Progress } from "../src/lib/rules-practice";

/** Answers stored the way the app stores them. */
function answer(progress: Progress, results: [string, boolean][], now: number): Progress {
  const next = { ...progress };
  for (const [qid, ok] of results) {
    const q = bank.questions.find((x) => x.id === qid)!;
    next[q.concept] = recordAnswer(next[q.concept], qid, ok, "2026-12-24", now);
  }
  return next;
}

describe("the practice results report", () => {
  it("says so when nothing is stored", () => {
    const s = summarize(bank, {});
    expect(s.answered).toBe(0);
    expect(report(s)).toMatch(/No answers stored yet/);
  });

  it("counts answers and lists a missed idea with the question that is wrong now", () => {
    const [a, b, c] = unitQuestions("layers", 1);
    const progress = answer({}, [[a.id, true], [c.id, true], [b.id, false]], 1000);
    const s = summarize(bank, progress);
    expect(s).toMatchObject({ answered: 3, right: 2, wrong: 1, questionsSeen: 3, questionsTotal: bank.questions.length });
    const missed = s.weak.find((i) => i.id === b.concept)!;
    expect(missed.retest).toBe(true);
    expect(missed.wrongNow).toEqual([{ id: b.id, tier: 1 }]);
    expect(report(s)).toContain(`layers/${b.concept}`);
  });

  it("drops a question from 'wrong now' once it is answered right, but keeps the miss on record", () => {
    const [q] = unitQuestions("stack", 1);
    const s = summarize(bank, answer(answer({}, [[q.id, false]], 1000), [[q.id, true]], 2000));
    const idea = s.weak.find((i) => i.id === q.concept)!;
    expect(idea).toMatchObject({ wrong: 1, right: 1, retest: false, wrongNow: [] });
  });

  it("puts ideas still to get right ahead of ones already fixed", () => {
    const [fixed] = unitQuestions("stack", 1);
    const [open] = unitQuestions("combat", 1);
    let p = answer({}, [[fixed.id, false], [fixed.id, false], [open.id, false]], 1000);
    p = answer(p, [[fixed.id, true]], 2000);
    expect(summarize(bank, p).weak.map((i) => i.id)).toEqual([open.concept, fixed.concept]);
  });

  it("agrees with the app on which levels are passed, tested-out levels included", () => {
    const progress = answer({}, unitQuestions("stack", 1).map((q): [string, boolean] => [q.id, true]), 1000);
    const marks: Marks = { copy: { t: 1, placed: 2, best: 2 } };
    const stored = { ...progress, "unit:copy": marks.copy };
    const s = summarize(bank, stored);
    for (const u of courseState(progress, marks)) {
      const mine = s.units.find((x) => x.id === u.unit.id)!;
      expect(mine.reached, u.unit.id).toBe(u.reached);
      expect(mine.levels.map((l) => l.passed), u.unit.id).toEqual(u.levels.map((l) => l.passed));
    }
    expect(s.units.find((u) => u.id === "copy")!.levels[1].placed).toBe(true);
  });

  it("sets aside results stored under an idea the bank no longer has", () => {
    const s = summarize(bank, { "gone-idea": { t: 1, box: 0, due: "2026-12-24", retest: true, seen: {}, right: 0, wrong: 3 } });
    expect(s.unknown).toEqual(["gone-idea"]);
    expect(s.answered).toBe(0);
  });
});
