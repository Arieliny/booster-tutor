// Run from the work folder: node <repo>/scripts/rules-questions/compare.cjs answers.json   (the checker file, next to key.json)
const fs = require("fs");
const file = process.argv[2];
const key = JSON.parse(fs.readFileSync("key.json", "utf8"));
const ans = JSON.parse(fs.readFileSync(file, "utf8"));
let agree = 0;
for (const a of ans) {
  const same = a.answer === key[a.id];
  if (same) agree++;
  if (!same || a.verdict !== "ok" || (a.problems || []).length || a.confidence !== "high")
    console.log(`\n## ${a.id}: checker ${a.answer} (${a.confidence}) vs key ${key[a.id]} ${same ? "AGREE" : "*** DISAGREE ***"} | verdict ${a.verdict}\n   ${a.reasoning}\n   PROBLEMS: ${(a.problems || []).join(" || ") || "none"}`);
}
console.log(`\n${file}: ${agree}/${ans.length} agree with the key; verdicts`, JSON.stringify(ans.reduce((m, a) => ((m[a.verdict] = (m[a.verdict] || 0) + 1), m), {})));
