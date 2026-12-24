import { writeFileSync, readFileSync } from "node:fs";
const H = { "User-Agent": "rules-check/1.0", Accept: "application/json", "Content-Type": "application/json" };
const inCube = new Set(JSON.parse(readFileSync("cube.json", "utf8")).map((c) => c.n) // cube.json = [{n: card name}], from the live Cube Cobra list);
const names = `Oko, Thief of Crowns|Figure of Destiny|Celestial Colonnade|Creeping Tar Pit|Restless Vinestalk|The Wondrous Wasp|Tishana's Tidebinder|Toxic Deluge|Dismember|Territorial Kavu|Barrowgoyf|Urza's Saga|Urza, Lord High Artificer|Lion Sash|Kaldra Compleat|Lightning Greaves|Umezawa's Jitte|Skullclamp|Cori-Steel Cutter|Sword of the Meek|Samut, Hazoret's Champion|Hexing Squelcher|Ulvenwald Oddity|Keen-Eyed Curator|Life // Death|Badgermole Cub|Smuggler's Copter|Ghost Vacuum|Guide of Souls|Hexdrinker|Dragon's Rage Channeler|Luminarch Aspirant|Lavaspur Boots|Walking Ballista|Harvester of Misery|Eagles of the North|Hero of Bladehold|Mother of Runes|Kaito, Bane of Nightmares|Magda, Brazen Outlaw|Griselbrand|Ragavan, Nimble Pilferer|The Wandering Emperor|Thalia, Guardian of Thraben|Noble Hierarch|Sylvan Caryatid|True-Name Nemesis|Emrakul, the Aeons Torn|Blood Moon|Dress Down|Humility|Urborg, Tomb of Yawgmoth|Control Magic|Sower of Temptation|Act of Treason|Gilded Drake|Phyrexian Metamorph|Fable of the Mirror-Breaker|Saheeli, Sublime Artificer|Shifting Woodland|Three Steps Ahead|Fractured Identity|Esika's Chariot|Sin, Spira's Punishment|Springheart Nantuko|Sphinx of False Conclusions|Vaultborn Tyrant|Fanatic of Rhonas|Sage of the Skies|Lutri, the Spellchaser|Brain Freeze|Tendrils of Agony|Chain Lightning|Lose Focus|Ocelot Pride|Elspeth, Storm Slayer|Jace, Vryn's Prodigy|Sedgemoor Witch|Witherbloom Apprentice|Containment Priest|Vengevine|Archon of Cruelty|Snapcaster Mage|Sol Ring|The One Ring|Lightning Bolt|Displacer Kitten|Dack Fayden|Bilbo, Luckwearer|Thieving Skydiver|Invert Polarity|Wishclaw Talisman|Portal to Phyrexia|Reanimate|Animate Dead|Necromancy|Avacyn, Angel of Horror|Palace Jailer|Phelia, Exuberant Shepherd|Coveted Jewel|Sheoldred, the Apocalypse|Dauthi Voidwalker|Swords to Plowshares|Brainstorm|Sneak Attack|Thraben Inspector|Hullbreacher|Orcish Bowmasters|Fury|Grief|Subtlety|Force of Will|Mana Drain|Unholy Heat|Fatal Push|Show and Tell|Parallax Wave|Wheel of Fortune|Sunfall|Goryo's Vengeance|Oath of Druids|Flooded Strand|Thassa's Oracle|Giver of Runes|Sylvan Safekeeper|Stoneforge Mystic|Batterskull|Mishra's Factory|Mutavault|Karn, Scion of Urza|Tezzeret, Cruel Captain|Emperor of Bones|Alpha Deathclaw|Seasoned Dungeoneer|Nadu, Winged Wisdom`.split("|");
const data = [];
for (let i = 0; i < names.length; i += 70) {
  const res = await fetch("https://api.scryfall.com/cards/collection", { method: "POST", headers: H, body: JSON.stringify({ identifiers: names.slice(i, i + 70).map((name) => ({ name })) }) });
  const body = await res.json();
  if (body.not_found?.length) console.log("NOT FOUND", JSON.stringify(body.not_found));
  data.push(...body.data);
  await new Promise((r) => setTimeout(r, 300));
}
const out = {};
for (const c of data) {
  const faces = c.card_faces ?? [c];
  const text = faces.map((f) => (c.card_faces ? `[${f.name} | ${f.mana_cost || "no cost"} | ${f.type_line}${f.power != null ? " | " + f.power + "/" + f.toughness : ""}${f.loyalty ? " | loyalty " + f.loyalty : ""}] ` : "") + (f.oracle_text ?? "")).join("\n//\n");
  const head = c.card_faces ? c.type_line : `${c.mana_cost || "no cost"} | ${c.type_line}${c.power != null ? " | " + c.power + "/" + c.toughness : ""}${c.loyalty ? " | loyalty " + c.loyalty : ""}`;
  await new Promise((r) => setTimeout(r, 250));
  const rr = await fetch(c.rulings_uri, { headers: H });
  const rulings = rr.ok ? (await rr.json()).data.map((x) => x.comment) : ["HTTP " + rr.status];
  out[c.name] = { inCube: inCube.has(c.name), mv: c.cmc, line: head, text, rulings };
}
writeFileSync("cards.json", JSON.stringify(out, null, 1));
const bad = Object.entries(out).filter(([, v]) => v.rulings[0]?.startsWith("HTTP"));
console.log(Object.keys(out).length, "cards;", bad.length, "ruling failures;", "outside cube:", Object.entries(out).filter(([, v]) => !v.inCube).map(([n]) => n).join(", "));
