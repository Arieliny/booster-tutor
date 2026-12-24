/**
 * Turns the owner's stored Rules practice results into a short report: where each unit
 * stands, which ideas were missed, and which questions were last answered wrong. Pure, so
 * tests can run it (tests/practice-results.test.ts). The reading is done in results.mjs.
 *
 * The stored map is the one the app syncs (src/lib/rules-practice.ts, api/userdata.ts):
 *   <idea id>  -> { t, box, due, retest, seen: {qid: when}, ok: {qid: right?}, right, wrong }
 *   unit:<id>  -> { t, placed, best }
 */

const PASS_RIGHT = 4; // same as src/lib/rules-practice.ts
const TIERS = [1, 2, 3, 4];

/**
 * @param bank   src/data/rules-practice.json
 * @param stored the practice map as stored: idea ids and unit:<id> marks together
 */
export function summarize(bank, stored) {
  const conceptById = new Map(bank.concepts.map((c) => [c.id, c]));
  const marks = {};
  const progress = {};
  const unknown = [];
  for (const [id, v] of Object.entries(stored ?? {})) {
    if (!v || typeof v !== "object") continue;
    if (id.startsWith("unit:")) marks[id.slice(5)] = v;
    else if (conceptById.has(id)) progress[id] = v;
    else unknown.push(id); // an idea that has since been renamed or removed
  }
  const last = (q) => progress[q.concept]?.ok?.[q.id];

  const units = bank.units.map((u) => {
    const mine = bank.questions.filter((q) => conceptById.get(q.concept)?.unit === u.id);
    const levels = TIERS.map((tier) => {
      const qs = mine.filter((q) => q.tier === tier);
      const results = qs.map(last);
      const right = results.filter((r) => r === true).length;
      const wrong = results.filter((r) => r === false).length;
      const need = Math.min(PASS_RIGHT, qs.length);
      const placed = (marks[u.id]?.placed ?? 0) >= tier;
      return { tier, total: qs.length, right, wrong, unseen: qs.length - right - wrong, passed: qs.length > 0 && (placed || right >= need), placed };
    });
    let reached = 0;
    while (reached < levels.length && levels[reached].passed) reached++;
    return { id: u.id, name: u.name, reached, levels };
  });

  const ideas = bank.concepts
    .map((c) => {
      const p = progress[c.id];
      const qs = bank.questions.filter((q) => q.concept === c.id);
      return {
        id: c.id,
        unit: c.unit,
        name: c.name,
        right: p?.right ?? 0,
        wrong: p?.wrong ?? 0,
        retest: !!p?.retest,
        box: p?.box ?? 0,
        lastAnswered: p?.t ?? 0,
        questions: qs.length,
        unseen: qs.filter((q) => last(q) === undefined).length,
        wrongNow: qs.filter((q) => last(q) === false).map((q) => ({ id: q.id, tier: q.tier })),
      };
    })
    .filter((i) => i.right + i.wrong > 0);

  // The ideas worth more questions: still being retested first, then by misses.
  const weak = ideas
    .filter((i) => i.wrong > 0)
    .sort((a, b) => Number(b.retest) - Number(a.retest) || b.wrong - a.wrong || b.lastAnswered - a.lastAnswered);

  const answered = ideas.reduce((n, i) => n + i.right + i.wrong, 0);
  const seen = bank.questions.filter((q) => last(q) !== undefined).length;
  return {
    answered,
    right: ideas.reduce((n, i) => n + i.right, 0),
    wrong: ideas.reduce((n, i) => n + i.wrong, 0),
    questionsSeen: seen,
    questionsTotal: bank.questions.length,
    lastAnswered: Math.max(0, ...ideas.map((i) => i.lastAnswered)),
    units,
    weak,
    ideas,
    unknown,
  };
}

/** The report as plain text. */
export function report(s) {
  const out = [];
  if (!s.answered) {
    out.push("No answers stored yet: nothing has been practised on this account (or it has not synced).");
    return out.join("\n");
  }
  const when = new Date(s.lastAnswered).toISOString().slice(0, 10);
  out.push(`Answers: ${s.answered} (${s.right} right, ${s.wrong} wrong). Questions seen: ${s.questionsSeen} of ${s.questionsTotal}. Last answer: ${when}.`);
  out.push("", "UNITS (levels passed; per level: right / wrong / not seen)");
  for (const u of s.units) {
    const lv = u.levels.map((l) => `L${l.tier} ${l.right}/${l.wrong}/${l.unseen}${l.placed ? " tested out" : l.passed ? " passed" : ""}`).join("   ");
    out.push(`  ${u.name.padEnd(22)} ${u.reached}/4   ${lv}`);
  }
  out.push("", "IDEAS MISSED (most in need first)");
  if (!s.weak.length) out.push("  none");
  for (const i of s.weak) {
    const now = i.wrongNow.length ? `  wrong now: ${i.wrongNow.map((q) => `${q.id} (L${q.tier})`).join(", ")}` : "";
    out.push(`  ${i.unit}/${i.id}: ${i.wrong} wrong, ${i.right} right${i.retest ? ", still to get right" : ""}, ${i.unseen} of ${i.questions} questions not seen${now}`);
  }
  const dry = s.ideas.filter((i) => i.unseen === 0);
  out.push("", "IDEAS WITH NO FRESH QUESTIONS LEFT");
  out.push(dry.length ? `  ${dry.map((i) => `${i.unit}/${i.id}`).join(", ")}` : "  none");
  if (s.unknown.length) out.push("", `Stored under ideas no longer in the bank (ignored): ${s.unknown.join(", ")}`);
  return out.join("\n");
}
