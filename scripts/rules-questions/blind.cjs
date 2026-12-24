// Run from the work folder: node <repo>/scripts/rules-questions/blind.cjs draft-a.json [...] -> blind.json (no answers) and key.json
const fs = require("fs");
const letters = "ABCD";
const all = process.argv.slice(2).flatMap((f) => JSON.parse(fs.readFileSync(f, "utf8")).questions);
const blind = all.map((q) => ({ id: q.id, cards: q.cards, scene: q.scene, question: q.q, options: Object.fromEntries(q.opts.map((o, i) => [letters[i], o])) }));
fs.writeFileSync("blind.json", JSON.stringify(blind, null, 1));
fs.writeFileSync("key.json", JSON.stringify(Object.fromEntries(all.map((q) => [q.id, letters[q.a]])), null, 1));
console.log(blind.length, "questions written to blind.json");
