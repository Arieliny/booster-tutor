// Rebuild the local data/cr.json (gitignored) from a rules text file already on disk,
// so `npm test` checks cited rule numbers against the same rules the questions were written from:
//   node scripts/rules-questions/local-cr.mjs <path to rules.txt> <source url>
import { readFileSync, writeFileSync } from "node:fs";
import { parseCr } from "../../api/_cr-parse.js";
const [, , file, source = "local file"] = process.argv;
const cr = parseCr(readFileSync(file, "utf8"), source);
const n = Object.keys(cr.rules).length;
if (n < 1000) throw new Error(`only ${n} rules parsed`);
writeFileSync(new URL("../../data/cr.json", import.meta.url), JSON.stringify(cr));
console.log(`CR effective ${cr.effective}: ${n} rules -> data/cr.json`);
