// Run from the work folder: node <repo>/scripts/rules-questions/validate.cjs <repo>/src/data/rules-practice.json draft-a.json [draft-b.json ...]
const fs = require("fs");
const [, , bankPath, ...files] = process.argv;
const bank = JSON.parse(fs.readFileSync(bankPath, "utf8"));
const cards = JSON.parse(fs.readFileSync("cards.json", "utf8"));
const norm = (s) => s.replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014\u2212]/g, "-").replace(/\s+/g, " ").toLowerCase().trim();
const crLines = fs.readFileSync("rules.txt", "utf8").split(/\r?\n/);
const crNorm = norm(crLines.join(" "));
const ruleNums = new Set(crLines.map((l) => (l.match(/^(\d{3}\.\d+[a-z]?)\.? /) || [])[1]).filter(Boolean));
const cardNorm = norm(Object.values(cards).map((c) => c.text + " " + c.rulings.join(" ")).join(" "));
const ids = new Set(bank.questions.map((q) => q.id));
const conceptIds = new Set(bank.concepts.map((c) => c.id));
let problems = 0;
const say = (f, id, msg) => { problems++; console.log(`[${f}] ${id}: ${msg}`); };
for (const f of files) {
  const o = JSON.parse(fs.readFileSync(f, "utf8"));
  for (const c of o.concepts || []) conceptIds.add(c.id);
  const count = {};
  for (const q of o.questions) {
    count[q.concept + " T" + q.tier] = (count[q.concept + " T" + q.tier] || 0) + 1;
    if (ids.has(q.id)) say(f, q.id, "duplicate id"); ids.add(q.id);
    if (!/^[a-z0-9-]+$/.test(q.id)) say(f, q.id, "bad id");
    if (!conceptIds.has(q.concept)) say(f, q.id, "unknown concept " + q.concept);
    if (![1, 2, 3, 4].includes(q.tier)) say(f, q.id, "bad tier");
    if (!Array.isArray(q.opts) || q.opts.length !== 4 || new Set(q.opts).size !== 4) say(f, q.id, "needs 4 different options");
    if (!(q.a >= 0 && q.a <= 3)) say(f, q.id, "bad answer index");
    if (!Array.isArray(q.scene) || !q.scene.length || !Array.isArray(q.why) || !q.why.length) say(f, q.id, "scene/why must be arrays");
    for (const n of q.cards || []) if (!cards[n]) say(f, q.id, "card not in pack: " + n);
    const all = [...q.scene, q.q, ...q.opts, ...q.why].join(" ");
    for (const n of Object.keys(cards)) { const short = n.split(",")[0]; if (new RegExp("(^|[^A-Za-z])" + short.replace(/[.*+?^${}()|[\]\\]/g, "\\if (all.includes(short) && ") + "([^A-Za-z]|$)").test(all) && !q.cards.includes(n) && short.length > 4 && !q.cards.some((c) => c.includes(short))) say(f, q.id, "mentions a card missing from cards[]: " + n); }
    if (/\u2014/.test(all)) say(f, q.id, "em dash");
    if (/enters the battlefield/i.test(all)) say(f, q.id, "old wording 'enters the battlefield'");
    const sl = q.scene.join(" ").length; if (sl > 420) say(f, q.id, "long scene " + sl);
    for (const o2 of q.opts) if (o2.length > 190) say(f, q.id, "long option " + o2.length);
    for (const [num] of q.rules || []) if (num !== "Ruling" && !ruleNums.has(num)) say(f, q.id, "rule not in CR: " + num);
    if (!q.rules?.length) say(f, q.id, "no rules");
    for (const e of q.evidence || []) {
      const qt = norm(e.quote || "").replace(/^["'.\s]+|["'.\s]+$/g, "");
      const parts = qt.split(/\s*\.\.\.\s*|\s*\[\u2026\]\s*|\u2026/).filter((p) => p.length > 12);
      for (const p of parts) if (!crNorm.includes(p) && !cardNorm.includes(p)) say(f, q.id, `quote not found (${e.source}): "${p.slice(0, 90)}"`);
    }
    if (!q.evidence?.length) say(f, q.id, "no evidence");
  }
  console.log(f, o.questions.length, "questions", JSON.stringify(count), "dropped:", (o.dropped || []).length);
}
console.log(problems, "problems");
