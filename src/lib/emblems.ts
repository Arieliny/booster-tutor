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

export const emblemArt = (name: string): string | undefined => EMBLEMS.find((e) => e.name === name)?.art;
/** Who painted an emblem's art (credited on the emblem screen, since the badge shows the art crop). */
export const emblemArtist = (name: string): string | undefined => EMBLEMS.find((e) => e.name === name)?.artist;

/**
 * The planeswalker's short name for an emblem badge: "Elspeth, Knight-Errant" -> "Elspeth",
 * "Liliana of the Dark Realms" -> "Liliana", "Teferi Akosa of Zhalfir" -> "Teferi Akosa".
 * "Essence of Ajani" and "The Capitoline Triad" stay whole.
 */
export function emblemShortName(name: string): string {
  const s = name.split(",")[0].replace(/ (of )?the .*$/i, "");
  const of = s.match(/^(.+?) of .+$/);
  return of && of[1].includes(" ") ? of[1] : s;
}

/**
 * A short word or two from the title that tells apart emblems with the same short name, for the
 * badge's second line: "Kaito, Bane of Nightmares" -> "Bane", "Kaito, Cunning Infiltrator" ->
 * "Infiltrator", "Liliana of the Dark Realms" -> "Dark Realms", "Liliana, the Last Hope" -> "Last Hope".
 */
export function emblemTag(name: string): string {
  const label = emblemShortName(name);
  let rest = name.includes(",") ? name.slice(name.indexOf(",") + 1).trim() : name.slice(label.length).trim();
  rest = rest.replace(/^(of )?the /i, "").replace(/^of /i, "");
  rest = rest.split(/ of /i)[0];
  if (rest.includes(" ") && rest.length > 11) rest = rest.split(" ").pop()!;
  return rest;
}

/**
 * The emblem badges on a life card: each emblem by its planeswalker with how many copies, up to two
 * badges; with three or more different ones the rest fold into `more` (how many emblems that is).
 * Two badges that would say the same name each get a `tag` (Ari 2026-11-29: two Kaitos looked alike).
 */
export function emblemBadges(names: string[]): { badges: { name: string; label: string; tag?: string; count: number }[]; more: number } {
  const counts = new Map<string, number>();
  for (const n of names) counts.set(n, (counts.get(n) ?? 0) + 1);
  const all = [...counts].map(([name, count]) => ({ name, label: emblemShortName(name), count }));
  if (all.length > 2) return { badges: [all[0]], more: names.length - all[0].count };
  if (all.length === 2 && all[0].label === all[1].label) return { badges: all.map((b) => ({ ...b, tag: emblemTag(b.name) })), more: 0 };
  return { badges: all, more: 0 };
}

/**
 * Where the words go inside an emblem badge, in the badge's own 120 x 80 units (so the text scales with
 * the badge): the name on one, two or three lines, whichever lets it be biggest, centred in the badge's
 * window (above its V), and the tag (if any) on a smaller line under it. `y` is each line's baseline.
 */
export function badgeLayout(label: string, tag?: string): { text: string; size: number; y: number; tag?: boolean }[] {
  const WIDTH = 78; // the window is about 92 wide; keep clear of its rim
  const HEIGHT = 40;
  const CENTRE = 31; // the window's middle, above the V
  const CHAR = 0.68; // a bold capital's width, in ems (roughly)
  const fitWidth = (s: string) => WIDTH / (CHAR * Math.max(1, s.length));
  const words = label.toUpperCase().split(" ");
  // Every way to split the name into up to three lines, keeping words whole.
  const splits: string[][] = [[words.join(" ")]];
  for (let i = 1; i < words.length; i++) {
    splits.push([words.slice(0, i).join(" "), words.slice(i).join(" ")]);
    for (let j = i + 1; j < words.length; j++) splits.push([words.slice(0, i).join(" "), words.slice(i, j).join(" "), words.slice(j).join(" ")]);
  }
  const tagText = tag?.toUpperCase();
  let best: { lines: string[]; size: number; tagSize: number } | null = null;
  for (const lines of splits) {
    let size = Math.min(19, ...lines.map(fitWidth));
    let tagSize = tagText ? Math.min(size * 0.62, fitWidth(tagText)) : 0;
    const tall = lines.length * size * 1.05 + (tagText ? tagSize * 1.2 : 0);
    if (tall > HEIGHT) {
      size *= HEIGHT / tall;
      tagSize *= HEIGHT / tall;
    }
    if (!best || size > best.size + 0.01) best = { lines, size, tagSize };
  }
  const { lines, size, tagSize } = best!;
  const tall = lines.length * size * 1.05 + (tagText ? tagSize * 1.2 : 0);
  let top = CENTRE - tall / 2;
  const out: { text: string; size: number; y: number; tag?: boolean }[] = [];
  for (const text of lines) {
    out.push({ text, size, y: top + size * 0.85 });
    top += size * 1.05;
  }
  if (tagText) out.push({ text: tagText, size: tagSize, y: top + tagSize * 1.0, tag: true });
  return out;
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
