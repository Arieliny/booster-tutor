/**
 * Rules practice: short game situations from cube cards, a few a day.
 *
 * Every question belongs to one rule idea (a "concept"). Progress is kept per
 * concept, Leitner style: each right answer when the concept is due moves it up
 * a box (back in 1, 3, 7, 21, then 60 days); a wrong answer drops it to box 0
 * and marks it for a RETEST, so a different question on the same idea comes
 * next ("Try one like it" straight away, or first thing in the next set).
 *
 * The questions are written ahead of time and checked against the
 * Comprehensive Rules and Scryfall's rulings (src/data/rules-practice.json),
 * never made up on the spot. Progress syncs with the account through
 * lib/user-sync.ts (one stamped entry per concept, newer edit wins).
 */

import bank from "../data/rules-practice.json";
import cardTexts from "../data/rules-practice-cards.json";
import { LOCAL_CHANGE_EVENT } from "./user-sync";

export type Level = "Easy" | "Medium" | "Hard";

export interface Concept {
  id: string;
  name: string;
  /** The idea in one sentence, shown after every answer. */
  lesson: string;
}

export interface Question {
  id: string;
  concept: string;
  level: Level;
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

export const CONCEPTS: Concept[] = bank.concepts;
export const QUESTIONS: Question[] = bank.questions as Question[];
export const CARD_TEXT: Record<string, CardText> = cardTexts;
export const CHECKED_AGAINST: string = bank.checked;

const QUESTION_BY_ID = new Map(QUESTIONS.map((q) => [q.id, q]));
const CONCEPT_BY_ID = new Map(CONCEPTS.map((c) => [c.id, c]));
export const questionById = (id: string): Question | undefined => QUESTION_BY_ID.get(id);
export const conceptById = (id: string): Concept | undefined => CONCEPT_BY_ID.get(id);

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
  right: number;
  wrong: number;
}

export type Progress = Record<string, ConceptProgress>;

/** Days until a concept comes back, by box. */
export const INTERVALS = [0, 1, 3, 7, 21, 60];
export const SET_SIZE = 5;
/** New concepts kept in each set while some are left, so reviews can't crowd them out for good. */
const NEW_PER_SET = 2;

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
  const next: ConceptProgress = { ...base, t: now, seen: { ...base.seen, [qid]: now } };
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

export const STATUS_LABEL: Record<Status, string> = {
  new: "New",
  retest: "Retest",
  due: "Due today",
  learning: "Learning",
  solid: "Solid",
};

/**
 * The next question for a concept: one never answered first (easiest first,
 * in the bank's order), otherwise the one answered longest ago. Questions in
 * `exclude` are skipped. Null when the concept has nothing left to offer.
 */
export function pickQuestion(conceptId: string, progress: Progress, exclude: Set<string> = new Set()): Question | null {
  const seen = progress[conceptId]?.seen ?? {};
  const levelRank: Record<Level, number> = { Easy: 0, Medium: 1, Hard: 2 };
  const options = QUESTIONS.map((q, i) => ({ q, i })).filter(({ q }) => q.concept === conceptId && !exclude.has(q.id));
  options.sort((a, b) => (seen[a.q.id] ?? 0) - (seen[b.q.id] ?? 0) || levelRank[a.q.level] - levelRank[b.q.level] || a.i - b.i);
  return options[0]?.q ?? null;
}

/**
 * A practice set: retests first, then concepts due for review (most overdue
 * first), then new ones in the order they're taught, keeping room for a
 * couple of new ones while any are left. If that's still short of `size`,
 * concepts not yet due fill it (review ahead). Returns question ids.
 */
export function buildSet(progress: Progress, today: string, size: number = SET_SIZE, exclude: Set<string> = new Set()): string[] {
  const status = (c: Concept) => conceptStatus(progress[c.id], today);
  const retests = CONCEPTS.filter((c) => status(c) === "retest").sort((a, b) => progress[b.id].t - progress[a.id].t);
  const due = CONCEPTS.filter((c) => status(c) === "due").sort(
    (a, b) => progress[a.id].due.localeCompare(progress[b.id].due) || progress[a.id].box - progress[b.id].box,
  );
  const fresh = CONCEPTS.filter((c) => status(c) === "new");
  const ahead = CONCEPTS.filter((c) => ["learning", "solid"].includes(status(c))).sort(
    (a, b) => progress[a.id].due.localeCompare(progress[b.id].due) || progress[a.id].box - progress[b.id].box,
  );

  const chosen: Concept[] = retests.slice(0, size);
  const newSlots = Math.min(fresh.length, NEW_PER_SET, size - chosen.length);
  chosen.push(...due.slice(0, size - chosen.length - newSlots));
  chosen.push(...fresh.slice(0, size - chosen.length));
  chosen.push(...ahead.slice(0, size - chosen.length));

  const ids: string[] = [];
  const taken = new Set(exclude);
  for (const c of chosen) {
    const q = pickQuestion(c.id, progress, taken);
    if (!q) continue;
    ids.push(q.id);
    taken.add(q.id);
  }
  return ids;
}

/** What a set holds, for "1 retest, 2 reviews, 2 new". */
export function describeSet(ids: string[], progress: Progress, today: string): { retest: number; review: number; fresh: number } {
  const out = { retest: 0, review: 0, fresh: 0 };
  for (const id of ids) {
    const q = questionById(id);
    if (!q) continue;
    const s = conceptStatus(progress[q.concept], today);
    if (s === "retest") out.retest++;
    else if (s === "new") out.fresh++;
    else out.review++;
  }
  return out;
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
  kind: "daily" | "more" | "topic";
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

export function newSession(kind: Session["kind"], queue: string[], day: string, rand: () => number = Math.random): Session {
  const order: Record<string, number[]> = {};
  for (const id of queue) order[id] = shuffledOrder(questionById(id)?.opts.length ?? 4, rand);
  return { day, kind, queue, i: 0, picks: {}, order, retestOf: {} };
}

/**
 * "Try one like it": another question on the missed question's idea, put
 * straight after it. Returns the session unchanged when there isn't one.
 */
export function addRetest(s: Session, missedId: string, progress: Progress, rand: () => number = Math.random): Session {
  const missed = questionById(missedId);
  if (!missed) return s;
  const q = pickQuestion(missed.concept, progress, new Set([...s.queue, missedId]));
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

// ---------------------------------------------------------------- storage

export const PROGRESS_KEY = "booster-tutor-rules-practice-v1";
export const SESSION_KEY = "booster-tutor-rules-practice-session-v1";

function read<T>(key: string, fallback: T): T {
  try {
    const s = localStorage.getItem(key);
    return s ? (JSON.parse(s) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function loadProgress(): Progress {
  const p = read<Progress>(PROGRESS_KEY, {});
  return p && typeof p === "object" ? p : {};
}

/** Saves one concept's progress and tells sync about it. */
export function saveConceptProgress(conceptId: string, entry: ConceptProgress): Progress {
  const all = { ...loadProgress(), [conceptId]: entry };
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(all));
  } catch {
    // Storage blocked or full: the answer still counts on screen.
  }
  window.dispatchEvent(new Event(LOCAL_CHANGE_EVENT));
  return all;
}

export function loadSession(): Session | null {
  const s = read<Session | null>(SESSION_KEY, null);
  if (!s || !Array.isArray(s.queue) || typeof s.i !== "number") return null;
  // Questions removed from the bank since: drop them rather than break.
  const queue = s.queue.filter((id) => questionById(id));
  return { ...s, queue, i: Math.min(s.i, queue.length), picks: s.picks ?? {}, order: s.order ?? {}, retestOf: s.retestOf ?? {} };
}

export function saveSession(s: Session | null): void {
  try {
    if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s));
    else localStorage.removeItem(SESSION_KEY);
  } catch {
    // Not kept between visits; nothing else breaks.
  }
}
