// node scripts/rules-questions/merge.cjs src/data/rules-practice.json accepted.json   (accepted.json = {concepts:[...], questions:[...]})
const fs = require("fs");
const [, , path, addPath] = process.argv;
const raw = fs.readFileSync(path, "utf8");
const crlf = raw.includes("\r\n");
const bank = JSON.parse(raw);
const add = JSON.parse(fs.readFileSync(addPath, "utf8"));
const haveC = new Set(bank.concepts.map((c) => c.id));
for (const c of add.concepts) { if (haveC.has(c.id)) continue; bank.concepts.push(c); haveC.add(c.id); }
const have = new Set(bank.questions.map((q) => q.id));
for (const q of add.questions) { if (have.has(q.id)) throw new Error("already there: " + q.id); if (!haveC.has(q.concept)) throw new Error("no idea " + q.concept); bank.questions.push(q); have.add(q.id); }
const unitOrder = new Map(bank.units.map((u, i) => [u.id, i]));
const conceptOf = new Map(bank.concepts.map((c) => [c.id, c]));
bank.concepts.sort((a, b) => unitOrder.get(a.unit) - unitOrder.get(b.unit));
const conceptOrder = new Map(bank.concepts.map((c, i) => [c.id, i]));
bank.questions.sort((a, b) => unitOrder.get(conceptOf.get(a.concept).unit) - unitOrder.get(conceptOf.get(b.concept).unit) || a.tier - b.tier || conceptOrder.get(a.concept) - conceptOrder.get(b.concept));
const one = (v) => JSON.stringify(v);
let text =
  "{\n" +
  `  "checked": ${one(bank.checked)},\n` +
  `  "units": [\n${bank.units.map((u) => "    " + one(u)).join(",\n")}\n  ],\n` +
  `  "concepts": [\n${bank.concepts.map(({ id, unit, name, lesson }) => "    " + one({ id, unit, name, lesson })).join(",\n")}\n  ],\n` +
  `  "questions": [\n${bank.questions.map(({ id, concept, tier, cards, scene, q, opts, a, why, rules }) => "    " + JSON.stringify({ id, concept, tier, cards, scene, q, opts, a, why, rules }, null, 1).replace(/\n\s*/g, " ")).join(",\n\n")}\n  ]\n}\n`;
JSON.parse(text);
if (crlf) text = text.replace(/\n/g, "\r\n");
fs.writeFileSync(path, text);
console.log(bank.units.length, "units,", bank.concepts.length, "ideas,", bank.questions.length, "questions");
for (const u of bank.units) { const qs = bank.questions.filter((q) => conceptOf.get(q.concept).unit === u.id); console.log(u.id.padEnd(12), [1, 2, 3, 4].map((t) => qs.filter((q) => q.tier === t).length).join(" ")); }
