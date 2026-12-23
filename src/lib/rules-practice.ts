/**
 * Rules practice: a course of short game situations, from basic to advanced.
 *
 * The course is a list of UNITS (Stack, Triggers, ... Layers). Each unit has up
 * to four LEVELS (Basics, Two things, Real board, Judge level), and each level
 * is a pool of questions. A level is passed once enough of its questions were
 * last answered right; a later miss takes that question back out of the count.
 * A unit opens when the Basics of the units it builds on are passed, and
 * "Test out" passes levels with a couple of questions each.
 *
 * Every question also belongs to one rule idea (a "concept"). Ideas are kept
 * fresh Leitner style: each right answer when the idea is due moves it up a
 * box (back in 1, 3, 7, 21, then 60 days); a wrong answer drops it to box 0 and
 * marks it for a RETEST, so another question on the same idea comes next ("Try
 * one like it" straight away, or first thing in the next Review).
 *
 * The questions are written ahead of time and checked against the
 * Comprehensive Rules and Scryfall's rulings (src/data/rules-practice.json),
 * never made up on the spot. Progress syncs with the account through
 * lib/user-sync.ts: one stamped entry per idea, plus one per unit under
 * "unit:<id>" (newer edit wins).
 */

import bank from "../data/rules-practice.json";
import cardTexts from "../data/rules-practice-cards.json";
import { LOCAL_CHANGE_EVENT } from "./user-sync";

export type Tier = 1 | 2 | 3 | 4;
export const TIERS: Tier[] = [1, 2, 3, 4];
export const TIER_NAME: Record<Tier, string> = { 1: "Basics", 2: "Two things", 3: "Real board", 4: "Judge level" };

export interface Unit {
  id: string;
  name: string;
  /** Units whose Basics must be passed before this one opens. */
  needs: string[];
}

export interface Concept {
  id: string;
  unit: string;
  name: string;
  /** The idea in one sentence, shown after every answer. */
  lesson: string;
}

export interface Question {
  id: string;
  concept: string;
  /** The level it belongs to in its unit. */
  tier: Tier;
  /** Cards whose text can be opened under the question. */
  cards: string[];
  scene: string[];
  q: string;
  opts: string[];
  /** Index into `opts` of the right answer. */
  a: number;
  why: string[];
  /** [rule number or "Ruling", what it says]. */
  rules: [string, string][];
}

export interface CardText {
  cost: string;
  type: string;
  text: string;
}

export const UNITS: Unit[] = bank.units;
export const CONCEPTS: Concept[] = bank.concepts;
export const QUESTIONS: Question[] = bank.questions as Question[];
export const CARD_TEXT: Record<string, CardText> = cardTexts;
export const CHECKED_AGAINST: string = bank.checked;

const QUESTION_BY_ID = new Map(QUESTIONS.map((q) => [q.id, q]));
const CONCEPT_BY_ID = new Map(CONCEPTS.map((c) => [c.id, c]));
const UNIT_BY_ID = new Map(UNITS.map((u) => [u.id, u]));
export const questionById = (id: string): Question | undefined => QUESTION_BY_ID.get(id);
export const conceptById = (id: string): Concept | undefined => CONCEPT_BY_ID.get(id);
export const unitById = (id: string): Unit | undefined => UNIT_BY_ID.get(id);
/** The unit a question belongs to (through its rule idea). */
export const unitOf = (q: Question): string => CONCEPT_BY_ID.get(q.concept)?.unit ?? "";

/** A unit's questions, or just those of one level, in the bank's order. */
export function unitQuestions(unitId: string, tier?: Tier): Question[] {
  return QUESTIONS.filter((q) => unitOf(q) === unitId && (tier === undefined || q.tier === tier));
}

// ---------------------------------------------------------------- progress

export interface ConceptProgress {
  /** Edit time, for sync (newer wins). */
  t: number;
  /** 0 = just missed or never right; each right answer when due moves it up one. */
  box: number;
  /** Local day (YYYY-MM-DD) it should come back. */
  due: string;
  /** Missed and not yet answered right since. */
  retest: boolean;
  /** Question id -> when it was last answered. */
  seen: Record<string, number>;
  /** Question id -> whether the latest answer was right. Levels count these. */
  ok?: Record<string, boolean>;
  right: number;
  wrong: number;
}

export type Progress = Record<string, ConceptProgress>;

/** What's remembered per unit, beyond its questions' answers. */
export interface UnitMark {
  t: number;
  /** Levels passed by "Test out": these count as passed whatever the answers say. */
  placed: number;
  /** The highest level ever passed, so a unit this one opened stays open after a later miss. */
  best: number;
}

export type Marks = Record<string, UnitMark>;

/** Days until a concept comes back, by box. */
export const INTERVALS = [0, 1, 3, 7, 21, 60];
export const SET_SIZE = 5;
/** Questions of a level whose latest answer must be right to pass it (or all of them, in a smaller level). */
export const PASS_RIGHT = 4;
/** Questions "Test out" asks per level. */
export const PLACEMENT_PER_LEVEL = 2;

/** A local calendar day as YYYY-MM-DD. */
export function dayKey(d: Date = new Date()): string {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return dayKey(new Date(y, m - 1, d + n));
}

/**
 * Progress after answering question `qid`. A right answer only moves the
 * concept up when it was due (or being retested), so extra practice on the
 * same day can't push it weeks ahead. A wrong answer always starts it over.
 */
export function recordAnswer(p: ConceptProgress | undefined, qid: string, correct: boolean, today: string, now: number): ConceptProgress {
  const base: ConceptProgress = p ?? { t: 0, box: 0, due: today, retest: false, seen: {}, right: 0, wrong: 0 };
  const next: ConceptProgress = { ...base, t: now, seen: { ...base.seen, [qid]: now }, ok: { ...base.ok, [qid]: correct } };
  if (!correct) return { ...next, box: 0, due: today, retest: true, wrong: base.wrong + 1 };
  next.right = base.right + 1;
  if (!p || p.retest || p.due <= today) {
    next.box = Math.min(base.box + 1, INTERVALS.length - 1);
    next.due = addDays(today, INTERVALS[next.box]);
    next.retest = false;
  }
  return next;
}

export type Status = "new" | "retest" | "due" | "learning" | "solid";

export function conceptStatus(p: ConceptProgress | undefined, today: string): Status {
  if (!p) return "new";
  if (p.retest) return "retest";
  if (p.due <= today) return "due";
  return p.box >= 3 ? "solid" : "learning";
}

/** Whether the latest answer to a question was right; undefined when it was never answered. */
export function lastResult(q: Question, progress: Progress): boolean | undefined {
  return progress[q.concept]?.ok?.[q.id];
}

// ---------------------------------------------------------------- the course

export interface LevelState {
  tier: Tier;
  /** Questions the level has. 0 = none written yet. */
  total: number;
  /** How many must be right to pass. */
  need: number;
  /** Questions whose latest answer was right. */
  right: number;
  /** Questions answered at least once. */
  answered: number;
  passed: boolean;
}

export interface UnitState {
  unit: Unit;
  /** All four levels, in order. */
  levels: LevelState[];
  /** Levels passed in a row from the bottom (0 = none). */
  reached: number;
  /** The level to work on next. Null once every level that has questions is passed. */
  current: Tier | null;
  locked: boolean;
  /** Units whose Basics still stand between you and this one. */
  waitingOn: Unit[];
  started: boolean;
}

export function levelState(unitId: string, tier: Tier, progress: Progress, marks: Marks): LevelState {
  const qs = unitQuestions(unitId, tier);
  const need = Math.min(PASS_RIGHT, qs.length);
  const results = qs.map((q) => lastResult(q, progress));
  const right = results.filter((r) => r === true).length;
  const passed = qs.length > 0 && ((marks[unitId]?.placed ?? 0) >= tier || right >= need);
  return { tier, total: qs.length, need, right, answered: results.filter((r) => r !== undefined).length, passed };
}

function levelsOf(unitId: string, progress: Progress, marks: Marks): { levels: LevelState[]; reached: number } {
  const levels = TIERS.map((t) => levelState(unitId, t, progress, marks));
  let reached = 0;
  while (reached < levels.length && levels[reached].passed) reached++;
  return { levels, reached };
}

/** Every unit, with its levels and whether it's open yet. */
export function courseState(progress: Progress, marks: Marks): UnitState[] {
  const base = new Map(UNITS.map((u) => [u.id, levelsOf(u.id, progress, marks)]));
  // Basics passed now, or at some point before: what it opened stays open.
  const basicsDone = (id: string) => Math.max(base.get(id)?.reached ?? 0, marks[id]?.best ?? 0, marks[id]?.placed ?? 0) >= 1;
  return UNITS.map((unit) => {
    const { levels, reached } = base.get(unit.id)!;
    const next = levels[reached];
    const waitingOn = unit.needs.filter((id) => !basicsDone(id)).flatMap((id) => unitById(id) ?? []);
    return {
      unit,
      levels,
      reached,
      current: next && next.total > 0 ? next.tier : null,
      locked: waitingOn.length > 0,
      waitingOn,
      started: unitQuestions(unit.id).some((q) => progress[q.concept]?.seen[q.id] !== undefined),
    };
  });
}

/** When any of the unit's ideas was last answered. */
function lastTouched(unitId: string, progress: Progress): number {
  return Math.max(0, ...CONCEPTS.filter((c) => c.unit === unitId).map((c) => progress[c.id]?.t ?? 0));
}

/**
 * Where "Keep going" leads: a level already begun (the one touched last), and
 * otherwise the lowest level among the open units, in course order. So the
 * Basics of everything come before anyone's second level.
 */
export function nextUp(course: UnitState[], progress: Progress): { unit: Unit; tier: Tier } | null {
  const open = course.filter((u) => !u.locked && u.current !== null);
  if (!open.length) return null;
  const begun = open
    .filter((u) => u.levels[u.current! - 1].answered > 0)
    .sort((a, b) => lastTouched(b.unit.id, progress) - lastTouched(a.unit.id, progress));
  const pick = begun[0] ?? [...open].sort((a, b) => a.current! - b.current!)[0];
  return { unit: pick.unit, tier: pick.current! };
}

/** The highest level of a unit whose questions may come up: the one being worked on, or the last one passed. */
export function openTier(u: UnitState): Tier {
  return Math.max(1, u.current ?? u.reached) as Tier;
}

/**
 * The unit's mark after an answer, when passing a level set a new best.
 * Null when there's nothing new to remember.
 */
export function markAfterAnswer(unitId: string, progress: Progress, marks: Marks, now: number): UnitMark | null {
  const { reached } = levelsOf(unitId, progress, marks);
  const old = marks[unitId];
  if (reached <= (old?.best ?? 0)) return null;
  return { t: now, placed: old?.placed ?? 0, best: reached };
}

// ---------------------------------------------------------------- picking questions

/**
 * The next question for a concept: one never answered first (lowest level
 * first, in the bank's order), otherwise the one answered longest ago.
 * Questions in `exclude` or above `maxTier` are skipped. Null when the concept
 * has nothing left to offer.
 */
export function pickQuestion(conceptId: string, progress: Progress, exclude: Set<string> = new Set(), maxTier: Tier = 4): Question | null {
  const seen = progress[conceptId]?.seen ?? {};
  const options = QUESTIONS.map((q, i) => ({ q, i })).filter(({ q }) => q.concept === conceptId && q.tier <= maxTier && !exclude.has(q.id));
  options.sort((a, b) => (seen[a.q.id] ?? 0) - (seen[b.q.id] ?? 0) || a.q.tier - b.q.tier || a.i - b.i);
  return options[0]?.q ?? null;
}

/**
 * A set for one level: questions never answered, then the ones last answered
 * wrong. Fewer than three of those and questions already right (oldest first)
 * fill it up to three, so a set is never a single question; with none at all
 * it's a full set of practice on what's already right. Returns question ids.
 */
export function buildLevelSet(unitId: string, tier: Tier, progress: Progress, size: number = SET_SIZE, exclude: Set<string> = new Set()): string[] {
  const qs = unitQuestions(unitId, tier).filter((q) => !exclude.has(q.id));
  const fresh = qs.filter((q) => lastResult(q, progress) === undefined);
  const wrong = qs.filter((q) => lastResult(q, progress) === false);
  const when = (q: Question) => progress[q.concept]?.seen[q.id] ?? 0;
  const right = qs.filter((q) => lastResult(q, progress) === true).sort((a, b) => when(a) - when(b));
  const todo = [...fresh, ...wrong].slice(0, size);
  const fill = todo.length ? Math.max(0, Math.min(3, size) - todo.length) : size;
  return [...todo, ...right.slice(0, fill)].map((q) => q.id);
}

/** Ideas waiting for review today: missed ones first (latest miss first), then those due, most overdue first. */
export function reviewConcepts(progress: Progress, today: string): Concept[] {
  const status = (c: Concept) => conceptStatus(progress[c.id], today);
  const retests = CONCEPTS.filter((c) => status(c) === "retest").sort((a, b) => progress[b.id].t - progress[a.id].t);
  const due = CONCEPTS.filter((c) => status(c) === "due").sort(
    (a, b) => progress[a.id].due.localeCompare(progress[b.id].due) || progress[a.id].box - progress[b.id].box,
  );
  return [...retests, ...due];
}

/**
 * A review set: one question for each idea waiting, from the levels already
 * opened in its unit. A missed idea gets a question other than the one missed
 * when there is one. Returns question ids.
 */
export function buildReview(progress: Progress, marks: Marks, today: string, size: number = SET_SIZE, exclude: Set<string> = new Set()): string[] {
  const course = new Map(courseState(progress, marks).map((u) => [u.unit.id, u]));
  const ids: string[] = [];
  const taken = new Set(exclude);
  for (const c of reviewConcepts(progress, today)) {
    if (ids.length >= size) break;
    const u = course.get(c.unit);
    const q = pickQuestion(c.id, progress, taken, u ? openTier(u) : 1);
    if (!q) continue;
    ids.push(q.id);
    taken.add(q.id);
  }
  return ids;
}

/**
 * "Test out": a couple of questions from each level not passed yet, lowest
 * level first, ones never answered before the rest. Returns question ids.
 */
export function buildPlacement(unitId: string, progress: Progress, marks: Marks): string[] {
  const { levels, reached } = levelsOf(unitId, progress, marks);
  const ids: string[] = [];
  for (const level of levels.slice(reached)) {
    if (!level.total) break;
    const qs = unitQuestions(unitId, level.tier);
    const rank = (q: Question) => (lastResult(q, progress) === undefined ? 0 : 1);
    ids.push(...[...qs].sort((a, b) => rank(a) - rank(b)).slice(0, PLACEMENT_PER_LEVEL).map((q) => q.id));
  }
  return ids;
}

/** A random order for a question's four options, so the letters can't be memorized. */
export function shuffledOrder(n: number, rand: () => number = Math.random): number[] {
  const order = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

// ---------------------------------------------------------------- the set in progress

export interface Session {
  /** Day it was started, so tomorrow starts a fresh set. */
  day: string;
  /** One level of a unit, today's review, or a "Test out". */
  kind: "level" | "review" | "placement";
  /** The unit, for a level or a test. */
  unit?: string;
  /** The level, for a level set. */
  tier?: Tier;
  queue: string[];
  /** Position of the question on screen; queue.length = results. */
  i: number;
  /** Question id -> option picked (index into the question's own opts). */
  picks: Record<string, number>;
  /** Question id -> display order of its options. */
  order: Record<string, number[]>;
  /** Question id -> the missed question it retests ("Try one like it"). */
  retestOf: Record<string, string>;
}

export function newSession(
  kind: Session["kind"],
  queue: string[],
  day: string,
  where: { unit?: string; tier?: Tier } = {},
  rand: () => number = Math.random,
): Session {
  const order: Record<string, number[]> = {};
  for (const id of queue) order[id] = shuffledOrder(questionById(id)?.opts.length ?? 4, rand);
  return { day, kind, ...where, queue, i: 0, picks: {}, order, retestOf: {} };
}

/**
 * "Try one like it": another question on the missed question's idea, no
 * higher than `maxTier`, put straight after it. Returns the session unchanged
 * when there isn't one.
 */
export function addRetest(s: Session, missedId: string, progress: Progress, maxTier: Tier = 4, rand: () => number = Math.random): Session {
  const missed = questionById(missedId);
  if (!missed) return s;
  const q = pickQuestion(missed.concept, progress, new Set([...s.queue, missedId]), maxTier);
  if (!q) return s;
  const at = s.queue.indexOf(missedId) + 1;
  const queue = [...s.queue.slice(0, at), q.id, ...s.queue.slice(at)];
  return {
    ...s,
    queue,
    order: { ...s.order, [q.id]: shuffledOrder(q.opts.length, rand) },
    retestOf: { ...s.retestOf, [q.id]: missedId },
  };
}

/**
 * How far a "Test out" got: the highest level where every question asked, on
 * it and on each level below it in the test, was answered right. 0 = none.
 */
export function placementResult(s: Session): number {
  const asked = s.queue.flatMap((id) => questionById(id) ?? []);
  let placed = 0;
  // The test starts at the first level not passed, so the levels below its first count as passed.
  for (const tier of [...new Set(asked.map((q) => q.tier))].sort()) {
    if (!asked.filter((q) => q.tier === tier).every((q) => s.picks[q.id] === q.a)) break;
    placed = tier;
  }
  return placed;
}

/** The unit's mark after a "Test out" answer, when the test has now passed a higher level. Null otherwise. */
export function markAfterPlacement(s: Session, marks: Marks, now: number): UnitMark | null {
  if (s.kind !== "placement" || !s.unit) return null;
  const placed = placementResult(s);
  const old = marks[s.unit];
  if (placed <= (old?.placed ?? 0)) return null;
  return { t: now, placed, best: Math.max(old?.best ?? 0, placed) };
}

// ---------------------------------------------------------------- storage

export const PROGRESS_KEY = "booster-tutor-rules-practice-v1";
export const SESSION_KEY = "booster-tutor-rules-practice-session-v1";
/** Unit marks live beside the ideas' progress, under this prefix, so they sync the same way. */
const UNIT_PREFIX = "unit:";

function read<T>(key: string, fallback: T): T {
  try {
    const s = localStorage.getItem(key);
    return s ? (JSON.parse(s) as T) : fallback;
  } catch {
    return fallback;
  }
}

function loadAll(): Record<string, unknown> {
  const all = read<Record<string, unknown>>(PROGRESS_KEY, {});
  return all && typeof all === "object" ? all : {};
}

function saveEntry(key: string, entry: unknown): void {
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify({ ...loadAll(), [key]: entry }));
  } catch {
    // Storage blocked or full: the answer still counts on screen.
  }
  window.dispatchEvent(new Event(LOCAL_CHANGE_EVENT));
}

export function loadProgress(): Progress {
  return Object.fromEntries(Object.entries(loadAll()).filter(([k, v]) => !k.startsWith(UNIT_PREFIX) && !!v && typeof v === "object")) as Progress;
}

export function loadMarks(): Marks {
  return Object.fromEntries(
    Object.entries(loadAll())
      .filter(([k, v]) => k.startsWith(UNIT_PREFIX) && !!v && typeof v === "object")
      .map(([k, v]) => [k.slice(UNIT_PREFIX.length), v]),
  ) as Marks;
}

/** Saves one concept's progress and tells sync about it. */
export function saveConceptProgress(conceptId: string, entry: ConceptProgress): Progress {
  saveEntry(conceptId, entry);
  return loadProgress();
}

/** Saves one unit's mark and tells sync about it. */
export function saveUnitMark(unitId: string, mark: UnitMark): Marks {
  saveEntry(UNIT_PREFIX + unitId, mark);
  return loadMarks();
}

export function loadSession(): Session | null {
  const s = read<Session | null>(SESSION_KEY, null);
  if (!s || !Array.isArray(s.queue) || typeof s.i !== "number") return null;
  // Questions removed from the bank since: drop them rather than break.
  const queue = s.queue.filter((id) => questionById(id));
  // A set saved before the course existed carries on as a plain review.
  const kind = s.kind === "level" || s.kind === "placement" ? s.kind : "review";
  return { ...s, kind, queue, i: Math.min(s.i, queue.length), picks: s.picks ?? {}, order: s.order ?? {}, retestOf: s.retestOf ?? {} };
}

export function saveSession(s: Session | null): void {
  try {
    if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s));
    else localStorage.removeItem(SESSION_KEY);
  } catch {
    // Not kept between visits; nothing else breaks.
  }
}
