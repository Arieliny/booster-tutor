import { EMBLEMS } from "./emblems-data";

export { EMBLEMS };

/** The Ring's abilities, gained top to bottom as the Ring tempts you (Oracle text, LTR). */
export const RING_ABILITIES = [
  "Your Ring-bearer is legendary and can't be blocked by creatures with greater power.",
  "Whenever your Ring-bearer attacks, draw a card, then discard a card.",
  "Whenever your Ring-bearer becomes blocked by a creature, that creature's controller sacrifices it at end of combat.",
  "Whenever your Ring-bearer deals combat damage to a player, each opponent loses 3 life.",
];

export const emblemText = (name: string): string => EMBLEMS.find((e) => e.name === name)?.text ?? "";

/** The planeswalker's short name for an emblem badge: "Elspeth, Knight-Errant" -> "Elspeth", "Liliana of the Dark Realms" -> "Liliana". */
export const emblemShortName = (name: string): string => name.split(",")[0].replace(/ (of )?the .*$/i, "");

/**
 * The emblem badges on a life card: each emblem by its planeswalker with how many copies, up to two
 * badges; with three or more different ones the rest fold into `more` (how many emblems that is).
 */
export function emblemBadges(names: string[]): { badges: { name: string; label: string; count: number }[]; more: number } {
  const counts = new Map<string, number>();
  for (const n of names) counts.set(n, (counts.get(n) ?? 0) + 1);
  const all = [...counts].map(([name, count]) => ({ name, label: emblemShortName(name), count }));
  if (all.length <= 2) return { badges: all, more: 0 };
  return { badges: [all[0]], more: names.length - all[0].count };
}

/** Emblems whose name or text has every word typed (any order, any case). */
export function searchEmblems(q: string): { name: string; text: string }[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return EMBLEMS;
  return EMBLEMS.filter((e) => {
    const hay = `${e.name} ${e.text}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  }).sort((a, b) => Number(!words.every((w) => a.name.toLowerCase().includes(w))) - Number(!words.every((w) => b.name.toLowerCase().includes(w))));
}
