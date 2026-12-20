import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CMC_FACETS,
  COLOR_FACETS,
  CUBE_KEYS,
  CUBE_SHORT,
  RARITY_FACETS,
  KEY_POLARITY,
  STATUSES,
  STATUS_LABEL,
  STATUS_SHORTCUT,
  TYPE_FACETS,
  allCardIds,
  allImageUrls,
  card,
  choicesFor,
  hasCard,
  isExtra,
  isLookedUp,
  normalizeStatus,
  persistIfLookedUp,
  registerLookup,
  scryfallCard,
  statusFor,
  summarize,
  cmcFacet,
  colorFacet,
  cubeUnion,
  artChoice,
  data,
  fallbackImageUrls,
  hasBackImage,
  scryfallPrintings,
  setArtChoice,
  frontName,
  hasType,
  historyEvents,
  imageUrl,
  inMyCube,
  cardTags,
  benchIds,
  owns,
  isStaple,
  relevantCardIds,
  changeList,
  longDate,
  loadDecisions,
  mergeDecisions,
  myCubeSections,
  reloadSyncedData,
  logById,
  members,
  saveDecisions,
  storageWritable,
  searchText,
  setIds,
  shortDate,
  type ChangeKind,
  type CmcFacet,
  type CubeChange,
  type ColorFacet,
  type CubeKey,
  type CubeSectionKey,
  type Decisions,
  type LogKey,
  type Printing,
  type ReviewCard,
  type Status,
  type Summary,
  type TypeFacet,
} from "../lib/cube-review";
import { gradeTone, primaryGrade, setReview, type SetReviewCard } from "../lib/set-review";
import { signed, winRate, winRateRank, WIN_RATE_AVERAGE, WIN_RATE_SOURCE, type WinRate } from "../lib/win-rates";
import { ManaCost } from "./ManaCost";
import { PIP_STYLE, SYMBOL_URI } from "../lib/mana";
import { OfflinePanel } from "./OfflinePanel";
import { CubeReviewSummary, DecisionsSync } from "./CubeReviewSummary";
import { CubeShape } from "./CubeShape";
import { CommitChanges } from "./CommitChanges";
import { CubeCobraCheck } from "./CubeCobraCheck";
import { combosFor, comboState, inCubeAfter, type Combo, type ComboState } from "../lib/combos";
import { ARCHETYPES, ROLES, ROLE_LABEL, ROLE_HELP, parseTag, type Role } from "../lib/archetypes";
import { CardLookup } from "./CardLookup";
import { useCardDb } from "../lib/card-db";
import { REMOTE_CHANGE_EVENT } from "../lib/user-sync";
import { useBackToClose } from "../lib/use-back-to-close";
import { useAuth } from "../lib/auth-context";
import { can } from "../lib/auth";
import { startQuestionAbout } from "../lib/judge";
import { navigateTo } from "../lib/routes";
import { Rulings } from "./Rulings";
import { Icon, type IconName } from "./Icon";
import { PageHeader } from "./PageHeader";
import { Sheet } from "./Sheet";

type View = "home" | "cube" | "compare" | "changelog" | "all" | "decisions" | "summary" | "shape" | "bench" | "commit";
type Member = "in" | "out" | "any";
type LogKind = "all" | "add" | "cut";
type Layout = "grid" | "list";
type SortKey = "name" | "cmc" | "grade" | "role" | "winBest" | "winWorst";
type StatusFilter = Status | "none";

interface Ui {
  member: Record<CubeKey, Member>;
  log: LogKey;
  logKind: LogKind;
  /** Changelog: only adds that are still in and cuts that are still out. */
  logStands: boolean;
  hideMine: boolean;
  layout: Partial<Record<View, Layout>>;
  sort: Partial<Record<View, SortKey>>;
  colors: ColorFacet[];
  types: TypeFacet[];
  cmcs: CmcFacet[];
  rarities: string[];
  statuses: StatusFilter[];
  /** Base cube filter: only base cards, only the rest ("flex"), or all. */
  base: "any" | "base" | "flex";
  /** Only cards tagged for this archetype ("" = any). */
  archetype: string;
  /** Staples only, non-staples only, or all. */
  staple: "any" | "staple" | "not";
  autoAdvance: boolean;
}

const DEFAULT_UI: Ui = {
  member: { mine: "out", lsv: "in", mtgo: "any", arena: "any" },
  log: "lsv",
  logKind: "all",
  logStands: false,
  hideMine: false,
  layout: {},
  sort: {},
  colors: [],
  types: [],
  cmcs: [],
  rarities: [],
  statuses: [],
  base: "any",
  archetype: "",
  staple: "any",
  autoAdvance: true,
};

const UI_KEY = "booster-tutor-cube-review-ui-v1";
const ANY_MEMBER: Record<CubeKey, Member> = { mine: "any", lsv: "any", mtgo: "any", arena: "any" };

function loadUi(): Ui {
  try {
    const s = localStorage.getItem(UI_KEY);
    if (!s) return DEFAULT_UI;
    const saved = JSON.parse(s) as Partial<Ui>;
    // Saved before a cube was added (Arena, 2026-10-29): the new one starts at "Either".
    return { ...DEFAULT_UI, ...saved, member: { ...ANY_MEMBER, ...saved.member } };
  } catch {
    return DEFAULT_UI;
  }
}

const VIEW_TITLE: Record<View, string> = {
  home: "My cube",
  cube: "My cube",
  compare: "Compare cubes",
  changelog: "Changelogs",
  all: "All cards",
  decisions: "Your decisions",
  summary: "Summary and export",
  shape: "Cube shape",
  bench: "Bench",
  commit: "Commit changes",
};

const PRESETS: { label: string; m: Record<CubeKey, Member> }[] = [
  { label: "LSV has, I don't", m: { mine: "out", lsv: "in", mtgo: "any", arena: "any" } },
  { label: "I have, LSV doesn't", m: { mine: "in", lsv: "out", mtgo: "any", arena: "any" } },
  { label: "MTGO has, I don't", m: { mine: "out", lsv: "any", mtgo: "in", arena: "any" } },
  { label: "Arena has, I don't", m: { mine: "out", lsv: "any", mtgo: "any", arena: "in" } },
  { label: "Only mine", m: { mine: "in", lsv: "out", mtgo: "out", arena: "out" } },
  { label: "In all four", m: { mine: "in", lsv: "in", mtgo: "in", arena: "in" } },
  { label: "All cube cards", m: ANY_MEMBER },
];

const STATUS_TONE: Record<Status, string> = {
  keep: "bg-sky-500/25 text-sky-200",
  cut: "bg-red-500/25 text-red-200",
  add: "bg-emerald-500/25 text-emerald-200",
  no: "bg-slate-500/30 text-slate-200",
  maybe: "bg-amber-500/25 text-amber-200",
};

/** The card popup's ‹ / › buttons. */
const ARROW =
  "flex items-center justify-center rounded-lg border border-(--color-border) text-(--color-text-dim) touch-manipulation hover:bg-white/5 active:bg-white/10 disabled:opacity-30";

const STATUS_BUTTON: Record<Status, string> = {
  keep: "border-sky-500/60 bg-sky-500/25 text-sky-100",
  cut: "border-red-500/60 bg-red-500/25 text-red-100",
  add: "border-emerald-500/60 bg-emerald-500/25 text-emerald-100",
  no: "border-slate-400/60 bg-slate-500/30 text-slate-100",
  maybe: "border-amber-500/60 bg-amber-500/25 text-amber-100",
};

const PAGE = 240;

/** LR grades for the new set, matched on front-face name. */
const gradeByName = new Map<string, SetReviewCard>(
  setReview.cards.map((c) => [c.name.split(" // ")[0].toLowerCase(), c]),
);
function setGrade(c: ReviewCard): string | null {
  if (!setIds.has(c.id)) return null;
  const sr = gradeByName.get(frontName(c).toLowerCase());
  if (!sr) return null;
  const { grade } = primaryGrade(sr);
  return grade ?? (sr.tag === "sideboard" ? "SB" : null);
}
function gradeSortValue(c: ReviewCard): number {
  const g = setGrade(c);
  if (!g) return -1;
  if (g === "SB") return 0;
  const order = ["F", "D-", "D", "D+", "C-", "C", "C+", "B-", "B", "B+", "A-", "A", "A+"];
  return order.indexOf(g) + 1;
}

/** Cards matching every active facet + the search box. */
function facetFilter(ui: Ui, q: string, decisions: Decisions) {
  const needle = q.trim().toLowerCase();
  return (c: ReviewCard) => {
    if (ui.colors.length && !ui.colors.includes(colorFacet(c))) return false;
    if (ui.types.length && !ui.types.some((t) => hasType(c, t))) return false;
    if (ui.cmcs.length && !ui.cmcs.includes(cmcFacet(c))) return false;
    if (ui.rarities.length && !ui.rarities.includes(c.rarity)) return false;
    if (ui.statuses.length) {
      const s: StatusFilter = normalizeStatus(c.id, decisions[c.id]?.status) ?? "none";
      if (!ui.statuses.includes(s)) return false;
    }
    if (ui.base !== "any" && (ui.base === "base") !== !!decisions[c.id]?.base) return false;
    if (ui.archetype && !cardTags(c.id, decisions).some((t) => t.startsWith(ui.archetype + ":"))) return false;
    if (ui.staple !== "any" && (ui.staple === "staple") !== isStaple(c.id, decisions)) return false;
    if (needle && !searchText(c).includes(needle)) return false;
    return true;
  };
}

function matchesMembers(id: string, m: Record<CubeKey, Member>) {
  return CUBE_KEYS.every((k) => m[k] === "any" || (m[k] === "in") === members[k].has(id));
}

/**
 * Everything the card screens share: your decisions, hand-added cards and
 * printing choices (kept in step with your other devices), the card database,
 * and the card popup. Used by My cube and Look up.
 */
function useReviewState() {
  const [decisions, setDecisions] = useState<Decisions>(loadDecisions);
  // Tested once: if storage is blocked, every save would fail the same way.
  const [saveFailed] = useState(() => !storageWritable());
  const [detail, setDetail] = useState<{ ids: string[]; index: number; /** The list entries' keys, when they aren't just the ids. */ keys?: string[] } | null>(null);
  // Bumped when hand-added cards change, so card lists recompute.
  const [extrasVersion, setExtrasVersion] = useState(0);
  // Bumped when a printing is chosen, so images re-render.
  const [artVersion, setArtVersion] = useState(0);
  const cardDb = useCardDb();

  const chooseArt = useCallback((id: string, p: Printing | null) => {
    setArtChoice(id, p ? { sid: p.sid, back: p.back || undefined, label: `${p.set} · ${p.released.slice(0, 4)}` } : null);
    setArtVersion((v) => v + 1);
  }, []);

  useEffect(() => {
    saveDecisions(decisions);
  }, [decisions]);

  // Another device's changes arrived (lib/user-sync.ts): fold them in, newest
  // edit per card wins, so nothing tapped here a moment ago is lost.
  useEffect(() => {
    const onRemote = () => {
      reloadSyncedData();
      setDecisions((cur) => mergeDecisions(cur, loadDecisions()));
      setExtrasVersion((v) => v + 1);
      setArtVersion((v) => v + 1);
    };
    window.addEventListener(REMOTE_CHANGE_EVENT, onRemote);
    return () => window.removeEventListener(REMOTE_CHANGE_EVENT, onRemote);
  }, []);

  const setStatus = useCallback((id: string, s: Status) => {
    // Deciding on a card you only looked up keeps it on your list.
    if (persistIfLookedUp(id)) setExtrasVersion((v) => v + 1);
    setDecisions((d) => {
      const prev = d[id];
      // The same choice again clears it (compared in this card's own words).
      const status = normalizeStatus(id, prev?.status) === s ? undefined : s;
      return { ...d, [id]: { ...prev, status, t: Date.now() } };
    });
  }, []);

  /** Mark a card as part of the base cube (or not). A base card stays on your list even with no decision. */
  const setBase = useCallback((id: string, on: boolean) => {
    setDecisions((d) => ({ ...d, [id]: { ...d[id], base: on || undefined, t: Date.now() } }));
  }, []);

  /** Hand-set archetype tags; undefined goes back to the baked ones. */
  const setTags = useCallback((id: string, tags: string[] | undefined) => {
    setDecisions((d) => ({ ...d, [id]: { ...d[id], tags, t: Date.now() } }));
  }, []);

  /** Ari has a copy the proxy orders don't know about. */
  const setOwned = useCallback((id: string, on: boolean) => {
    if (persistIfLookedUp(id)) setExtrasVersion((v) => v + 1);
    setDecisions((d) => ({ ...d, [id]: { ...d[id], owned: on || undefined, t: Date.now() } }));
  }, []);

  /** Mark (true) or unmark (false) a staple; undefined goes back to the baked list. */
  const setStaple = useCallback((id: string, on: boolean | undefined) => {
    setDecisions((d) => ({ ...d, [id]: { ...d[id], staple: on, t: Date.now() } }));
  }, []);

  const setNote = useCallback((id: string, note: string) => {
    if (persistIfLookedUp(id)) setExtrasVersion((v) => v + 1);
    setDecisions((d) => ({ ...d, [id]: { ...d[id], note: note || undefined, t: Date.now() } }));
  }, []);

  /**
   * Open a card from the card database or Scryfall. It's only looked at until
   * you tag it or write a note - then it joins your list (setStatus/setNote).
   */
  const openLookedUp = useCallback((c: ReviewCard) => {
    if (!hasCard(c.id)) registerLookup(c);
    setDetail({ ids: [c.id], index: 0 });
  }, []);

  const openFromScryfall = useCallback(
    async (name: string) => openLookedUp(await scryfallCard(name)),
    [openLookedUp],
  );

  // Live: what my cube becomes with every Cut and Add applied.
  const live = useMemo(() => summarize(decisions), [decisions]);

  /** Start loading the card database as soon as a search box is tapped, so the
   * ~1-2 s parse on a phone overlaps the typing. */
  const preloadDb = () => {
    if (cardDb.state.kind === "ready" && !cardDb.state.db) void cardDb.load();
  };

  return {
    decisions,
    setDecisions,
    saveFailed,
    detail,
    setDetail,
    extrasVersion,
    setExtrasVersion,
    artVersion,
    setArtVersion,
    cardDb,
    chooseArt,
    setStatus,
    setNote,
    setBase,
    setTags,
    setOwned,
    setStaple,
    openLookedUp,
    openFromScryfall,
    live,
    preloadDb,
  };
}

const LIST_VIEWS: View[] = ["cube", "compare", "changelog", "all", "decisions", "summary", "shape", "bench", "commit"];

/** /my-cube/changelog -> "changelog"; /my-cube -> home. */
function viewFromPath(pathname: string): View {
  const m = pathname.toLowerCase().match(/^\/my-cube\/([a-z]+)/);
  return m && LIST_VIEWS.includes(m[1] as View) ? (m[1] as View) : "home";
}

function historyTitle(): string | undefined {
  return (window.history.state as { title?: string } | null)?.title;
}

/** The filters of the list being left, kept on its history entry so Back returns to the same list. */
interface LeftList {
  ui: Partial<Ui>;
  q: string;
}

/** Facets cleared whenever a list is opened from the home page. */
const CLEAN: Partial<Ui> = { colors: [], types: [], cmcs: [], rarities: [], statuses: [], base: "any", archetype: "", staple: "any" };

export function CubeReview({ onOpenChecklist }: { onOpenChecklist?: () => void }) {
  const st = useReviewState();
  const { decisions, detail, setDetail, extrasVersion, live, setStatus } = st;
  const [ui, setUi] = useState<Ui>(loadUi);
  const [q, setQ] = useState("");
  const [view, setView] = useState<View>(() => viewFromPath(window.location.pathname));
  // The home-page row a list was opened from ("New in LSV"), shown as its title.
  const [listTitle, setListTitle] = useState<string | undefined>(() => historyTitle());
  const [filtersOpen, setFiltersOpen] = useState(false);
  // The selected list entry's key: the card id, or in the changelog that plus the date and kind of change
  // (a card can be listed on several dates).
  const [selKey, setSelKey] = useState<string | null>(null);
  // Changelog dates (or My cube sections) folded shut.
  const [closedDates, setClosedDates] = useState<ReadonlySet<string>>(new Set());
  const [paging, setPaging] = useState({ key: "", n: PAGE });
  const [fullSize, setFullSize] = useState(false);
  const gridRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      localStorage.setItem(UI_KEY, JSON.stringify(ui));
    } catch {
      // A remembered view is a convenience; nothing to do if storage is blocked.
    }
  }, [ui]);

  // Each list has its own URL, so the phone's Back button returns home.
  useEffect(() => {
    const onPop = () => {
      setView(viewFromPath(window.location.pathname));
      setListTitle(historyTitle());
      const state = window.history.state as { left?: LeftList } | null;
      if (state?.left) {
        const { left, ...rest } = state;
        setUi((u) => ({ ...u, ...left.ui }));
        setQ(left.q);
        // Used once: filters changed from here on mustn't be undone by closing a popup.
        window.history.replaceState(rest, "");
      }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const patch = useCallback((p: Partial<Ui>) => setUi((u) => ({ ...u, ...p })), []);

  /** Open a list from the home page, starting from a clean set of filters. */
  const goView = (v: View, preset: Partial<Ui> = {}, title?: string) => {
    if (view !== "home") {
      const { member, log, logKind, logStands, hideMine, colors, types, cmcs, rarities, statuses, base, archetype, staple } = ui;
      const left: LeftList = { ui: { member, log, logKind, logStands, hideMine, colors, types, cmcs, rarities, statuses, base, archetype, staple }, q };
      window.history.replaceState({ ...(window.history.state ?? {}), left }, "");
    }
    patch({ ...CLEAN, ...preset });
    setQ("");
    setSelKey(null);
    setClosedDates(new Set());
    setView(v);
    setListTitle(title);
    window.history.pushState({ fromHome: true, title }, "", `/my-cube/${v}`);
    window.scrollTo(0, 0);
  };

  /** The cards in your cube tagged for an archetype, as a list with filters (Compare, "mine" only). */
  const openArchetype = (key: string) => {
    setDetail(null);
    const label = ARCHETYPES.find((a) => a.key === key)?.label ?? key;
    goView("compare", { member: { mine: "in", lsv: "any", mtgo: "any", arena: "any" }, archetype: key }, `${label} in your cube`);
  };

  const goHome = () => {
    if ((window.history.state as { fromHome?: boolean } | null)?.fromHome) {
      window.history.back();
    } else {
      window.history.pushState(null, "", "/my-cube");
      setView("home");
    }
  };

  const layout: Layout = view === "home" ? "grid" : (ui.layout[view] ?? (view === "changelog" ? "list" : "grid"));
  const savedSort = view === "home" ? "name" : (ui.sort[view] ?? (ui.archetype ? "role" : "name"));
  // The changelog once had its own "recent" sort; it's always newest date first now.
  const sort: SortKey = (savedSort as string) === "recent" ? "name" : savedSort;

  /** The card's role (P/E/F) in the archetype being filtered on, if any. */
  const roleIn = useCallback(
    (id: string): Role | undefined => {
      if (!ui.archetype) return undefined;
      const tag = cardTags(id, decisions).find((t) => t.startsWith(ui.archetype + ":"));
      return tag ? parseTag(tag)?.role : undefined;
    },
    [ui.archetype, decisions],
  );

  const presetCounts = useMemo(
    () => PRESETS.map((p) => cubeUnion.filter((id) => matchesMembers(id, p.m)).length),
    [],
  );

  /** Every change in the chosen changelog, before the Adds / Cuts switch. */
  const logChanges = useMemo(
    () =>
      changeList(data.changelogs[ui.log]).filter(
        (c) => hasCard(c.id) && !(ui.logStands && !c.stands) && !(ui.hideMine && members.mine.has(c.id)),
      ),
    [ui.log, ui.logStands, ui.hideMine],
  );
  const logCounts = useMemo(() => {
    const n = (kind: ChangeKind) => logChanges.filter((c) => c.kind === kind).length;
    return { all: logChanges.length, add: n("add"), cut: n("cut") };
  }, [logChanges]);

  const decided = useMemo(
    () => Object.entries(decisions).filter(([id, d]) => d.status && hasCard(id)),
    // extrasVersion: an import can bring in cards that make decisions visible.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [decisions, extrasVersion],
  );

  const baseIds = useMemo((): string[] => {
    switch (view) {
      case "home":
        return [];
      case "cube":
        return [...new Set([...data.cubes.mine.cards, ...decided.map(([id]) => id).filter((id) => ["add", "maybe"].includes(normalizeStatus(id, decisions[id].status)!))])];
      case "compare":
        return cubeUnion.filter((id) => matchesMembers(id, ui.member));
      case "changelog":
        return [...new Set(logChanges.filter((c) => ui.logKind === "all" || c.kind === ui.logKind).map((c) => c.id))];
      case "decisions":
        return decided.map(([id]) => id);
      case "bench":
        return benchIds(decisions);
      default:
        return relevantCardIds(decisions);
    }
    // extrasVersion: hand-added cards join "All cards".
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, ui.member, logChanges, ui.logKind, decided, decisions, extrasVersion]);

  const cardIds = useMemo(() => {
    const keep = facetFilter(ui, q, decisions);
    const list = baseIds.filter((id) => hasCard(id) && keep(card(id)));
    const byName = (a: string, b: string) => card(a).name.localeCompare(card(b).name);
    const roleRank = (id: string) => {
      const r = roleIn(id);
      return r ? ROLES.indexOf(r) : ROLES.length;
    };
    if (sort === "cmc") list.sort((a, b) => card(a).cmc - card(b).cmc || byName(a, b));
    else if (sort === "role" && ui.archetype) list.sort((a, b) => roleRank(a) - roleRank(b) || byName(a, b));
    else if (sort === "grade") list.sort((a, b) => gradeSortValue(card(b)) - gradeSortValue(card(a)) || byName(a, b));
    else if (sort === "winBest" || sort === "winWorst") {
      // Cards without a (trustworthy) win rate go last either way.
      const rank = new Map(list.map((id) => [id, winRateRank(card(id))]));
      const dir = sort === "winBest" ? -1 : 1;
      list.sort((a, b) => {
        const [x, y] = [rank.get(a), rank.get(b)];
        if (x === undefined || y === undefined) return Number(x === undefined) - Number(y === undefined) || byName(a, b);
        return dir * (x - y) || byName(a, b);
      });
    } else list.sort(byName);
    // My decisions holds two different questions: cards in my cube (keep or
    // cut?) and new cards (add or not?). Group them so they're reviewed - and
    // stepped through in the popup - one question at a time.
    if (view === "decisions") return [...list.filter(inMyCube), ...list.filter((id) => !inMyCube(id))];
    return list;
  }, [baseIds, ui, q, decisions, sort, view, roleIn]);

  // The changelog: the changes to those cards by date, each date's adds then cuts, each in the chosen card order.
  const days = useMemo((): ChangeDay[] => {
    if (view !== "changelog") return [];
    const rank = new Map(cardIds.map((id, i) => [id, i]));
    const shown = logChanges.filter((c) => rank.has(c.id) && (ui.logKind === "all" || c.kind === ui.logKind));
    const byDate = new Map<string, CubeChange[]>();
    for (const c of shown) byDate.set(c.date, [...(byDate.get(c.date) ?? []), c]);
    return [...byDate].map(([date, changes]) => ({
      date,
      groups: CHANGE_GROUPS.map(({ kind, title }) => ({
        kind,
        title,
        changes: changes.filter((c) => c.kind === kind).sort((a, b) => rank.get(a.id)! - rank.get(b.id)!),
      })).filter((g) => g.changes.length > 0),
    }));
  }, [view, cardIds, logChanges, ui.logKind]);
  const changeCount = days.reduce((n, d) => n + d.groups.reduce((m, g) => m + g.changes.length, 0), 0);

  const cubeSections = useMemo(() => (view === "cube" ? myCubeSections(cardIds, decisions) : []), [view, cardIds, decisions]);

  // What the list shows, in order: one entry per card, or per change in the changelog, or per section a card is
  // in on the My cube page (folded dates and sections left out).
  const keys = useMemo(() => {
    if (view === "changelog") return days.filter((d) => !closedDates.has(d.date)).flatMap((d) => d.groups.flatMap((g) => g.changes.map(changeKey)));
    if (view === "cube") return cubeSections.filter((s) => !closedDates.has(s.key)).flatMap((s) => s.ids.map((id) => `${id}|${s.key}`));
    return cardIds;
  }, [view, days, closedDates, cardIds, cubeSections]);
  const ids = useMemo(() => (view === "changelog" || view === "cube" ? keys.map((k) => k.split("|")[0]) : keys), [view, keys]);

  const shownIds = useMemo(() => new Set(cardIds), [cardIds]);

  // What's still waiting for a decision, for the home page.
  const todo = useMemo(() => {
    const undecided = (id: string) => !normalizeStatus(id, decisions[id]?.status);
    const fresh = (log: LogKey) =>
      changeList(data.changelogs[log]).filter((c) => c.kind === "add" && c.stands && hasCard(c.id) && !members.mine.has(c.id) && undecided(c.id)).length;
    return { lsv: fresh("lsv"), mtgo: fresh("mtgo"), arena: fresh("arena") };
  }, [decisions]);

  // Render a page at a time; any change to what's listed starts again at one page.
  const listKey = useMemo(
    () =>
      JSON.stringify([view, ui.member, ui.log, ui.logKind, ui.logStands, ui.hideMine, ui.colors, ui.types, ui.cmcs, ui.rarities, ui.statuses, q, sort]),
    [view, ui.member, ui.log, ui.logKind, ui.logStands, ui.hideMine, ui.colors, ui.types, ui.cmcs, ui.rarities, ui.statuses, q, sort],
  );
  const limit = paging.key === listKey ? paging.n : PAGE;
  const showAtLeast = useCallback((n: number) => setPaging({ key: listKey, n }), [listKey]);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) showAtLeast(limit + PAGE);
    });
    io.observe(el);
    return () => io.disconnect();
  }, [ids.length, limit, showAtLeast]);

  const open = useCallback(
    (key: string) => {
      const index = keys.indexOf(key);
      if (index === -1) return;
      setSelKey(key);
      // Snapshot the list so tagging a card (which can drop it out of a
      // status filter) doesn't reshuffle what next/previous means.
      setDetail({ ids: [...ids], keys: [...keys], index });
    },
    [ids, keys, setDetail],
  );

  // Laptop keyboard: arrows move the cursor, Enter opens, K/C/A/M tag.
  useEffect(() => {
    if (detail || filtersOpen || view === "summary" || view === "shape" || view === "commit" || view === "home") return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT")) return;
      if (e.ctrlKey || e.metaKey || e.altKey || ids.length === 0) return;
      const cur = selKey ? keys.indexOf(selKey) : -1;
      const selId = ids[cur];
      const cols =
        layout === "grid" && gridRef.current
          ? getComputedStyle(gridRef.current).gridTemplateColumns.split(" ").length
          : 1;
      let next: number;
      if (e.key === "ArrowRight") next = cur + 1;
      else if (e.key === "ArrowLeft") next = cur - 1;
      else if (e.key === "ArrowDown") next = cur === -1 ? 0 : cur + cols;
      else if (e.key === "ArrowUp") next = cur - cols;
      else if ((e.key === "Enter" || e.key === " ") && selKey) {
        e.preventDefault();
        open(selKey);
        return;
      } else if (KEY_POLARITY[e.key.toLowerCase()] && selId) {
        setStatus(selId, statusFor(selId, KEY_POLARITY[e.key.toLowerCase()]));
        return;
      } else if (e.key.toLowerCase() === "b" && selId && inMyCube(selId)) {
        st.setBase(selId, !decisions[selId]?.base);
        return;
      } else return;
      e.preventDefault();
      next = Math.max(0, Math.min(ids.length - 1, next));
      if (next >= limit) showAtLeast(next + PAGE);
      setSelKey(keys[next]);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [detail, filtersOpen, view, ids, keys, selKey, layout, limit, open, setStatus, showAtLeast, st, decisions]);

  useEffect(() => {
    if (!selKey) return;
    document.querySelector(`[data-card="${selKey}"]`)?.scrollIntoView({ block: "nearest" });
  }, [selKey]);

  const toggle = <T,>(list: T[], v: T): T[] =>
    list.includes(v) ? list.filter((x) => x !== v) : [...list, v];

  const activeFilters =
    ui.colors.length + ui.types.length + ui.cmcs.length + ui.rarities.length + ui.statuses.length + (ui.base === "any" ? 0 : 1) + (ui.archetype ? 1 : 0) + (ui.staple === "any" ? 0 : 1);
  const clearFilters = () => patch({ colors: [], types: [], cmcs: [], rarities: [], statuses: [] });

  const offlineUrls = useMemo(
    () => (fullSize ? [...allImageUrls("small"), ...allImageUrls("normal")] : allImageUrls("small")),
    // artVersion: a chosen printing is what "Save images" should store.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fullSize, st.artVersion],
  );

  const detailPopup = detail && (
    <CardDetail
      ids={detail.ids}
      index={detail.index}
      decisions={decisions}
      live={live}
      artVersion={st.artVersion}
      onChooseArt={st.chooseArt}
      autoAdvance={ui.autoAdvance}
      onAutoAdvance={(v) => patch({ autoAdvance: v })}
      onIndex={(index) => {
        setDetail((d) => (d ? { ...d, index } : d));
        setSelKey((detail.keys ?? detail.ids)[index]);
      }}
      onStatus={setStatus}
      onNote={st.setNote}
      onBase={st.setBase}
      onTags={st.setTags}
      onOwned={st.setOwned}
      onStaple={st.setStaple}
      onOpenArchetype={openArchetype}
      onClose={() => setDetail(null)}
    />
  );

  const saveWarning = st.saveFailed && (
    <p className="rounded border border-red-500/50 bg-red-500/10 px-3 py-2 text-sm text-red-200">
      This browser isn't saving your decisions (storage is blocked). Export them before closing the tab.
    </p>
  );

  if (view === "home") {
    const since = shortDate(data.changelogSince);
    return (
      <div className="space-y-5">
        {saveWarning}
        <HeroCount live={live} onOpen={() => goView("cube")} />

        {/* minmax(0, 1fr): a plain 1fr column can't shrink below its content, so one long single-line
            row description (they're nowrap + truncate) would widen the whole page past the phone screen. */}
        <div className="grid grid-cols-[minmax(0,1fr)] gap-5 md:grid-cols-[repeat(2,minmax(0,1fr))]">
          <HomeGroup title="To decide">
            <HomeRow
              icon="help"
              label="Maybes"
              sub={live.counts.maybe ? `${live.maybeCut} cut? · ${live.maybeAdd} add?` : "Cards you marked Maybe"}
              count={live.counts.maybe}
              onClick={() => goView("decisions", { statuses: ["maybe"] }, "Maybes")}
            />
            <HomeRow
              icon="history"
              label={`New in ${data.cubes.lsv.label}`}
              sub={`Added since ${since}, not in your cube`}
              count={todo.lsv}
              onClick={() =>
                goView("changelog", { log: "lsv", logKind: "add", logStands: true, hideMine: true, statuses: ["none"] }, `New in ${data.cubes.lsv.label}`)
              }
            />
            <HomeRow
              icon="history"
              label={`New in ${data.cubes.mtgo.label}`}
              sub={`Added since ${since}, not in your cube`}
              count={todo.mtgo}
              onClick={() =>
                goView("changelog", { log: "mtgo", logKind: "add", logStands: true, hideMine: true, statuses: ["none"] }, `New in ${data.cubes.mtgo.label}`)
              }
            />
            <HomeRow
              icon="history"
              label={`New in ${data.cubes.arena.label}`}
              sub={`Added since ${since}, not in your cube`}
              count={todo.arena}
              onClick={() =>
                goView("changelog", { log: "arena", logKind: "add", logStands: true, hideMine: true, statuses: ["none"] }, `New in ${data.cubes.arena.label}`)
              }
            />
          </HomeGroup>

          <HomeGroup title="Browse">
            <HomeRow
              icon="columns"
              label="Compare cubes"
              sub={`Yours, ${data.cubes.lsv.label}, ${data.cubes.mtgo.label} and ${data.cubes.arena.label}`}
              onClick={() => goView("compare")}
            />
            <HomeRow
              icon="history"
              label="Changelogs"
              sub={`Adds and cuts by date since ${since}`}
              onClick={() => goView("changelog", { logKind: "all", logStands: false, hideMine: false })}
            />
            <HomeRow icon="cards" label="All cards" onClick={() => goView("all")} />
            <HomeRow icon="list" label="Your decisions" count={decided.length} onClick={() => goView("decisions")} />
            <HomeRow icon="gauge" label="Cube shape" sub="Colours, types, curve and guilds after your decisions" onClick={() => goView("shape")} />
            <HomeRow
              icon="cardBack"
              label="Bench"
              sub="Your cuts and old proxies, not in the cube"
              count={benchIds(decisions).length}
              onClick={() => goView("bench")}
            />
            <HomeRow icon="summary" label="Summary and export" onClick={() => goView("summary")} />
            <HomeRow icon="refresh" label="Commit changes" sub="Put your adds and cuts on Cube Cobra and Moxfield" onClick={() => goView("commit")} />
            {onOpenChecklist && (
              <HomeRow icon="check" label="Checklists" sub="Tick off cards coming in, going out, or received" onClick={onOpenChecklist} />
            )}
          </HomeGroup>
        </div>

        <HomeGroup title="Offline">
          <div className="space-y-3 p-3">
            <OfflinePanel
              urls={offlineUrls}
              title="Save card images"
              intro="Every card's text already works with no connection."
              avgBytes={fullSize ? 53 * 1024 : 13 * 1024}
            >
              <label className="mb-3 flex items-center gap-2 text-(--color-text-dim)">
                <input type="checkbox" checked={fullSize} onChange={(e) => setFullSize(e.target.checked)} />
                Also save full-size images for the enlarged view (much bigger)
              </label>
            </OfflinePanel>
          </div>
        </HomeGroup>

        <HomeGroup title="Cubes you follow">
          <CubeCobraCheck />
        </HomeGroup>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title={listTitle ?? VIEW_TITLE[view]}
        onBack={goHome}
        backLabel={view === "cube" ? "Back" : "Back to My cube"}
        right={
          view === "cube" ? (
            <span className="shrink-0 text-sm tabular-nums text-(--color-text-dim)">
              <span className="font-semibold text-(--color-text)">{live.result}</span> after changes
            </span>
          ) : (
            <button
              type="button"
              onClick={() => goView("cube")}
              className="-my-1 flex min-h-12 shrink-0 items-center gap-1 rounded-lg px-1.5 text-sm text-(--color-text-dim) hover:bg-white/5"
              title={`${live.current} now − ${live.cuts.length} cut + ${live.adds.length} added. Opens your cube.`}
            >
              My cube <span className="font-semibold tabular-nums text-(--color-text)">{live.result}</span>
              <Icon name="chevron" className="h-3.5 w-3.5 shrink-0" />
            </button>
          )
        }
      />
      {saveWarning}

      {view === "summary" ? (
        <>
          <div className="flex justify-end">
            <DecisionsSync
              decisions={decisions}
              onImport={(d) => {
                st.setDecisions(d);
                st.setExtrasVersion((v) => v + 1);
                st.setArtVersion((v) => v + 1);
              }}
            />
          </div>
          <CubeReviewSummary decisions={decisions} onOpenCard={(id) => setDetail({ ids: [id], index: 0 })} />
        </>
      ) : view === "commit" ? (
        <CommitChanges decisions={decisions} expectedAfter={live.result} />
      ) : view === "shape" ? (
        <CubeShape decisions={decisions} onOpenCards={(ids) => setDetail({ ids, index: 0 })} onOpenArchetype={openArchetype} />
      ) : (
        <>
          {/* View-specific controls */}
          {view === "compare" && (
            <div className="space-y-3 rounded-lg border border-(--color-border) bg-(--color-bg-elev) p-3">
              <div className="flex flex-wrap gap-x-5 gap-y-2">
                {CUBE_KEYS.map((k) => (
                  <div key={k} className="flex items-center gap-2 text-sm">
                    <span className="w-16 text-(--color-text) sm:w-auto">{data.cubes[k].label}</span>
                    <Segmented
                      value={ui.member[k]}
                      options={[
                        ["in", "In"],
                        ["out", "Not in"],
                        ["any", "Either"],
                      ]}
                      onChange={(v) => patch({ member: { ...ui.member, [k]: v } })}
                    />
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {PRESETS.map((p, i) => {
                  const on = CUBE_KEYS.every((k) => ui.member[k] === p.m[k]);
                  return (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => patch({ member: p.m })}
                      className={
                        "rounded-full border px-3 py-1 text-xs " +
                        (on
                          ? "border-(--color-accent) bg-(--color-accent)/15 text-(--color-text)"
                          : "border-(--color-border) text-(--color-text-dim) hover:bg-white/5")
                      }
                    >
                      {p.label} · {presetCounts[i]}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {view === "changelog" && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-(--color-border) bg-(--color-bg-elev) p-3">
              <Segmented
                value={ui.log}
                options={[
                  ["lsv", "LSV"],
                  ["mtgo", "MTGO"],
                  ["arena", "Arena"],
                ]}
                onChange={(v) => patch({ log: v })}
              />
              <Segmented
                value={ui.logKind}
                options={[
                  ["all", `All · ${logCounts.all}`],
                  ["add", `Added · ${logCounts.add}`],
                  ["cut", `Cut · ${logCounts.cut}`],
                ]}
                onChange={(v) => patch({ logKind: v })}
              />
              <label className="flex min-h-12 items-center gap-2 text-sm text-(--color-text-dim)">
                <input
                  type="checkbox"
                  checked={ui.logStands}
                  onChange={(e) => patch({ logStands: e.target.checked })}
                />
                Hide changes reversed later
              </label>
              <label className="flex min-h-12 items-center gap-2 text-sm text-(--color-text-dim)">
                <input
                  type="checkbox"
                  checked={ui.hideMine}
                  onChange={(e) => patch({ hideMine: e.target.checked })}
                />
                Hide cards in my cube
              </label>
            </div>
          )}

          {view === "decisions" && (
            <div className="flex flex-wrap gap-1.5 rounded-lg border border-(--color-border) bg-(--color-bg-elev) p-3">
              {STATUSES.map((s) => {
                const n = decided.filter(([id, d]) => normalizeStatus(id, d.status) === s).length;
                const on = ui.statuses.length === 1 && ui.statuses[0] === s;
                return (
                  <button
                    key={s}
                    type="button"
                    onClick={() => patch({ statuses: on ? [] : [s] })}
                    className={
                      "rounded-lg border px-3 py-1.5 text-sm " +
                      (on ? STATUS_BUTTON[s] : "border-(--color-border) text-(--color-text-dim) hover:bg-white/5")
                    }
                  >
                    {STATUS_LABEL[s]} · {n}
                    {s === "maybe" && n > 0 && (
                      <span className="ml-1 text-xs opacity-80">
                        ({live.maybeCut} cut? · {live.maybeAdd} add?)
                      </span>
                    )}
                  </button>
                );
              })}
              {decided.length === 0 && (
                <span className="self-center text-sm text-(--color-text-dim)">
                  Tag cards in any list (Keep / Cut for your cube, Add / No for the rest, or Maybe) and they collect here.
                </span>
              )}
            </div>
          )}

          {/* Search, with the filters one tap away in a sheet. */}
          <div className="flex items-center gap-2">
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onFocus={st.preloadDb}
              placeholder="Search name or rules text"
              className="min-w-0 flex-1 rounded-lg border border-(--color-border) bg-(--color-bg-elev) px-3 py-2 text-sm text-(--color-text) placeholder:text-(--color-text-dim)"
            />
            <button
              type="button"
              onClick={() => setFiltersOpen(true)}
              className={
                "flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-2 text-sm " +
                (activeFilters
                  ? "border-(--color-accent) bg-(--color-accent)/15 text-(--color-text)"
                  : "border-(--color-border) text-(--color-text-dim) hover:bg-white/5")
              }
            >
              <Icon name="filter" className="h-4 w-4" />
              Filters{activeFilters ? ` · ${activeFilters}` : ""}
            </button>
          </div>

          {filtersOpen && (
            <Sheet
              title="Filters"
              onClose={() => setFiltersOpen(false)}
              action={
                activeFilters > 0 && (
                  <button type="button" onClick={clearFilters} className="text-sm text-(--color-accent) hover:underline">
                    Clear all
                  </button>
                )
              }
              footer={
                <button
                  type="button"
                  onClick={() => setFiltersOpen(false)}
                  className="w-full rounded-lg bg-(--color-accent) py-2.5 text-sm font-semibold text-black hover:bg-(--color-accent-bright)"
                >
                  Show {view === "changelog" ? plural(changeCount, "change") : plural(cardIds.length, "card")}
                </button>
              }
            >
              <div className="space-y-4">
                <FacetRow label="Color">
                  {COLOR_FACETS.map((f) => (
                    <ColorChip
                      key={f}
                      facet={f}
                      on={ui.colors.includes(f)}
                      onClick={() => patch({ colors: toggle(ui.colors, f) })}
                    />
                  ))}
                </FacetRow>
                <FacetRow label="Type">
                  {TYPE_FACETS.map((t) => (
                    <Chip key={t} on={ui.types.includes(t)} onClick={() => patch({ types: toggle(ui.types, t) })}>
                      {t}
                    </Chip>
                  ))}
                </FacetRow>
                <FacetRow label="Mana value">
                  {CMC_FACETS.map((m) => (
                    <Chip key={m} on={ui.cmcs.includes(m)} onClick={() => patch({ cmcs: toggle(ui.cmcs, m) })}>
                      {m}
                    </Chip>
                  ))}
                </FacetRow>
                <FacetRow label="Rarity">
                  {RARITY_FACETS.map((r) => (
                    <Chip
                      key={r}
                      on={ui.rarities.includes(r)}
                      onClick={() => patch({ rarities: toggle(ui.rarities, r) })}
                    >
                      {r[0].toUpperCase() + r.slice(1)}
                    </Chip>
                  ))}
                </FacetRow>
                <FacetRow label="Archetype">
                  {ARCHETYPES.map((a) => (
                    <Chip key={a.key} on={ui.archetype === a.key} onClick={() => patch({ archetype: ui.archetype === a.key ? "" : a.key })}>
                      {a.label}
                    </Chip>
                  ))}
                </FacetRow>
                <FacetRow label="Staple">
                  <Chip on={ui.staple === "staple"} onClick={() => patch({ staple: ui.staple === "staple" ? "any" : "staple" })}>
                    Staple
                  </Chip>
                  <Chip on={ui.staple === "not"} onClick={() => patch({ staple: ui.staple === "not" ? "any" : "not" })}>
                    Not a staple
                  </Chip>
                </FacetRow>
                <FacetRow label="Base cube">
                  <Chip on={ui.base === "base"} onClick={() => patch({ base: ui.base === "base" ? "any" : "base" })}>
                    Base
                  </Chip>
                  <Chip on={ui.base === "flex"} onClick={() => patch({ base: ui.base === "flex" ? "any" : "flex" })}>
                    Not base
                  </Chip>
                </FacetRow>
                <FacetRow label="Your decision">
                  {([...STATUSES, "none"] as StatusFilter[]).map((s) => (
                    <Chip
                      key={s}
                      on={ui.statuses.includes(s)}
                      onClick={() => patch({ statuses: toggle(ui.statuses, s) })}
                    >
                      {s === "none" ? "Undecided" : STATUS_LABEL[s]}
                    </Chip>
                  ))}
                </FacetRow>
              </div>
            </Sheet>
          )}

          <CardLookup q={q} exclude={shownIds} db={st.cardDb} onOpenCard={st.openLookedUp} onScryfall={st.openFromScryfall} />

          {/* Result bar */}
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-(--color-text)">
              {view === "changelog"
                ? `${plural(changeCount, "change")} on ${plural(days.length, "date")}`
                : view === "cube" && cardIds.length === baseIds.length
                  ? `${live.current} cards now`
                  : plural(cardIds.length, "card")}
            </span>
            {view === "changelog" && days.length > 1 && (
              <button
                type="button"
                onClick={() => setClosedDates(days.some((d) => !closedDates.has(d.date)) ? new Set(days.map((d) => d.date)) : new Set())}
                className="min-h-12 px-1 text-sm text-(--color-accent) hover:underline"
              >
                {days.some((d) => !closedDates.has(d.date)) ? "Fold all dates" : "Open all dates"}
              </button>
            )}
            {activeFilters > 0 && (
              <button type="button" onClick={clearFilters} className="text-xs text-(--color-accent) hover:underline">
                Clear filters
              </button>
            )}
            <span className="hidden text-xs text-(--color-text-dim) lg:inline">
              Arrows move · Enter opens · K/A yes · C/N no · M maybe
            </span>
            <span className="ml-auto flex items-center gap-2">
              <select
                value={sort}
                onChange={(e) => patch({ sort: { ...ui.sort, [view]: e.target.value as SortKey } })}
                className="rounded border border-(--color-border) bg-(--color-bg) px-2 py-1.5 text-sm text-(--color-text)"
                aria-label="Sort"
              >
                <option value="name">Name</option>
                <option value="cmc">Mana value</option>
                <option value="winBest">Win rate: best first</option>
                <option value="winWorst">Win rate: worst first</option>
                {ui.archetype && <option value="role">Role (payoff, enabler, fits)</option>}
              </select>
              <Segmented
                value={layout}
                options={[
                  ["grid", "Grid"],
                  ["list", "List"],
                ]}
                onChange={(v) => patch({ layout: { ...ui.layout, [view]: v } })}
              />
            </span>
          </div>

          <p className="text-xs text-(--color-text-dim)">
            Win rates are from{" "}
            <a href={WIN_RATE_SOURCE} target="_blank" rel="noreferrer" className="text-(--color-accent) hover:underline">
              17Lands
            </a>
            : games in Arena's Powered Cube with the card in hand, against the average card there ({Math.round(WIN_RATE_AVERAGE)}%).
          </p>

          {view === "changelog" && days.length > 0 ? (
            changeDaysShown(days, closedDates, limit).map((day) => (
              <ChangeDaySection
                key={day.date}
                day={day}
                open={!closedDates.has(day.date)}
                onToggle={() =>
                  setClosedDates((cur) => {
                    const next = new Set(cur);
                    if (!next.delete(day.date)) next.add(day.date);
                    return next;
                  })
                }
                twoColumns={layout === "list"}
                renderGroup={(changes) =>
                  layout === "grid" ? (
                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7">
                      {changes.map((ch) => (
                        <Tile
                          key={changeKey(ch)}
                          c={card(ch.id)}
                          src={imageUrl(card(ch.id), "small")}
                          role={roleIn(ch.id)}
                          hasNote={!!decisions[ch.id]?.note}
                          selected={selKey === changeKey(ch)}
                          onOpen={open}
                          change={ch}
                        />
                      ))}
                    </div>
                  ) : (
                    <div className="divide-y divide-(--color-border) rounded-lg border border-(--color-border)">
                      {changes.map((ch) => (
                        <ChangeRow
                          key={changeKey(ch)}
                          c={card(ch.id)}
                          change={ch}
                          role={roleIn(ch.id)}
                          selected={selKey === changeKey(ch)}
                          onOpen={open}
                        />
                      ))}
                    </div>
                  )
                }
              />
            ))
          ) : cardIds.length === 0 ? (
            <p className="rounded-lg border border-dashed border-(--color-border) p-8 text-center text-sm text-(--color-text-dim)">
              {activeFilters || q ? "No cards match. Loosen a filter or the search." : "Nothing here — all done."}
            </p>
          ) : (
            (view === "cube" ? cubeSectionsShown(cubeSections, closedDates, limit) : sectionsFor(view, ids, limit)).map((section, si) => (
              <div key={section.key} className="space-y-2">
                {section.fold && (
                  // Stays under the app header while its cards scroll by, like the changelog's dates.
                  <h3 className="sticky top-(--app-header-h,3.5rem) z-20 -mx-1 bg-(--color-bg) px-1">
                    <button
                      type="button"
                      onClick={() =>
                        setClosedDates((cur) => {
                          const next = new Set(cur);
                          if (!next.delete(section.key)) next.add(section.key);
                          return next;
                        })
                      }
                      aria-expanded={section.fold.open}
                      className="flex min-h-12 w-full items-center gap-3 border-b border-(--color-border) text-left"
                    >
                      <span className={"min-w-0 flex-1 truncate text-base font-semibold " + section.fold.tone}>{section.title}</span>
                      <span className="shrink-0 text-sm font-semibold tabular-nums text-(--color-text-dim)">{section.total}</span>
                      <Icon name="chevron" className={"h-4 w-4 shrink-0 text-(--color-text-dim) transition-transform " + (section.fold.open ? "rotate-90" : "")} />
                    </button>
                  </h3>
                )}
                {section.title && !section.fold && (
                  <h3 className="flex items-baseline gap-2 border-b border-(--color-border) pb-1 pt-2 text-sm font-semibold text-(--color-text)">
                    {section.title}
                    <span className="font-normal text-(--color-text-dim)">{section.total}</span>
                  </h3>
                )}
                {section.ids.length === 0 ? null : layout === "grid" ? (
                  <div
                    ref={si === 0 ? gridRef : undefined}
                    className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7"
                  >
                    {section.ids.map((id) => (
                      <Tile
                        key={id}
                        entry={section.fold && `${id}|${section.key}`}
                        c={card(id)}
                        src={imageUrl(card(id), "small")}
                        status={normalizeStatus(id, decisions[id]?.status)}
                        base={!!decisions[id]?.base}
                        role={roleIn(id)}
                        hasNote={!!decisions[id]?.note}
                        selected={selKey === (section.fold ? `${id}|${section.key}` : id)}
                        onOpen={open}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="divide-y divide-(--color-border) rounded-lg border border-(--color-border)">
                    {section.ids.map((id) => (
                      <Row
                        key={id}
                        entry={section.fold && `${id}|${section.key}`}
                        c={card(id)}
                        status={normalizeStatus(id, decisions[id]?.status)}
                        base={!!decisions[id]?.base}
                        role={roleIn(id)}
                        selected={selKey === (section.fold ? `${id}|${section.key}` : id)}
                        onOpen={open}
                      />
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
          {limit < ids.length && <div ref={sentinelRef} className="h-10" />}
        </>
      )}

      {detailPopup}
    </div>
  );
}

/** Cards in the review data whose name (first) or rules text matches. */
function searchReviewCards(needle: string, max: number): string[] {
  const tiers: string[][] = [[], [], []];
  for (const id of allCardIds()) {
    const c = card(id);
    const name = c.name.toLowerCase();
    if (name.startsWith(needle)) tiers[0].push(id);
    else if (name.includes(needle)) tiers[1].push(id);
    else if (searchText(c).includes(needle)) tiers[2].push(id);
  }
  const byName = (a: string, b: string) => card(a).name.localeCompare(card(b).name);
  return tiers.flatMap((t) => t.sort(byName)).slice(0, max);
}

/** A Scryfall search result, just what the list needs. */
interface ScryHit {
  name: string;
  oracle_id?: string;
  type_line?: string;
  mana_cost?: string;
  card_faces?: { oracle_id?: string; type_line?: string; mana_cost?: string }[];
}

type DescribeState =
  | { kind: "idle" }
  | { kind: "busy"; what: string }
  | { kind: "error"; message: string }
  | { kind: "results"; query: string; cards: ScryHit[]; total: number; next?: string; more?: boolean };

/** Text that's already a Scryfall search ("t:creature c:wu", "o:flash mv<=2") goes straight to Scryfall. */
const SCRYFALL_SYNTAX = /(^|\s)-?[a-z]+(:|<=|>=|=|<|>)\S/i;

/**
 * Look up: one search box for any card in Magic.
 * - As you type: cards in the three cubes (and ones you added) come first and
 *   work offline; every other card comes from the card database, or Scryfall.
 * - Enter (or "Describe it"): plain English becomes a Scryfall query
 *   (api/card-search.ts), shown and editable, run against Scryfall. Text that's
 *   already Scryfall syntax skips that step. Needs a connection.
 */
export function LookUp() {
  const st = useReviewState();
  const { decisions, detail, setDetail } = st;
  const [q, setQ] = useState("");
  const [autoAdvance, setAutoAdvance] = useState(false);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<DescribeState>({ kind: "idle" });
  const needle = q.trim().toLowerCase();
  // A described search stays up until the text changes.
  const describing = found.kind !== "idle";

  const local = useMemo(
    () => (needle.length < 2 ? [] : searchReviewCards(needle, 50)),
    // extrasVersion: a card you just added becomes a local result.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [needle, st.extrasVersion],
  );
  const localSet = useMemo(() => new Set(local), [local]);

  const onType = (text: string) => {
    setQ(text);
    if (describing) {
      setFound({ kind: "idle" });
      setQuery("");
    }
  };

  /** Run a Scryfall query (or fetch its next page). */
  const runQuery = async (scryQuery: string, nextPage?: string) => {
    const prev = found.kind === "results" && nextPage ? found : null;
    if (prev) setFound({ ...prev, more: true });
    else setFound({ kind: "busy", what: "Searching Scryfall…" });
    try {
      const url = nextPage ?? `https://api.scryfall.com/cards/search?q=${encodeURIComponent(scryQuery)}&order=edhrec`;
      const res = await fetch(url);
      const j = (await res.json()) as { data?: ScryHit[]; total_cards?: number; next_page?: string; has_more?: boolean; details?: string };
      if (res.status === 404) return setFound({ kind: "results", query: scryQuery, cards: [], total: 0 });
      if (!res.ok) return setFound({ kind: "error", message: `Scryfall didn't understand that search: ${j.details ?? res.status}` });
      setFound({
        kind: "results",
        query: scryQuery,
        cards: [...(prev?.cards ?? []), ...(j.data ?? [])],
        total: j.total_cards ?? 0,
        next: j.has_more ? j.next_page : undefined,
      });
    } catch {
      setFound({ kind: "error", message: navigator.onLine ? "Scryfall didn't answer. Try again." : "Searching by description needs a connection." });
    }
  };

  const describe = async () => {
    const text = q.trim();
    if (!text || found.kind === "busy") return;
    if (SCRYFALL_SYNTAX.test(text)) {
      setQuery(text);
      return runQuery(text);
    }
    setFound({ kind: "busy", what: "Working out the search…" });
    try {
      const res = await fetch("/api/card-search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const j = (await res.json().catch(() => ({}))) as { query?: string; error?: string };
      if (!res.ok || !j.query) return setFound({ kind: "error", message: j.error ?? `Couldn't search (HTTP ${res.status}).` });
      setQuery(j.query);
      await runQuery(j.query);
    } catch {
      setFound({ kind: "error", message: navigator.onLine ? "Couldn't reach the server. Try again." : "Searching by description needs a connection." });
    }
  };

  const openHit = (h: ScryHit) => {
    const id = h.oracle_id ?? h.card_faces?.[0]?.oracle_id;
    if (id && hasCard(id)) setDetail({ ids: [id], index: 0 });
    else void st.openFromScryfall(h.name).catch(() => setFound({ kind: "error", message: `Couldn't open ${h.name}.` }));
  };

  // Several words and no cube card matches: probably a description.
  const looksDescribed = needle.split(/\s+/).length >= 3 && local.length === 0;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {st.saveFailed && (
        <p className="rounded border border-red-500/50 bg-red-500/10 px-3 py-2 text-sm text-red-200">
          This browser isn't saving your decisions (storage is blocked).
        </p>
      )}

      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void describe();
        }}
      >
        <div className="relative flex-1">
          <Icon name="search" className="pointer-events-none absolute top-1/2 left-3 h-5 w-5 -translate-y-1/2 text-(--color-text-dim)" />
          <input
            type="search"
            value={q}
            onChange={(e) => onType(e.target.value)}
            onFocus={st.preloadDb}
            placeholder="A card name, rules text, or describe it"
            aria-label="Search for a card"
            enterKeyHint="search"
            className="w-full rounded-lg border border-(--color-border) bg-(--color-bg-elev) py-3 pr-3 pl-10 text-base text-(--color-text) placeholder:text-(--color-text-dim)"
          />
        </div>
        {needle.length >= 2 && (
          <button
            type="submit"
            disabled={found.kind === "busy"}
            title="Search by what the card does (Enter)"
            className={`shrink-0 rounded-lg px-4 text-sm font-semibold disabled:opacity-40 ${
              looksDescribed && !describing
                ? "bg-(--color-accent) text-black hover:bg-(--color-accent-bright)"
                : "border border-(--color-border) text-(--color-text) hover:bg-white/5"
            }`}
          >
            Describe it
          </button>
        )}
      </form>

      {needle.length < 2 ? (
        <>
          <p className="text-sm text-(--color-text-dim)">
            Type a name to find any card in Magic, or describe one in your own words (“a blue-white creature with an enters
            ability”) and press Enter. Open a card to see its text, official rulings, which cubes have it, and your call on it.
          </p>
        </>
      ) : !describing ? (
        <>
          {local.length > 0 && (
            <section className="space-y-1.5">
              <h3 className="px-1 text-xs font-medium text-(--color-text-dim)">
                In the cubes{local.length >= 50 ? " · first 50" : ` · ${local.length}`}
              </h3>
              <div className="divide-y divide-(--color-border) rounded-lg border border-(--color-border)">
                {local.map((id) => (
                  <Row
                    key={id}
                    c={card(id)}
                    status={normalizeStatus(id, decisions[id]?.status)}
                    base={!!decisions[id]?.base}
                    selected={false}
                    onOpen={(cid) => setDetail({ ids: local, index: local.indexOf(cid) })}
                  />
                ))}
              </div>
            </section>
          )}
          <CardLookup q={q} exclude={localSet} db={st.cardDb} onOpenCard={st.openLookedUp} onScryfall={st.openFromScryfall} />
        </>
      ) : (
        <>
          <button type="button" onClick={() => onType(q)} className="px-1 text-sm text-(--color-accent) hover:underline">
            ← Back to name search
          </button>

          {found.kind === "busy" && (
            <p className="flex items-center gap-2 text-sm text-(--color-text-dim)">
              <span className="h-3 w-3 animate-spin rounded-full border-2 border-(--color-accent) border-t-transparent" />
              {found.what}
            </p>
          )}

          {query && found.kind !== "busy" && (
            <form
              className="space-y-1"
              onSubmit={(e) => {
                e.preventDefault();
                if (query.trim()) void runQuery(query.trim());
              }}
            >
              <label className="block px-1 text-xs text-(--color-text-dim)" htmlFor="scryfall-query">
                Scryfall search — edit it and press Enter to refine
              </label>
              <input
                id="scryfall-query"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                spellCheck={false}
                className="w-full rounded-lg border border-(--color-border) bg-(--color-bg) px-3 py-2 font-mono text-sm text-(--color-text)"
              />
            </form>
          )}

          {found.kind === "error" && <p className="text-sm text-amber-300">{found.message}</p>}

          {found.kind === "results" && (
            <section className="space-y-1.5">
              <h3 className="px-1 text-xs font-medium text-(--color-text-dim)">
                {found.total === 0
                  ? "No cards match. Loosen the search above."
                  : `${found.total} card${found.total === 1 ? "" : "s"}, most played first`}
              </h3>
              {found.cards.length > 0 && (
                <div className="divide-y divide-(--color-border) rounded-lg border border-(--color-border)">
                  {found.cards.map((h) => {
                    const id = h.oracle_id ?? h.card_faces?.[0]?.oracle_id ?? h.name;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => openHit(h)}
                        className="flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm hover:bg-white/5"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-(--color-text)">{h.name}</span>
                          <span className="block truncate text-xs text-(--color-text-dim)">
                            {h.type_line ?? h.card_faces?.map((f) => f.type_line).join(" // ")}
                          </span>
                        </span>
                        <span className="hidden shrink-0 sm:inline-flex">
                          <ManaCost cost={h.mana_cost ?? h.card_faces?.[0]?.mana_cost ?? ""} size={13} />
                        </span>
                        {hasCard(id) && cubeUnion.includes(id) && <MemberDots id={id} />}
                      </button>
                    );
                  })}
                </div>
              )}
              {found.next && (
                <button
                  type="button"
                  disabled={found.more}
                  onClick={() => void runQuery(found.query, found.next)}
                  className="w-full rounded-lg border border-(--color-border) py-2 text-sm text-(--color-text-dim) hover:bg-white/5 disabled:opacity-50"
                >
                  {found.more ? "Loading…" : `Show more (${found.total - found.cards.length} left)`}
                </button>
              )}
            </section>
          )}
        </>
      )}

      {detail && (
        <CardDetail
          ids={detail.ids}
          index={detail.index}
          decisions={decisions}
          live={st.live}
          artVersion={st.artVersion}
          onChooseArt={st.chooseArt}
          autoAdvance={autoAdvance}
          onAutoAdvance={setAutoAdvance}
          onIndex={(index) => setDetail((d) => (d ? { ...d, index } : d))}
          onStatus={st.setStatus}
          onNote={st.setNote}
          onBase={st.setBase}
          onTags={st.setTags}
          onOwned={st.setOwned}
          onStaple={st.setStaple}
          onOpenArchetype={undefined}
          onClose={() => setDetail(null)}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------- home page

/** My cube's size with every Cut and Add applied; opens the My cube page. */
function HeroCount({ live, onOpen }: { live: Summary; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-full items-center gap-3 rounded-xl border border-(--color-border) bg-(--color-bg-elev) p-4 text-left hover:bg-white/5"
    >
      <span className="min-w-0 flex-1">
        <span className="block text-xs text-(--color-text-dim)">Your cube after your decisions</span>
        <span className="block text-3xl font-semibold tabular-nums text-(--color-text)">{live.result} cards</span>
        <span className="mt-0.5 block text-sm tabular-nums text-(--color-text-dim)">
          {live.current} now · <span className="text-red-300">{live.cuts.length} cut</span> ·{" "}
          <span className="text-emerald-300">{live.adds.length} added</span>
          {live.counts.maybe > 0 && <span className="text-amber-300"> · {live.counts.maybe} maybe</span>}
        </span>
      </span>
      <Icon name="chevron" className="h-4 w-4 shrink-0 text-(--color-text-dim)" />
    </button>
  );
}

function HomeGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="min-w-0">
      <h3 className="mb-1.5 px-1 text-xs font-medium text-(--color-text-dim)">{title}</h3>
      <div className="divide-y divide-(--color-border) overflow-hidden rounded-xl border border-(--color-border) bg-(--color-bg-elev)">
        {children}
      </div>
    </section>
  );
}

function HomeRow({
  icon,
  label,
  sub,
  count,
  onClick,
}: {
  icon: IconName;
  label: string;
  sub?: string;
  count?: number;
  onClick: () => void;
}) {
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-3 px-3 py-3 text-left hover:bg-white/5">
      <Icon name={icon} className="h-5 w-5 shrink-0 text-(--color-text-dim)" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm text-(--color-text)">{label}</span>
        {sub && <span className="block truncate text-xs text-(--color-text-dim)">{sub}</span>}
      </span>
      {count !== undefined && (
        <span className="shrink-0 text-sm tabular-nums text-(--color-text-dim)">{count}</span>
      )}
      <Icon name="chevron" className="h-4 w-4 shrink-0 text-(--color-text-dim)" />
    </button>
  );
}

// ---------------------------------------------------------------- pieces

interface ListSection {
  key: string;
  title: string | null;
  ids: string[];
  total: number;
  /** The My cube page's sections fold, and a card can be in two of them. */
  fold?: { open: boolean; tone: string };
}

const CUBE_SECTION: Record<CubeSectionKey, { title: string; tone: string }> = {
  add: { title: "Add", tone: "text-emerald-300" },
  maybe: { title: "Maybe", tone: "text-amber-300" },
  cut: { title: "Cut", tone: "text-red-300" },
  current: { title: "Current cards", tone: "text-(--color-text)" },
};

/** The My cube sections to render while only `limit` cards are on screen; folded ones cost nothing. */
function cubeSectionsShown(sections: { key: CubeSectionKey; ids: string[] }[], closed: ReadonlySet<string>, limit: number): ListSection[] {
  let left = limit;
  return sections.map(({ key, ids }) => {
    const open = !closed.has(key);
    const shown = open ? ids.slice(0, left) : [];
    left -= shown.length;
    return { key, title: CUBE_SECTION[key].title, ids: shown, total: ids.length, fold: { open, tone: CUBE_SECTION[key].tone } };
  });
}

/**
 * My decisions splits into "in my cube - keep or cut?" and "new - add or not?"
 * sections (ids are already ordered that way); other views are one list.
 */
function sectionsFor(view: View, ids: string[], limit: number): ListSection[] {
  const shown = ids.slice(0, limit);
  if (view !== "decisions") return [{ key: "all", title: null, ids: shown, total: ids.length }];
  const mineTotal = ids.filter(inMyCube).length;
  return [
    { key: "mine", title: "In your cube — keep or cut?", ids: shown.filter(inMyCube), total: mineTotal },
    { key: "new", title: "Not in your cube — add or not?", ids: shown.filter((id) => !inMyCube(id)), total: ids.length - mineTotal },
  ].filter((sec) => sec.total > 0);
}

// ---------------------------------------------------------------- changelog by date

/** One date in a cube's changelog: what was added, what was cut. */
interface ChangeDay {
  date: string;
  groups: { kind: ChangeKind; title: string; changes: CubeChange[] }[];
}

const CHANGE_GROUPS: { kind: ChangeKind; title: string }[] = [
  { kind: "add", title: "Added" },
  { kind: "cut", title: "Cut" },
  { kind: "undone", title: "Changed and changed back" },
];
const CHANGE_SIGN: Record<ChangeKind, string> = { add: "+", cut: "−", undone: "±" };
const CHANGE_TONE: Record<ChangeKind, string> = { add: "text-emerald-300", cut: "text-red-300", undone: "text-(--color-text-dim)" };

const changeKey = (c: CubeChange) => `${c.id}|${c.date}|${c.kind}`;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** The dates to render while only `limit` changes are on screen; folded dates cost nothing. */
function changeDaysShown(days: ChangeDay[], closed: ReadonlySet<string>, limit: number): ChangeDay[] {
  const out: ChangeDay[] = [];
  let left = limit;
  for (const d of days) {
    if (left <= 0) break;
    out.push(d);
    if (!closed.has(d.date)) left -= d.groups.reduce((n, g) => n + g.changes.length, 0);
  }
  return out;
}

/** A date's heading (tap to fold) over its Added and Cut lists: side by side on a wide screen, stacked on a phone. */
function ChangeDaySection({
  day,
  open,
  onToggle,
  twoColumns,
  renderGroup,
}: {
  day: ChangeDay;
  open: boolean;
  onToggle: () => void;
  twoColumns: boolean;
  renderGroup: (changes: CubeChange[]) => React.ReactNode;
}) {
  return (
    <section>
      {/* Stays under the app header while its cards scroll by, so the date is always in view. */}
      <h3 className="sticky top-(--app-header-h,3.5rem) z-20 -mx-1 bg-(--color-bg) px-1">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          className="flex min-h-12 w-full items-center gap-3 border-b border-(--color-border) text-left"
        >
          <span className="min-w-0 flex-1 truncate text-base font-semibold text-(--color-text)">{longDate(day.date)}</span>
          {day.groups.map((g) => (
            <span key={g.kind} className={"shrink-0 text-sm font-semibold tabular-nums " + CHANGE_TONE[g.kind]} title={`${g.title}: ${g.changes.length}`}>
              {CHANGE_SIGN[g.kind]}
              {g.changes.length}
            </span>
          ))}
          <Icon name="chevron" className={"h-4 w-4 shrink-0 text-(--color-text-dim) transition-transform " + (open ? "rotate-90" : "")} />
        </button>
      </h3>
      {open && (
        <div className={"grid grid-cols-[minmax(0,1fr)] gap-4 pt-1 " + (twoColumns && day.groups.length > 1 ? "lg:grid-cols-[repeat(2,minmax(0,1fr))] lg:items-start" : "")}>
          {day.groups.map((g) => (
            <div key={g.kind} className="min-w-0 space-y-2">
              {/* Stays just under the date (the date is 3rem tall), so it's clear whether the cards on screen were added or cut. */}
              <h4
                className={
                  "sticky top-[calc(var(--app-header-h,3.5rem)+3rem)] z-10 -mx-1 border-b border-(--color-border) bg-(--color-bg) px-1 py-2 text-sm font-semibold " +
                  CHANGE_TONE[g.kind]
                }
              >
                {g.title} <span className="font-normal tabular-nums">{g.changes.length}</span>
              </h4>
              {renderGroup(g.changes)}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

/** One change in the list layout. No Keep / Cut / Add pills: next to the cube's own adds and cuts they read as
 * its decision (Ari 2026-11-23); the cube tags under the name say whether the card is in mine. */
const ChangeRow = memo(function ChangeRow({
  c,
  change,
  role,
  selected,
  onOpen,
}: {
  c: ReviewCard;
  change: CubeChange;
  role?: Role;
  selected: boolean;
  onOpen: (key: string) => void;
}) {
  const key = changeKey(change);
  return (
    <button
      type="button"
      data-card={key}
      onClick={() => onOpen(key)}
      className={"flex w-full items-start gap-2 px-3 py-2.5 text-left text-sm " + (selected ? "bg-(--color-accent)/10" : "hover:bg-white/5")}
    >
      <span className={"w-3 shrink-0 text-center font-semibold " + CHANGE_TONE[change.kind]}>{CHANGE_SIGN[change.kind]}</span>
      <span className="min-w-0 flex-1 space-y-1">
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate text-(--color-text)">{c.name}</span>
          <span className="hidden shrink-0 sm:inline-flex">
            <ManaCost cost={c.cost} size={13} />
          </span>
        </span>
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <MemberDots id={c.id} />
          {change.note && <span className="text-xs text-(--color-text-dim)">{change.note}</span>}
          <WinRateText w={winRate(c)} className="ml-auto text-xs" wins />
        </span>
      </span>
      {role && <RolePill role={role} />}
    </button>
  );
});

function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: [T, string][];
  onChange: (v: T) => void;
}) {
  return (
    <span className="inline-flex max-w-full overflow-x-auto rounded border border-(--color-border)">
      {options.map(([v, label]) => (
        <button
          key={v}
          type="button"
          onClick={() => onChange(v)}
          className={
            "shrink-0 px-2.5 py-1.5 text-xs whitespace-nowrap " +
            (value === v
              ? "bg-(--color-accent) font-medium text-black"
              : "text-(--color-text-dim) hover:bg-white/5")
          }
        >
          {label}
        </button>
      ))}
    </span>
  );
}

function FacetRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-1.5 text-xs text-(--color-text-dim)">{label}</div>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </div>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={
        "rounded-full border px-3 py-1.5 text-sm " +
        (on
          ? "border-(--color-accent) bg-(--color-accent)/20 text-(--color-text)"
          : "border-(--color-border) text-(--color-text-dim) hover:bg-white/5")
      }
    >
      {children}
    </button>
  );
}

const COLOR_LABEL: Record<ColorFacet, string> = {
  W: "White",
  U: "Blue",
  B: "Black",
  R: "Red",
  G: "Green",
  M: "Multicolor",
  C: "Colorless",
};

function ColorChip({ facet, on, onClick }: { facet: ColorFacet; on: boolean; onClick: () => void }) {
  const uri = facet !== "M" && facet !== "C" ? SYMBOL_URI[facet] : undefined;
  return (
    <button
      type="button"
      onClick={onClick}
      title={COLOR_LABEL[facet]}
      aria-label={COLOR_LABEL[facet]}
      aria-pressed={on}
      className={
        "flex h-10 w-10 items-center justify-center rounded-full border-2 " +
        (on ? "border-(--color-accent)" : "border-transparent opacity-60 hover:opacity-100")
      }
    >
      {uri ? (
        <img src={uri} alt="" className="h-7 w-7" />
      ) : (
        <span className={"flex h-7 w-7 items-center justify-center rounded-full text-[10px] font-semibold " + PIP_STYLE[facet]}>
          {facet === "M" ? "" : "C"}
        </span>
      )}
    </button>
  );
}

function MemberDots({ id }: { id: string }) {
  return (
    <span className="inline-flex gap-0.5">
      {CUBE_KEYS.map((k) => {
        const has = members[k].has(id);
        return (
          <span
            key={k}
            title={`${has ? "In" : "Not in"} ${data.cubes[k].label}`}
            className={
              "flex h-4 w-4 items-center justify-center rounded text-[10px] font-semibold " +
              (has ? "bg-violet-500/35 text-violet-100" : "border border-(--color-border) text-(--color-text-dim)/60")
            }
          >
            {CUBE_SHORT[k]}
          </span>
        );
      })}
    </span>
  );
}

/** How a card did in Arena's Powered Cube: "+7.7 63.8%". Nothing without enough games (the popup says why). */
function WinRateText({ w, wins, className }: { w?: WinRate; wins?: boolean; className: string }) {
  if (!w || w.few) return <span className={className} />;
  return (
    <span className={"whitespace-nowrap text-(--color-text-dim) tabular-nums " + className}>
      <WinDiff diff={w.diff} /> {w.pct.toFixed(1)}%{wins && " wins"}
    </span>
  );
}

function WinDiff({ diff }: { diff: number }) {
  return <span className={"mr-0.5 font-semibold " + (diff > 0 ? "text-emerald-300" : diff < 0 ? "text-red-300" : "")}>{signed(diff)}</span>;
}

/** The card popup's win rate: the number, what it's measured against, and how many games are behind it. */
function WinRatePanel({ c }: { c: ReviewCard }) {
  const w = winRate(c);
  const inArena = members.arena.has(c.id);
  // Only worth saying "none" about his own cards and Arena's; most others were never in Arena's cube.
  if (!w && !inArena && !inMyCube(c.id)) return null;
  const link = (
    <a href={WIN_RATE_SOURCE} target="_blank" rel="noreferrer" className="text-(--color-accent) hover:underline">
      17Lands
    </a>
  );
  return (
    <div className="rounded border border-(--color-border) p-2 text-xs text-(--color-text-dim)">
      {!w && inArena ? (
        <>No win rate yet: {link} has too few games with this card in Arena's Powered Cube.</>
      ) : !w ? (
        <>No win rate: {link} has no games with this card in Arena's Powered Cube.</>
      ) : (
        <>
          <div className="flex flex-wrap items-baseline gap-x-2">
            <span className="text-lg font-bold text-(--color-text) tabular-nums">{w.pct.toFixed(1)}%</span>
            <span className="text-sm text-(--color-text)">win rate when drawn</span>
          </div>
          <div className="mt-0.5">
            {w.few ? (
              <>Only {w.games.toLocaleString("en-US")} games, too few to trust.</>
            ) : (
              <>
                <WinDiff diff={w.diff} /> against the average card ({w.average.toFixed(1)}%), over {w.games.toLocaleString("en-US")} games.
              </>
            )}
          </div>
          <div className="mt-0.5">
            Arena's Powered Cube, {w.when}. From {link}.
          </div>
        </>
      )}
    </div>
  );
}

/** The card's role in the archetype being filtered on: P, E or F. */
function RolePill({ role }: { role: Role }) {
  return (
    <span className="rounded bg-sky-500/35 px-1.5 py-0.5 text-[10px] font-semibold text-sky-100" title={ROLE_HELP[role]}>
      {ROLE_LABEL[role]}
    </span>
  );
}

function BasePill() {
  return <span className="rounded bg-violet-500/35 px-1.5 py-0.5 text-[10px] font-semibold text-violet-100">Base</span>;
}

function StatusPill({ status }: { status?: Status }) {
  if (!status) return null;
  return (
    <span className={"rounded px-1.5 py-0.5 text-[10px] font-semibold " + STATUS_TONE[status]}>
      {STATUS_LABEL[status]}
    </span>
  );
}

const Tile = memo(function Tile({
  entry,
  c,
  src,
  status,
  base,
  role,
  hasNote,
  selected,
  onOpen,
  change,
}: {
  /** Its key in the list, when that isn't just the card id. */
  entry?: string;
  c: ReviewCard;
  src: string | null;
  status?: Status;
  base?: boolean;
  role?: Role;
  hasNote: boolean;
  selected: boolean;
  onOpen: (key: string) => void;
  /** In the changelog: which change this tile is for (no Keep / Cut / Add pill there, see ChangeRow). */
  change?: CubeChange;
}) {
  const grade = setGrade(c);
  const key = entry ?? (change ? changeKey(change) : c.id);
  return (
    <button
      type="button"
      data-card={key}
      onClick={() => onOpen(key)}
      className={
        "group relative flex flex-col rounded-lg border bg-(--color-bg-elev) p-1 text-left " +
        (selected ? "border-(--color-accent) ring-2 ring-(--color-accent)" : "border-(--color-border) hover:border-(--color-text-dim)")
      }
    >
      <div className="relative aspect-[488/680] w-full overflow-hidden rounded-[5%] bg-(--color-bg)">
        {src ? (
          <img
            src={src}
            alt={c.name}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover"
            // Offline and this image isn't saved: show whichever printing is.
            onError={(e) => tryNextImage(e.currentTarget, fallbackImageUrls(c, "small"))}
          />
        ) : (
          <span className="flex h-full items-center justify-center p-2 text-center text-[11px] text-(--color-text-dim)">
            {c.name}
          </span>
        )}
        {(status || base || role) && (
          <span className="absolute top-1 right-1 flex gap-0.5">
            {role && <RolePill role={role} />}
            {base && <BasePill />}
            <StatusPill status={status} />
          </span>
        )}
        {grade && (
          <span className={"absolute bottom-1 left-1 rounded px-1 text-[10px] font-semibold " + gradeTone(grade === "SB" ? null : (grade as never))}>
            {grade}
          </span>
        )}
      </div>
      <div className="mt-1 flex items-center justify-between gap-1 px-0.5">
        <span className="truncate text-[11px] text-(--color-text)">
          {hasNote && <span title="Has a note">✎ </span>}
          {frontName(c)}
        </span>
        {!change && <MemberDots id={c.id} />}
      </div>
      <WinRateText w={winRate(c)} className="px-0.5 text-[11px]" />
      {/* Changelog tiles: the tags get their own line, so the name stays readable. */}
      {change && (
        <div className="mt-0.5 space-y-0.5 px-0.5">
          <MemberDots id={c.id} />
          {change.note && <span className="block text-[10px] leading-tight text-(--color-text-dim)">{change.note}</span>}
        </div>
      )}
    </button>
  );
});

const Row = memo(function Row({
  entry,
  c,
  status,
  base,
  role,
  selected,
  onOpen,
}: {
  /** Its key in the list, when that isn't just the card id. */
  entry?: string;
  c: ReviewCard;
  status?: Status;
  base?: boolean;
  role?: Role;
  selected: boolean;
  onOpen: (key: string) => void;
}) {
  const key = entry ?? c.id;
  return (
    <button
      type="button"
      data-card={key}
      onClick={() => onOpen(key)}
      className={
        "grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-3 py-2.5 text-left text-sm sm:grid-cols-[minmax(0,2fr)_auto_minmax(0,2fr)_auto] " +
        (selected ? "bg-(--color-accent)/10" : "hover:bg-white/5")
      }
    >
      <span className="flex min-w-0 items-center gap-2">
        <span className="truncate text-(--color-text)">{c.name}</span>
        <span className="hidden shrink-0 sm:inline-flex">
          <ManaCost cost={c.cost} size={13} />
        </span>
      </span>
      <span className="flex items-center justify-end gap-1.5">
        {role && <RolePill role={role} />}
        {base && <BasePill />}
        <StatusPill status={status} />
      </span>
      <span className="col-span-2 truncate text-xs text-(--color-text-dim) sm:col-span-1">
        {c.type}
      </span>
      <span className="col-span-2 flex items-center justify-between gap-3 sm:col-span-1">
        <MemberDots id={c.id} />
        <WinRateText w={winRate(c)} className="text-xs sm:w-28 sm:text-right" wins />
      </span>
    </button>
  );
});

/** Step an <img> through fallback URLs it hasn't tried yet. */
function tryNextImage(img: HTMLImageElement, candidates: (string | null)[]) {
  const tried = (img.dataset.tried ?? "").split("|");
  const next = candidates.find((u): u is string => !!u && u !== img.src && !tried.includes(u));
  if (next) {
    img.dataset.tried = [...tried, img.src].join("|");
    img.src = next;
  }
}

type PickState =
  | { kind: "loading" }
  | { kind: "list"; printings: Printing[] }
  | { kind: "error"; message: string };

/** Every printing of a card, oldest first; tap one to make it the default. Online only. */
function PrintingPicker({ c, onPick }: { c: ReviewCard; onPick: (p: Printing | null) => void }) {
  const [state, setState] = useState<PickState>({ kind: "loading" });
  const current = artChoice(c.id)?.sid;

  useEffect(() => {
    const ac = new AbortController();
    scryfallPrintings(c.id, ac.signal)
      .then((printings) => setState({ kind: "list", printings }))
      .catch(() => {
        if (!ac.signal.aborted)
          setState({
            kind: "error",
            message: navigator.onLine
              ? "Scryfall didn't respond — try again in a moment."
              : "Browsing printings needs a connection. Your current choice still shows offline once its image is saved.",
          });
      });
    return () => ac.abort();
  }, [c.id]);

  return (
    <div className="mt-2 rounded-lg border border-(--color-border) bg-(--color-bg) p-2">
      <div className="mb-2 flex items-center justify-between gap-2 text-xs text-(--color-text-dim)">
        <span>
          {state.kind === "list" ? `${state.printings.length} printings, oldest first` : "Printings"}
        </span>
        {current && (
          <button type="button" onClick={() => onPick(null)} className="text-(--color-accent) hover:underline">
            Reset to default
          </button>
        )}
      </div>
      {state.kind === "loading" && <p className="text-sm text-(--color-text-dim)">Loading printings from Scryfall…</p>}
      {state.kind === "error" && <p className="text-sm text-(--color-text-dim)">{state.message}</p>}
      {state.kind === "list" && (
        <div className="grid max-h-96 grid-cols-3 gap-1.5 overflow-y-auto">
          {state.printings.map((p) => {
            const isCurrent = current ? p.sid === current : p.sid === c.img?.split("/").pop()?.split(".jpg")[0];
            return (
              <button
                key={p.sid}
                type="button"
                onClick={() => onPick(p)}
                className={
                  "rounded-lg border p-1 text-left " +
                  (isCurrent ? "border-(--color-accent) ring-2 ring-(--color-accent)" : "border-(--color-border) hover:border-(--color-text-dim)")
                }
              >
                <img
                  src={`https://cards.scryfall.io/small/front/${p.sid[0]}/${p.sid[1]}/${p.sid}.jpg`}
                  alt={`${c.name} — ${p.setName}`}
                  loading="lazy"
                  className="aspect-[488/680] w-full rounded-[5%] object-cover"
                />
                <span className="mt-0.5 block truncate text-[10px] text-(--color-text-dim)" title={p.setName}>
                  {p.set} · {p.released.slice(0, 4)}
                  {p.digital ? " · MTGO" : ""}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- detail

function CardDetail({
  ids,
  index,
  decisions,
  live,
  artVersion,
  onChooseArt,
  autoAdvance,
  onAutoAdvance,
  onIndex,
  onStatus,
  onNote,
  onBase,
  onTags,
  onOwned,
  onStaple,
  onOpenArchetype,
  onClose,
}: {
  ids: string[];
  index: number;
  decisions: Decisions;
  live: Summary;
  artVersion: number;
  onChooseArt: (id: string, p: Printing | null) => void;
  autoAdvance: boolean;
  onAutoAdvance: (v: boolean) => void;
  onIndex: (i: number) => void;
  onStatus: (id: string, s: Status) => void;
  onNote: (id: string, note: string) => void;
  onBase: (id: string, on: boolean) => void;
  onTags: (id: string, tags: string[] | undefined) => void;
  onOwned: (id: string, on: boolean) => void;
  onStaple: (id: string, on: boolean | undefined) => void;
  /** Open an archetype's cards as a list (not available from the lookup screen). */
  onOpenArchetype?: (key: string) => void;
  onClose: () => void;
}) {
  const c = card(ids[index]);
  const status = normalizeStatus(c.id, decisions[c.id]?.status);
  const base = !!decisions[c.id]?.base;
  const combos = useMemo(() => combosFor(c.id).map((combo) => ({ combo, ...comboState(combo, decisions) })), [c.id, decisions]);
  const stepping = ids.length > 1;
  useBackToClose(onClose);

  const go = useCallback(
    (delta: number) => {
      const next = index + delta;
      if (next >= 0 && next < ids.length) onIndex(next);
    },
    [index, ids.length, onIndex],
  );

  const tag = useCallback(
    (s: Status) => {
      onStatus(c.id, s);
      // Advance only when setting (not clearing) a status.
      if (autoAdvance && status !== s && index < ids.length - 1) onIndex(index + 1);
    },
    [c.id, onStatus, autoAdvance, status, index, ids.length, onIndex],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA");
      if (e.key === "Escape") {
        if (typing) (t as HTMLElement).blur();
        else onClose();
        return;
      }
      if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
      else if (KEY_POLARITY[e.key.toLowerCase()]) tag(statusFor(c.id, KEY_POLARITY[e.key.toLowerCase()]));
      else if (e.key.toLowerCase() === "b" && inMyCube(c.id)) onBase(c.id, !base);
      else if (e.key.toLowerCase() === "e") {
        e.preventDefault();
        document.getElementById("cube-review-note")?.focus();
      } else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, tag, onClose, onBase, base, c.id]);

  return (
    // h-dvh, not inset-0: see Sheet.tsx (keeps the review bar over the bottom nav).
    <div
      className="fixed inset-x-0 top-0 z-50 flex h-dvh items-stretch justify-center bg-black/80 sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex w-full max-w-3xl flex-col overflow-hidden bg-(--color-bg-elev) sm:max-h-[92vh] sm:rounded-xl sm:border sm:border-(--color-border)"
        // Keeps the header below the phone's camera cutout (the page draws behind it: viewport-fit=cover).
        style={{ paddingTop: "env(safe-area-inset-top)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 border-b border-(--color-border) px-3 py-2 text-xs text-(--color-text-dim)">
          <span>{stepping ? `${index + 1} / ${ids.length}` : ""}</span>
          <span className="text-(--color-text)" title={`${live.current} now − ${live.cuts.length} cut + ${live.adds.length} added`}>
            My cube <span className="font-semibold">{live.result}</span>
          </span>
          {stepping ? (
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={autoAdvance} onChange={(e) => onAutoAdvance(e.target.checked)} />
              Next card after tagging
            </label>
          ) : (
            <span />
          )}
          <button type="button" onClick={onClose} className="rounded px-2 py-1 text-base hover:bg-white/10" aria-label="Close">
            ✕
          </button>
        </div>

        {/* Keyed by card so the face and the note draft reset per card. */}
        <CardBody
          key={c.id}
          c={c}
          savedNote={decisions[c.id]?.note ?? ""}
          onNote={onNote}
          tags={cardTags(c.id, decisions)}
          tagsOverridden={!!decisions[c.id]?.tags}
          onTags={onTags}
          owned={owns(c.id, decisions)}
          ownedByHand={!!decisions[c.id]?.owned}
          onOwned={onOwned}
          combos={combos}
          decisions={decisions}
          staple={isStaple(c.id, decisions)}
          stapleEdited={decisions[c.id]?.staple !== undefined}
          onStaple={onStaple}
          onOpenArchetype={onOpenArchetype}
          artVersion={artVersion}
          onChooseArt={onChooseArt}
        />
        {/* Base cube: a card that would very unlikely be cut. Only for cards in my cube. */}
        {inMyCube(c.id) && (
          <button
            type="button"
            onClick={() => onBase(c.id, !base)}
            aria-pressed={base}
            className={
              "mx-4 mt-2 flex items-center justify-center gap-2 rounded-lg border py-1.5 text-xs font-medium " +
              (base ? "border-violet-400/60 bg-violet-500/25 text-violet-100" : "border-(--color-border) text-(--color-text-dim) hover:bg-white/5")
            }
          >
            <Icon name="shield" className="h-4 w-4" />
            {base ? "Base cube · won't be cut" : "Mark as base cube"}
            <span className="ml-1 hidden text-(--color-text-dim) lg:inline">B</span>
          </button>
        )}
        {/* Review bar — big tap targets, pinned to the bottom on a phone. The arrows are 48px wide and the bar
            keeps them off the very edges (and above the gesture bar): taps there that drift a few pixels
            were being taken by Android's back-swipe and needed a second try. */}
        <div className="grid grid-cols-[3rem_repeat(3,minmax(0,1fr))_3rem] gap-1.5 border-t border-(--color-border) px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={() => go(-1)}
            disabled={index === 0}
            className={ARROW}
            aria-label="Previous card"
          >
            <Icon name="back" className="h-6 w-6" />
          </button>
          {choicesFor(c.id).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => tag(s)}
              className={
                "rounded-lg border py-3 text-sm font-medium " +
                (status === s ? STATUS_BUTTON[s] : "border-(--color-border) text-(--color-text) hover:bg-white/5")
              }
            >
              {STATUS_LABEL[s]}
              <span className="ml-1 hidden text-xs text-(--color-text-dim) lg:inline">{STATUS_SHORTCUT[s]}</span>
            </button>
          ))}
          <button
            type="button"
            onClick={() => go(1)}
            disabled={index === ids.length - 1}
            className={ARROW}
            aria-label="Next card"
          >
            <Icon name="chevron" className="h-6 w-6" />
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * A card's archetype tags as chips ("Lands · P"), with an editor: one row per
 * archetype, pick a role or none. Edited tags replace the suggested ones for
 * that card; "Back to suggested" drops the edit.
 */
function TagRow({
  tags,
  overridden,
  editing,
  onEdit,
  onTags,
  onOpen,
}: {
  tags: string[];
  overridden: boolean;
  editing: boolean;
  onEdit: () => void;
  onTags: (tags: string[] | undefined) => void;
  onOpen?: (key: string) => void;
}) {
  const parsed = tags.map(parseTag).filter((t): t is { key: string; role: Role } => !!t);
  const roleOf = (key: string): Role | "" => parsed.find((t) => t.key === key)?.role ?? "";
  const set = (key: string, role: Role | "") => {
    const rest = parsed.filter((t) => t.key !== key).map((t) => `${t.key}:${t.role}`);
    onTags(role ? [...rest, `${key}:${role}`] : rest);
  };
  return (
    <div>
      <div className="flex flex-wrap items-center gap-1">
        <span className="text-(--color-text)">Archetypes:</span>
        {parsed.length === 0 && <span>none</span>}
        {parsed.map((t) =>
          onOpen ? (
            <button
              key={t.key}
              type="button"
              onClick={() => onOpen(t.key)}
              className="rounded-full bg-violet-500/25 px-2 py-0.5 text-[11px] text-violet-100 hover:bg-violet-500/40"
              title={`${ROLE_HELP[t.role]} · tap to see the archetype's cards`}
            >
              {ARCHETYPES.find((a) => a.key === t.key)?.label} · {ROLE_LABEL[t.role]}
            </button>
          ) : (
            <span key={t.key} className="rounded-full bg-violet-500/25 px-2 py-0.5 text-[11px] text-violet-100" title={ROLE_HELP[t.role]}>
              {ARCHETYPES.find((a) => a.key === t.key)?.label} · {ROLE_LABEL[t.role]}
            </span>
          ),
        )}
        <button type="button" onClick={onEdit} className="ml-1 rounded border border-(--color-border) px-2 py-0.5 text-[11px] hover:bg-white/5">
          {editing ? "Done" : "Edit"}
        </button>
        {overridden && !editing && <span className="text-[11px] text-(--color-accent)">edited</span>}
      </div>
      {editing && (
        <div className="mt-2 space-y-1 rounded border border-(--color-border) p-2">
          {ARCHETYPES.map((a) => (
            <div key={a.key} className="flex items-center justify-between gap-2">
              <span className="min-w-0 truncate text-(--color-text)">{a.label}</span>
              <Segmented<Role | "">
                value={roleOf(a.key)}
                options={[["", "–"], ...ROLES.map((r): [Role, string] => [r, ROLE_LABEL[r]])]}
                onChange={(v) => set(a.key, v)}
              />
            </div>
          ))}
          <div className="flex items-center justify-between gap-2 pt-1 text-[11px]">
            <span className="text-(--color-text-dim)">{ROLES.map((r) => ROLE_HELP[r]).join(" · ")}</span>
            {overridden && (
              <button type="button" onClick={() => onTags(undefined)} className="rounded border border-(--color-border) px-2 py-0.5 hover:bg-white/5">
                Back to suggested
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function CardBody({
  c,
  savedNote,
  onNote,
  tags,
  tagsOverridden,
  onTags,
  owned,
  ownedByHand,
  onOwned,
  combos,
  decisions,
  staple,
  stapleEdited,
  onStaple,
  onOpenArchetype,
  artVersion,
  onChooseArt,
}: {
  c: ReviewCard;
  savedNote: string;
  onNote: (id: string, note: string) => void;
  tags: string[];
  tagsOverridden: boolean;
  onTags: (id: string, tags: string[] | undefined) => void;
  owned: boolean;
  ownedByHand: boolean;
  onOwned: (id: string, on: boolean) => void;
  combos: { combo: Combo; state: ComboState; missing: Combo["slots"] }[];
  decisions: Decisions;
  staple: boolean;
  stapleEdited: boolean;
  onStaple: (id: string, on: boolean | undefined) => void;
  onOpenArchetype?: (key: string) => void;
  artVersion: number;
  onChooseArt: (id: string, p: Printing | null) => void;
}) {
  const [face, setFace] = useState<"front" | "back">("front");
  const [noteDraft, setNoteDraft] = useState(savedNote);
  const [editingTags, setEditingTags] = useState(false);
  const [picking, setPicking] = useState(false);
  const back = hasBackImage(c);
  const { me } = useAuth();

  // F flips double-faced cards.
  useEffect(() => {
    if (!back) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
      if (e.key.toLowerCase() === "f" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        setFace((f) => (f === "front" ? "back" : "front"));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [back]);

  const big = imageUrl(c, "normal", face);
  const small = imageUrl(c, "small", face);
  const grade = setGrade(c);
  const faces = c.faces && c.faces.length > 1 ? c.faces : null;

  return (
        <div className="flex-1 overflow-y-auto p-3 sm:p-4">
          <div className="grid gap-4 sm:grid-cols-[260px_minmax(0,1fr)]">
            <div className="mx-auto w-full max-w-[300px]">
              <div className="aspect-[488/680] overflow-hidden rounded-[4.5%] bg-(--color-bg)">
                {big && (
                  <img
                    key={`${big}|${artVersion}`}
                    src={big}
                    alt={c.name}
                    className="h-full w-full object-cover"
                    // Offline: try the saved small image, then the other printings it may have.
                    onError={(e) =>
                      tryNextImage(e.currentTarget, [small, ...fallbackImageUrls(c, "small", face)])
                    }
                  />
                )}
              </div>
              <button
                type="button"
                onClick={() => setPicking((v) => !v)}
                className="mt-2 w-full rounded border border-(--color-border) py-1.5 text-sm text-(--color-text-dim) hover:bg-white/5"
              >
                🎨 {picking ? "Close printings" : "Change printing"}
                {artChoice(c.id)?.label && <span className="ml-1 text-(--color-accent)">({artChoice(c.id)?.label})</span>}
              </button>
              {/* Right under the button, so the printings appear where you tapped. */}
              {picking && (
                <PrintingPicker
                  c={c}
                  onPick={(p) => {
                    onChooseArt(c.id, p);
                    setFace("front");
                    setPicking(false);
                  }}
                />
              )}
              {back && (
                <button
                  type="button"
                  onClick={() => setFace((f) => (f === "front" ? "back" : "front"))}
                  className="mt-2 w-full rounded border border-(--color-border) py-1.5 text-sm text-(--color-text-dim) hover:bg-white/5"
                >
                  ⟲ Show {face === "front" ? "back" : "front"} face <span className="hidden lg:inline">(F)</span>
                </button>
              )}
            </div>

            <div className="min-w-0 space-y-3 text-sm">
              {(faces ?? [{ name: c.name, cost: c.cost, type: c.type, text: c.text, pt: c.pt, loy: c.loy }]).map((f, i) => (
                <div key={i} className={i > 0 ? "border-t border-(--color-border) pt-3" : ""}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-base font-semibold text-(--color-text)">{f.name}</span>
                    {f.cost && <ManaCost cost={f.cost} />}
                  </div>
                  <div className="text-xs text-(--color-text-dim)">
                    {f.type}
                    {i === 0 && <> · {c.rarity}</>}
                    {f.pt && <> · {f.pt}</>}
                    {f.loy && <> · loyalty {f.loy}</>}
                  </div>
                  {f.text && (
                    <div className="mt-2 space-y-1 leading-relaxed text-(--color-text)">
                      {f.text.split("\n").map((line, j) => (
                        <p key={j}>{line}</p>
                      ))}
                    </div>
                  )}
                </div>
              ))}

              <WinRatePanel c={c} />

              <div className="space-y-1 rounded border border-(--color-border) p-2 text-xs text-(--color-text-dim)">
                {CUBE_KEYS.map((k) => {
                  const entry = k === "mine" ? undefined : logById[k].get(c.id);
                  return (
                    <div key={k}>
                      <span className="text-(--color-text)">{data.cubes[k].label}:</span>{" "}
                      {members[k].has(c.id) ? "in" : "not in"}
                      {entry && (
                        <>
                          {" · "}
                          {historyEvents(entry)
                            .map((h) => `${h.kind === "add" ? "added" : "cut"} ${shortDate(h.date)}`)
                            .join(", ")}
                        </>
                      )}
                    </div>
                  );
                })}
                {grade && (
                  <div>
                    <span className="text-(--color-text)">Limited Resources:</span> {grade}
                  </div>
                )}
                {isExtra(c.id) && <div className="text-(--color-accent)">Added by hand</div>}
                {c.aka && (
                  <div>
                    <span className="text-(--color-text)">Your copy says:</span> {c.aka} (Through the Omenpaths)
                  </div>
                )}
                {/* Staple: goes in any deck, whatever the archetype tags say. */}
                <div className="flex flex-wrap items-center gap-1">
                  <span className="text-(--color-text)">Staple:</span>
                  {staple ? <span className="rounded-full bg-amber-500/25 px-2 py-0.5 text-[11px] text-amber-100">Goes in any deck</span> : <span>no</span>}
                  <button type="button" onClick={() => onStaple(c.id, !staple)} className="ml-1 rounded border border-(--color-border) px-2 py-0.5 text-[11px] hover:bg-white/5">
                    {staple ? "Not a staple" : "Mark as staple"}
                  </button>
                  {stapleEdited && (
                    <button type="button" onClick={() => onStaple(c.id, undefined)} className="text-[11px] text-(--color-accent)">
                      edited · back to suggested
                    </button>
                  )}
                </div>
                <TagRow tags={tags} overridden={tagsOverridden} editing={editingTags} onEdit={() => setEditingTags((v) => !v)} onTags={(t) => onTags(c.id, t)} onOpen={onOpenArchetype} />
                {/* Owned: from the proxy orders, from the cube itself, or flagged by hand. */}
                <div className="flex flex-wrap items-center gap-1">
                  <span className="text-(--color-text)">Owned:</span>
                  {c.owned?.length ? <span>{c.owned.join(", ")}</span> : inMyCube(c.id) ? <span>in the cube</span> : <span>{ownedByHand ? "yes (marked by hand)" : "no"}</span>}
                  {!c.owned?.length && !inMyCube(c.id) && (
                    <button type="button" onClick={() => onOwned(c.id, !ownedByHand)} className="ml-1 rounded border border-(--color-border) px-2 py-0.5 text-[11px] hover:bg-white/5">
                      {ownedByHand ? "I don't have it" : "I have a copy"}
                    </button>
                  )}
                  {owned && !inMyCube(c.id) && <span className="text-[11px] text-(--color-text-dim)">· on the bench unless you add it</span>}
                </div>
                {combos.length > 0 && (
                  <div>
                    <div className="text-(--color-text)">Combos:</div>
                    <ul className="mt-0.5 space-y-1">
                      {combos.map(({ combo, state }) => (
                        <li key={combo.id} className="flex flex-wrap items-center gap-1">
                          {combo.slots
                            .filter((slot) => !slot.some((x) => x.id === c.id))
                            .map((slot, i) => (
                              <span key={i} className="inline-flex flex-wrap items-center gap-1">
                                {i > 0 && <span>+</span>}
                                {slot.map((x, j) => {
                                  const here = inCubeAfter(x.id, decisions);
                                  return (
                                    <span key={x.name} className="inline-flex items-center gap-1">
                                      {j > 0 && <span className="text-(--color-text-dim)">/</span>}
                                      <span
                                        className={"rounded-full px-2 py-0.5 text-[11px] " + (here ? "bg-white/10 text-(--color-text)" : "border border-(--color-border) text-(--color-text-dim) line-through")}
                                        title={here ? "In the cube" : "Not in the cube after your decisions"}
                                      >
                                        {x.name}
                                      </span>
                                    </span>
                                  );
                                })}
                              </span>
                            ))}
                          <span className="text-(--color-text-dim)">→ {combo.result}</span>
                          {state !== "complete" && (
                            <span className={"rounded px-1.5 py-0.5 text-[10px] font-semibold " + (state === "broken" ? "bg-red-500/25 text-red-200" : "bg-slate-500/30 text-slate-200")}>
                              {state === "broken" ? "Broken by your cuts" : "Incomplete"}
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {isLookedUp(c.id) && (
                  <div className="text-(--color-accent)">Looked up — tag it or add a note to keep it on your list</div>
                )}
              </div>

              <Rulings sid={c.sid} oracleId={c.id} />

              {can(me, "judge") && (
                <button
                  type="button"
                  onClick={() => {
                    startQuestionAbout(c.name);
                    navigateTo("judge");
                  }}
                  className="w-full rounded-lg border border-(--color-accent)/60 py-2 text-sm text-(--color-text) hover:bg-(--color-accent)/10"
                >
                  Ask the judge about this card
                </button>
              )}

              <textarea
                id="cube-review-note"
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                onBlur={() => {
                  if (noteDraft !== savedNote) onNote(c.id, noteDraft.trim());
                }}
                placeholder="Note (E to type, Esc to leave)"
                rows={2}
                className="w-full rounded border border-(--color-border) bg-(--color-bg) px-2 py-1.5 text-sm text-(--color-text) placeholder:text-(--color-text-dim)"
              />
            </div>
          </div>
        </div>
  );
}

