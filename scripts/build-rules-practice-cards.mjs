/**
 * Card texts for Rules practice, so a question's cards can be read offline.
 * Reads every card named in src/data/rules-practice.json, asks Scryfall for
 * their Oracle texts (one request for up to 75 cards), and writes
 * src/data/rules-practice-cards.json.
 *
 *   node --use-system-ca scripts/build-rules-practice-cards.mjs
 *
 * Run it after adding questions that name new cards (tests fail until you do).
 */
import { readFileSync, writeFileSync } from "node:fs";

const bank = JSON.parse(readFileSync("src/data/rules-practice.json", "utf8"));
const names = [...new Set(bank.questions.flatMap((q) => q.cards))].sort();
const out = {};
for (let i = 0; i < names.length; i += 75) {
  const batch = names.slice(i, i + 75);
  const res = await fetch("https://api.scryfall.com/cards/collection", {
    method: "POST",
    headers: { "User-Agent": "BoosterTutor-rules-practice/1.0", Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ identifiers: batch.map((name) => ({ name })) }),
  });
  if (!res.ok) throw new Error(`Scryfall refused the card list (HTTP ${res.status}). Wait a minute and run this again.`);
  const body = await res.json();
  if (body.not_found?.length) {
    throw new Error(`Scryfall has no card named ${body.not_found.map((n) => `"${n.name}"`).join(", ")}. Fix the names in rules-practice.json.`);
  }
  for (const c of body.data) {
    const face = c.card_faces?.[0] ?? c;
    const name = batch.find((n) => n === c.name || n === face.name) ?? c.name;
    const pt = face.power !== undefined ? ` ${face.power}/${face.toughness}` : "";
    // Two-faced cards: the other face's text follows the front's, under its own name.
    const back = (c.card_faces ?? []).slice(1).map((f) => `${f.name} (other face): ${f.oracle_text}`);
    const text = [face.oracle_text ?? c.oracle_text ?? "", ...back].join("\n");
    out[name] = { cost: face.mana_cost ?? c.mana_cost ?? "", type: `${face.type_line ?? c.type_line}${pt}`, text };
  }
  await new Promise((r) => setTimeout(r, 500));
}
const sorted = Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
writeFileSync("src/data/rules-practice-cards.json", JSON.stringify(sorted, null, 2) + "\n");
console.log(`Wrote ${Object.keys(sorted).length} cards.`);
