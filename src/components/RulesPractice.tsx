import { Fragment, useEffect, useMemo, useState } from "react";
import { flagRuling } from "../lib/judge";
import {
  CARD_TEXT,
  CHECKED_AGAINST,
  QUESTIONS,
  TIER_NAME,
  addRetest,
  buildLevelSet,
  buildPlacement,
  buildReview,
  conceptById,
  courseState,
  dayKey,
  levelState,
  loadMarks,
  loadProgress,
  loadSession,
  markAfterAnswer,
  markAfterPlacement,
  newSession,
  nextUp,
  openTier,
  pickQuestion,
  placementResult,
  questionById,
  recordAnswer,
  reviewConcepts,
  saveConceptProgress,
  saveSession,
  saveUnitMark,
  unitById,
  unitOf,
  type LevelState,
  type Marks,
  type Progress,
  type Question,
  type Session,
  type Tier,
  type UnitState,
} from "../lib/rules-practice";
import { REMOTE_CHANGE_EVENT } from "../lib/user-sync";
import { Icon } from "./Icon";
import { Pip } from "./ManaCost";

const LETTERS = "ABCD";

/** Text with {U}, {X}, {T} drawn as mana symbols. */
function Rich({ text }: { text: string }) {
  const parts = text.split(/(\{[^}]+\})/);
  return (
    <>
      {parts.map((p, i) =>
        /^\{[^}]+\}$/.test(p) ? <Pip key={i} sym={p.slice(1, -1)} size={14} /> : <Fragment key={i}>{p}</Fragment>,
      )}
    </>
  );
}

function plural(n: number, one: string, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`;
}

/** "A", "A and B", "A, B and C" */
function listed(names: string[]): string {
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : (names[0] ?? "");
}

/** "Triggers · Basics", "Review", "Test out · Triggers" */
function sessionTitle(s: Session): string {
  const unit = s.unit ? unitById(s.unit)?.name : undefined;
  if (s.kind === "level" && unit && s.tier) return `${unit} · ${TIER_NAME[s.tier]}`;
  if (s.kind === "placement" && unit) return `Test out · ${unit}`;
  return "Review";
}

/** "2 of 4 right", or "Not started" */
function levelCount(l: LevelState): string {
  return l.answered ? `${l.right} of ${l.need} right` : "Not started";
}

const PRIMARY = "bg-(--color-accent) font-semibold text-(--color-accent-ink) hover:bg-(--color-accent-bright)";
const SECONDARY = "border border-(--color-border) font-semibold text-(--color-text-dim) hover:bg-white/5";

/**
 * Rules practice: a course from basic to advanced. Units (Stack ... Layers)
 * each have levels; a level is a pool of checked questions built from cube
 * cards. Miss one and "Try one like it" asks another question on the same
 * rule idea; the idea also comes back in Review until it's answered right.
 */
export function RulesPractice() {
  const today = dayKey();
  const [progress, setProgress] = useState<Progress>(loadProgress);
  const [marks, setMarks] = useState<Marks>(loadMarks);
  const [session, setSession] = useState<Session | null>(() => {
    const s = loadSession();
    return s && s.day === today ? s : null;
  });
  // The course, or the set in progress.
  const [inSet, setInSet] = useState(() => !!session && session.i < session.queue.length);

  useEffect(() => saveSession(session), [session]);
  // Another device answered something: pick up its progress.
  useEffect(() => {
    const reload = () => {
      setProgress(loadProgress());
      setMarks(loadMarks());
    };
    window.addEventListener(REMOTE_CHANGE_EVENT, reload);
    return () => window.removeEventListener(REMOTE_CHANGE_EVENT, reload);
  }, []);

  const course = useMemo(() => courseState(progress, marks), [progress, marks]);

  const start = (s: Session) => {
    if (!s.queue.length) return;
    setSession(s);
    setInSet(true);
    window.scrollTo(0, 0);
  };
  const starters = {
    level: (unit: string, tier: Tier) => start(newSession("level", buildLevelSet(unit, tier, progress), today, { unit, tier })),
    review: () => start(newSession("review", buildReview(progress, marks, today), today)),
    placement: (unit: string) => start(newSession("placement", buildPlacement(unit, progress, marks), today, { unit })),
  };

  if (inSet && session) {
    return (
      <PracticeSet
        session={session}
        progress={progress}
        marks={marks}
        course={course}
        onChange={setSession}
        onAnswer={(q, correct, after) => {
          const now = Date.now();
          const entry = recordAnswer(progress[q.concept], q.id, correct, today, now);
          saveConceptProgress(q.concept, entry);
          const nextProgress = { ...progress, [q.concept]: entry };
          let nextMarks = marks;
          const remember = (unit: string, mark: ReturnType<typeof markAfterAnswer>) => {
            if (!mark) return;
            saveUnitMark(unit, mark);
            nextMarks = { ...nextMarks, [unit]: mark };
          };
          if (after.unit) remember(after.unit, markAfterPlacement(after, nextMarks, now));
          remember(unitOf(q), markAfterAnswer(unitOf(q), nextProgress, nextMarks, now));
          setProgress(nextProgress);
          setMarks(nextMarks);
        }}
        starters={starters}
        onExit={() => {
          setInSet(false);
          window.scrollTo(0, 0);
        }}
      />
    );
  }

  return (
    <Course
      course={course}
      progress={progress}
      marks={marks}
      session={session}
      today={today}
      starters={starters}
      onResume={() => {
        setInSet(true);
        window.scrollTo(0, 0);
      }}
    />
  );
}

interface Starters {
  level: (unit: string, tier: Tier) => void;
  review: () => void;
  placement: (unit: string) => void;
}

// ---------------------------------------------------------------- the course

function Course({
  course,
  progress,
  marks,
  session,
  today,
  starters,
  onResume,
}: {
  course: UnitState[];
  progress: Progress;
  marks: Marks;
  session: Session | null;
  today: string;
  starters: Starters;
  onResume: () => void;
}) {
  const unfinished = session && session.i < session.queue.length ? session : null;
  const next = nextUp(course, progress);
  const nextLevel = next ? course.find((u) => u.unit.id === next.unit.id)!.levels[next.tier - 1] : null;
  const due = reviewConcepts(progress, today).length;
  const [open, setOpen] = useState<string | null>(null);

  return (
    <div className="space-y-3">
      <section className="flex items-center gap-3 rounded-xl border border-(--color-border) bg-(--color-bg-elev) p-3.5">
        {unfinished ? (
          <>
            <div className="min-w-0 flex-1">
              <h2 className="font-semibold text-(--color-text)">{sessionTitle(unfinished)}</h2>
              <p className="text-sm text-(--color-text-dim)">
                You're on question {unfinished.i + 1} of {unfinished.queue.length}.
              </p>
            </div>
            <button type="button" onClick={onResume} className={"min-h-11 shrink-0 rounded-lg px-4 " + PRIMARY}>
              Carry on
            </button>
          </>
        ) : next && nextLevel ? (
          <>
            <div className="min-w-0 flex-1">
              <h2 className="font-semibold text-(--color-text)">
                {nextLevel.answered || next.tier > 1 ? "Keep going" : "Start"}: {next.unit.name}
              </h2>
              <p className="text-sm text-(--color-text-dim)">
                Level {next.tier}, {TIER_NAME[next.tier]} · {levelCount(nextLevel)}
              </p>
            </div>
            <button type="button" onClick={() => starters.level(next.unit.id, next.tier)} className={"min-h-11 shrink-0 rounded-lg px-5 " + PRIMARY}>
              Go
            </button>
          </>
        ) : (
          <div className="min-w-0 flex-1">
            <h2 className="font-semibold text-(--color-text)">You've passed every level that has questions</h2>
            <p className="text-sm text-(--color-text-dim)">More are on the way. Until then, Review keeps what you know fresh.</p>
          </div>
        )}
      </section>

      {due > 0 && (
        <button
          type="button"
          onClick={starters.review}
          className="flex min-h-12 w-full items-center gap-3 rounded-xl border border-(--color-border) bg-(--color-bg-elev) px-3.5 text-left hover:bg-white/5"
        >
          <span className="flex-1 text-sm text-(--color-text-dim)">Review: {plural(due, "idea")} due today</span>
          <span className="text-sm font-semibold text-(--color-accent-bright)">Review</span>
        </button>
      )}

      <section>
        <h3 className="mt-5 mb-2 text-xs font-semibold tracking-wider text-(--color-text-dim) uppercase">Course</h3>
        <ul className="space-y-2">
          {course.map((u, k) => (
            <UnitRow
              key={u.unit.id}
              u={u}
              number={k + 1}
              now={!unfinished && next?.unit.id === u.unit.id}
              expanded={open === u.unit.id}
              onToggle={() => setOpen(open === u.unit.id ? null : u.unit.id)}
              testOut={u.locked || u.current === null ? 0 : buildPlacement(u.unit.id, progress, marks).length}
              starters={starters}
            />
          ))}
        </ul>
        <p className="mt-3 text-xs text-(--color-text-dim)">
          {QUESTIONS.length} questions, mostly built from your cube's cards, each checked against the {CHECKED_AGAINST}. Miss one and its idea comes back
          in Review until you get it right.
        </p>
      </section>
    </div>
  );
}

function UnitRow({
  u,
  number,
  now,
  expanded,
  onToggle,
  testOut,
  starters,
}: {
  u: UnitState;
  number: number;
  /** The unit "Keep going" points at. */
  now: boolean;
  expanded: boolean;
  onToggle: () => void;
  /** Questions a "Test out" would ask; 0 = not on offer. */
  testOut: number;
  starters: Starters;
}) {
  const withQuestions = u.levels.filter((l) => l.total > 0).length;
  const complete = !u.locked && u.current === null && u.reached > 0;
  const level = u.current ? u.levels[u.current - 1] : null;
  const label = u.locked
    ? `Opens after the Basics of ${listed(u.waitingOn.map((w) => w.name))}`
    : complete
      ? u.reached === 4
        ? "All 4 levels passed"
        : `${plural(u.reached, "level")} passed · more questions coming`
      : !level
        ? "Questions coming"
        : !u.started && u.reached === 0
          ? "Not started"
          : `Level ${level.tier}: ${TIER_NAME[level.tier]} · ${levelCount(level)}`;

  return (
    <li className={"overflow-hidden rounded-xl border bg-(--color-bg-elev) " + (now ? "border-(--color-accent)" : "border-(--color-border)")}>
      <button type="button" onClick={onToggle} aria-expanded={expanded} className="flex min-h-14 w-full items-center gap-3 p-3 text-left hover:bg-white/5">
        <span
          className={
            "grid h-9 w-9 shrink-0 place-items-center rounded-full text-sm font-bold " +
            (complete
              ? "bg-(--color-accent) text-(--color-accent-ink)"
              : now
                ? "border-2 border-(--color-accent) text-(--color-accent-bright)"
                : "border-2 border-(--color-border) text-(--color-text-dim)") +
            (u.locked ? " opacity-50" : "")
          }
        >
          {complete ? <Icon name="check" className="h-4 w-4" /> : number}
        </span>
        <span className={"min-w-0 flex-1 " + (u.locked ? "opacity-50" : "")}>
          <span className="block font-semibold text-(--color-text)">{u.unit.name}</span>
          <span className="block text-xs text-(--color-text-dim)">{label}</span>
          <span className="mt-1.5 flex gap-1" aria-hidden="true">
            {u.levels.map((l) => (
              <span key={l.tier} className="h-1.5 flex-1 overflow-hidden rounded-full bg-(--color-border)">
                <span
                  className="block h-full rounded-full bg-(--color-accent)"
                  style={{ width: `${l.passed ? 100 : l.need ? Math.round((l.right / l.need) * 100) : 0}%` }}
                />
              </span>
            ))}
          </span>
        </span>
        <Icon name="chevron" className={"h-4 w-4 shrink-0 text-(--color-text-dim) transition-transform " + (expanded ? "rotate-90" : "")} />
      </button>

      {expanded && (
        <div className="space-y-2 border-t border-(--color-border) px-3 py-3">
          {u.locked ? (
            <p className="text-sm text-(--color-text-dim)">
              This unit builds on {listed(u.waitingOn.map((w) => w.name))}. Pass the Basics there, or use Test out there, and it opens.
            </p>
          ) : (
            <>
              <ul className="space-y-1.5">
                {u.levels.map((l) => {
                  const isCurrent = l.tier === u.current;
                  return (
                    <li key={l.tier} className="flex min-h-11 items-center gap-3">
                      <span className="min-w-0 flex-1">
                        <span className={"block text-sm " + (l.total ? "text-(--color-text)" : "text-(--color-text-dim)")}>
                          {l.tier}. {TIER_NAME[l.tier]}
                        </span>
                        <span className="block text-xs text-(--color-text-dim)">
                          {!l.total
                            ? "Questions coming"
                            : l.passed
                              ? "Passed"
                              : isCurrent
                                ? levelCount(l)
                                : `Opens after level ${l.tier - 1}`}
                        </span>
                      </span>
                      {l.total > 0 && (l.passed || isCurrent) && (
                        <button
                          type="button"
                          onClick={() => starters.level(u.unit.id, l.tier)}
                          className={"min-h-10 shrink-0 rounded-lg px-3.5 text-sm " + (isCurrent ? PRIMARY : SECONDARY)}
                        >
                          {l.passed ? "Practice again" : l.answered ? "Continue" : "Start"}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
              {testOut > 0 && (
                <div className="flex items-center gap-3 border-t border-(--color-border) pt-2.5">
                  <p className="min-w-0 flex-1 text-xs text-(--color-text-dim)">
                    Know this already? Answer {plural(testOut, "question")}: each level you get all right is passed.
                  </p>
                  <button type="button" onClick={() => starters.placement(u.unit.id)} className={"min-h-10 shrink-0 rounded-lg px-3.5 text-sm " + SECONDARY}>
                    Test out
                  </button>
                </div>
              )}
              {withQuestions < 4 && <p className="text-xs text-(--color-text-dim)">Levels without questions yet fill in as more are written and checked.</p>}
            </>
          )}
        </div>
      )}
    </li>
  );
}

// ---------------------------------------------------------------- a set of questions

function PracticeSet({
  session,
  progress,
  marks,
  course,
  onChange,
  onAnswer,
  starters,
  onExit,
}: {
  session: Session;
  progress: Progress;
  marks: Marks;
  course: UnitState[];
  onChange: (s: Session) => void;
  /** `after` is the session with this answer in it. */
  onAnswer: (q: Question, correct: boolean, after: Session) => void;
  starters: Starters;
  onExit: () => void;
}) {
  const { queue, i } = session;
  const done = i >= queue.length;
  const go = (next: Session) => {
    onChange(next);
    window.scrollTo(0, 0);
  };
  /** The highest level "Try one like it" may draw from, for a question's unit. */
  const likeTier = (q: Question): Tier => {
    const u = course.find((x) => x.unit.id === unitOf(q));
    return Math.max(q.tier, u ? openTier(u) : 1) as Tier;
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onExit}
          className="-ml-2 flex min-h-10 shrink-0 items-center gap-1 rounded-lg px-2 text-sm text-(--color-text-dim) hover:bg-white/5 hover:text-(--color-text)"
        >
          <Icon name="back" className="h-4 w-4" />
          Course
        </button>
        <span className="min-w-0 flex-1 truncate text-center text-sm font-semibold text-(--color-text)">{sessionTitle(session)}</span>
        <span className="shrink-0 text-sm text-(--color-text-dim) tabular-nums">{done ? "Done" : `${i + 1} of ${queue.length}`}</span>
      </div>

      <div className="flex gap-1.5" aria-label="Questions">
        {queue.map((id, k) => {
          const q = questionById(id);
          const pick = session.picks[id];
          const tone = pick === undefined ? "bg-(--color-border)" : pick === q?.a ? "bg-emerald-400" : "bg-red-400";
          return (
            <button
              key={id}
              type="button"
              onClick={() => go({ ...session, i: k })}
              aria-label={`Question ${k + 1}`}
              className={"h-2 flex-1 rounded-full " + tone + (k === i ? " outline-2 outline-offset-2 outline-(--color-accent)" : "")}
            />
          );
        })}
      </div>

      {done ? (
        <SetResults session={session} progress={progress} marks={marks} course={course} likeTier={likeTier} onChange={go} starters={starters} onExit={onExit} />
      ) : (
        <QuestionView
          key={queue[i]}
          q={questionById(queue[i])!}
          session={session}
          progress={progress}
          likeTier={likeTier}
          onPick={(q, k) => {
            if (session.picks[q.id] !== undefined) return;
            const correct = k === q.a;
            let after: Session = { ...session, picks: { ...session.picks, [q.id]: k } };
            // A miss ends a "Test out": the levels above it can't be passed any more.
            if (session.kind === "placement" && !correct) after = { ...after, queue: queue.slice(0, i + 1) };
            onAnswer(q, correct, after);
            onChange(after);
          }}
          onNext={() => go({ ...session, i: i + 1 })}
          onTryLike={(q) => {
            const next = addRetest(session, q.id, progress, likeTier(q));
            go({ ...next, i: next.queue.indexOf(q.id) + 1 });
          }}
        />
      )}
    </div>
  );
}

function QuestionView({
  q,
  session,
  progress,
  likeTier,
  onPick,
  onNext,
  onTryLike,
}: {
  q: Question;
  session: Session;
  progress: Progress;
  likeTier: (q: Question) => Tier;
  onPick: (q: Question, k: number) => void;
  onNext: () => void;
  onTryLike: (q: Question) => void;
}) {
  const [card, setCard] = useState<string | null>(null);
  const concept = conceptById(q.concept);
  const order = session.order[q.id] ?? q.opts.map((_, k) => k);
  const pick = session.picks[q.id];
  const answered = pick !== undefined;
  const right = pick === q.a;
  const isRetest = !!session.retestOf[q.id];
  const last = session.queue.indexOf(q.id) === session.queue.length - 1;
  // "Try one like it" is already queued right after this one?
  const likeQueued = Object.entries(session.retestOf).some(([id, of]) => of === q.id && session.queue.includes(id));
  const likeAvailable =
    session.kind !== "placement" && !right && !likeQueued && !!pickQuestion(q.concept, progress, new Set([...session.queue, q.id]), likeTier(q));
  const shownLetter = (k: number) => LETTERS[order.indexOf(k)];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2 text-xs">
        <span className="rounded-full bg-(--color-accent)/15 px-2.5 py-1 font-medium text-(--color-accent-bright)">{concept?.name}</span>
        <span className="rounded-full border border-(--color-border) px-2.5 py-1 text-(--color-text-dim)">{TIER_NAME[q.tier]}</span>
        {isRetest && (
          <span className="rounded-full border border-amber-500/60 bg-amber-500/15 px-2.5 py-1 text-amber-200">Same idea as the one you missed</span>
        )}
      </div>

      <div className="rounded-xl border border-(--color-border) bg-(--color-bg-elev) p-4 text-(--color-text)">
        <div className="space-y-2.5">
          {q.scene.map((t, k) => (
            <p key={k}>
              <Rich text={t} />
            </p>
          ))}
          <p className="text-lg leading-snug font-semibold">{q.q}</p>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {q.cards.map((name) => (
            <button
              key={name}
              type="button"
              aria-expanded={card === name}
              onClick={() => setCard(card === name ? null : name)}
              className={
                "min-h-10 rounded-lg border px-3 text-sm hover:bg-white/5 " +
                (card === name ? "border-(--color-accent) text-(--color-text)" : "border-(--color-border) text-(--color-text-dim)")
              }
            >
              {name}
            </button>
          ))}
        </div>
        {card && CARD_TEXT[card] && (
          <div className="mt-3 rounded-r-lg border-l-2 border-(--color-accent) bg-(--color-bg) px-3 py-2 text-sm">
            <p className="flex flex-wrap items-center gap-x-2 font-semibold">
              {card}
              <span className="inline-flex items-center gap-0.5">
                <Rich text={CARD_TEXT[card].cost} />
              </span>
            </p>
            <p className="text-xs text-(--color-text-dim)">{CARD_TEXT[card].type}</p>
            <div className="mt-1 space-y-1 text-(--color-text)">
              {CARD_TEXT[card].text.split("\n").map((line, k) => (
                <p key={k}>
                  <Rich text={line} />
                </p>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="grid gap-2.5">
        {order.map((k, shown) => {
          const tone = !answered
            ? "border-(--color-border) bg-(--color-bg-elev) hover:border-(--color-accent)"
            : k === q.a
              ? "border-emerald-500/70 bg-emerald-500/15"
              : k === pick
                ? "border-red-500/70 bg-red-500/15"
                : "border-(--color-border) bg-(--color-bg-elev) opacity-55";
          return (
            <button
              key={k}
              type="button"
              disabled={answered}
              onClick={() => onPick(q, k)}
              className={"flex min-h-13 items-start gap-3 rounded-xl border p-3.5 text-left text-(--color-text) disabled:cursor-default " + tone}
            >
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full border border-(--color-border) bg-(--color-bg) text-xs font-bold">
                {LETTERS[shown]}
              </span>
              <span>
                <Rich text={q.opts[k]} />
              </span>
            </button>
          );
        })}
      </div>

      {answered && (
        <section aria-live="polite" className="space-y-3 rounded-xl border border-(--color-border) bg-(--color-bg-elev) p-4 text-(--color-text)">
          <p className={"text-lg font-bold " + (right ? "text-emerald-300" : "text-red-300")}>
            {right ? (isRetest ? "Right: you've got it" : "Right") : `Not quite: it's ${shownLetter(q.a)}`}
          </p>
          {concept && (
            <p className="rounded-lg bg-(--color-accent)/10 px-3 py-2 text-sm">
              <span className="font-semibold text-(--color-accent-bright)">The idea: </span>
              {concept.lesson}
            </p>
          )}
          {q.why.map((w, k) => (
            <p key={k}>
              <Rich text={w} />
            </p>
          ))}
          <ul className="space-y-1.5 text-sm text-(--color-text-dim)">
            {q.rules.map(([num, text], k) => (
              <li key={k}>
                <b className="mr-1.5 text-(--color-text) tabular-nums">{num}</b>
                <Rich text={text} />
              </li>
            ))}
          </ul>
          <FlagQuestion q={q} />
          <div className="flex flex-wrap gap-2 pt-1">
            {likeAvailable && (
              <button
                type="button"
                onClick={() => onTryLike(q)}
                className="min-h-12 flex-1 rounded-xl bg-(--color-accent) px-4 font-semibold text-(--color-accent-ink) hover:bg-(--color-accent-bright)"
              >
                Try one like it
              </button>
            )}
            <button
              type="button"
              onClick={onNext}
              className={
                "min-h-12 flex-1 rounded-xl px-4 font-semibold " +
                (likeAvailable
                  ? "border border-(--color-border) text-(--color-text-dim) hover:bg-white/5"
                  : "bg-(--color-accent) text-(--color-accent-ink) hover:bg-(--color-accent-bright)")
              }
            >
              {last ? "See results" : likeQueued ? "Next: one like it" : "Next question"}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}

/** "This looks wrong": the question, the app's answer and a note go to the owner's Flagged rulings. */
function FlagQuestion({ q }: { q: Question }) {
  const [state, setState] = useState<"idle" | "open" | "sending" | "sent">("idle");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  if (state === "sent") return <p className="text-xs text-(--color-text-dim)">Thanks: sent to be checked.</p>;
  if (state === "idle") {
    return (
      <button type="button" onClick={() => setState("open")} className="text-xs text-(--color-text-dim) hover:text-(--color-text) hover:underline">
        This looks wrong
      </button>
    );
  }
  const send = async () => {
    setState("sending");
    setError(null);
    const question = [...q.scene, q.q, "", ...q.opts.map((o, k) => `${LETTERS[k]}. ${o}`)].join("\n");
    const answer = [`Practice answer: ${LETTERS[q.a]}. ${q.opts[q.a]}`, "", ...q.why, "", ...q.rules.map(([n, t]) => `${n}: ${t}`)].join("\n");
    try {
      await flagRuling(
        { messages: [{ role: "user", content: question }, { role: "assistant", content: answer }], cards: q.cards },
        `[Rules practice, question "${q.id}"] ${note.trim() || "No note."}`,
      );
      setState("sent");
    } catch (err) {
      const why = err instanceof Error ? err.message : String(err);
      setError(
        navigator.onLine
          ? `${why.startsWith("Couldn't send it") ? why : `Couldn't send it: ${why}`} Try again in a moment.`
          : "Couldn't send it: this phone is offline. Try again once you're back online.",
      );
      setState("open");
    }
  };
  return (
    <div className="space-y-2 border-t border-(--color-border) pt-3">
      <textarea
        value={note}
        onChange={(e) => setNote(e.target.value)}
        rows={2}
        maxLength={1000}
        autoFocus
        placeholder="What looks wrong? (optional)"
        className="w-full resize-none rounded border border-(--color-border) bg-(--color-bg) px-2 py-1.5 text-base text-(--color-text) placeholder:text-(--color-text-dim)"
      />
      <p className="text-xs text-(--color-text-dim)">Sends this question and its answer to the app's owner to check.</p>
      {error && <p className="text-xs text-red-300">{error}</p>}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={send}
          disabled={state === "sending"}
          className="min-h-10 rounded bg-(--color-accent) px-3 text-sm font-medium text-(--color-accent-ink) hover:bg-(--color-accent-bright) disabled:opacity-50"
        >
          {state === "sending" ? "Sending…" : "Send"}
        </button>
        <button
          type="button"
          onClick={() => setState("idle")}
          className="min-h-10 rounded border border-(--color-border) px-3 text-sm text-(--color-text-dim) hover:bg-white/5"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

function SetResults({
  session,
  progress,
  marks,
  course,
  likeTier,
  onChange,
  starters,
  onExit,
}: {
  session: Session;
  progress: Progress;
  marks: Marks;
  course: UnitState[];
  likeTier: (q: Question) => Tier;
  onChange: (s: Session) => void;
  starters: Starters;
  onExit: () => void;
}) {
  const rows = session.queue.map((id) => {
    const q = questionById(id)!;
    return { q, right: session.picks[id] === q.a, answered: session.picks[id] !== undefined, retest: !!session.retestOf[id] };
  });
  const answered = rows.filter((r) => r.answered);
  const score = answered.filter((r) => r.right).length;
  // Ideas whose last answer in this set was wrong.
  const lastByConcept = new Map<string, (typeof rows)[number]>();
  for (const r of answered) lastByConcept.set(r.q.concept, r);
  const stillMissed = session.kind === "placement" ? [] : [...lastByConcept.values()].filter((r) => !r.right);

  const unit = session.unit ? unitById(session.unit) : undefined;
  const level = session.kind === "level" && unit && session.tier ? levelState(unit.id, session.tier, progress, marks) : null;
  const next = nextUp(course, progress);
  // Units this one's Basics just opened: open, and not touched yet.
  const opened = level?.passed && session.tier === 1 && unit ? course.filter((u) => u.unit.needs.includes(unit.id) && !u.locked && !u.started) : [];
  const placed = session.kind === "placement" ? placementResult(session) : 0;
  const tryAgain = level && !level.passed && unit && session.tier ? { unit: unit.id, tier: session.tier } : null;

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-(--color-border) bg-(--color-bg-elev) p-5 text-center">
        <p className="text-sm text-(--color-text-dim)">Your score</p>
        <p className="my-1 text-5xl font-bold text-(--color-text) tabular-nums">
          {score} / {answered.length}
        </p>
        {answered.length < rows.length && (
          <p className="text-sm text-(--color-text-dim)">{plural(rows.length - answered.length, "question")} not answered.</p>
        )}
        {level && unit && session.tier && (
          <p className={"mt-2 text-sm " + (level.passed ? "font-semibold text-emerald-300" : "text-(--color-text-dim)")}>
            {level.passed
              ? `${TIER_NAME[session.tier]} of ${unit.name}: passed.`
              : `${TIER_NAME[session.tier]} of ${unit.name}: ${level.right} of ${level.need} right so far. ${level.need - level.right} to go.`}
          </p>
        )}
        {opened.length > 0 && <p className="mt-1 text-sm text-(--color-text)">Now open: {listed(opened.map((u) => u.unit.name))}.</p>}
        {session.kind === "placement" && unit && (
          <p className={"mt-2 text-sm " + (placed ? "font-semibold text-emerald-300" : "text-(--color-text-dim)")}>
            {placed
              ? `${unit.name}: you tested out of ${listed(([1, 2, 3, 4] as Tier[]).filter((t) => t <= placed && session.queue.some((id) => questionById(id)?.tier === t)).map((t) => TIER_NAME[t]))}.`
              : `${unit.name}: no level skipped this time. The one you missed comes back in Review.`}
          </p>
        )}
      </section>

      <ul className="divide-y divide-(--color-border) overflow-hidden rounded-xl border border-(--color-border)">
        {rows.map((r, k) => (
          <li key={r.q.id}>
            <button
              type="button"
              onClick={() => onChange({ ...session, i: k })}
              className="flex min-h-11 w-full items-center gap-3 bg-(--color-bg-elev) px-3 py-2 text-left text-sm hover:bg-white/5"
            >
              <span
                className={
                  "grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-bold " +
                  (!r.answered ? "border border-(--color-border)" : r.right ? "bg-emerald-500/25 text-emerald-200" : "bg-red-500/25 text-red-200")
                }
              >
                {!r.answered ? "–" : r.right ? <Icon name="check" className="h-3.5 w-3.5" /> : "✕"}
              </span>
              <span className="min-w-0 flex-1 text-(--color-text)">{conceptById(r.q.concept)?.name}</span>
              {r.retest && <span className="shrink-0 text-xs text-amber-200">retest</span>}
            </button>
          </li>
        ))}
      </ul>

      {stillMissed.length > 0 && (
        <section className="space-y-2 rounded-xl border border-red-500/40 bg-red-500/10 p-4">
          <p className="text-sm text-(--color-text)">
            {stillMissed.length === 1 ? "This idea comes back" : "These ideas come back"} in Review until you get {stillMissed.length === 1 ? "it" : "them"} right.
          </p>
          {stillMissed.map((r) => {
            // Small levels can run out of other questions on an idea; then it's "Try again" or Review.
            if (!pickQuestion(r.q.concept, progress, new Set(session.queue), likeTier(r.q))) return null;
            return (
              <button
                key={r.q.concept}
                type="button"
                onClick={() => {
                  const after = addRetest(session, r.q.id, progress, likeTier(r.q));
                  onChange({ ...after, i: after.queue.indexOf(r.q.id) + 1 });
                }}
                className="flex min-h-11 w-full items-center gap-2 rounded-lg border border-(--color-border) bg-(--color-bg-elev) px-3 text-left text-sm text-(--color-text) hover:bg-white/5"
              >
                <span className="flex-1">{conceptById(r.q.concept)?.name}</span>
                <span className="shrink-0 text-xs text-(--color-accent-bright)">Try one like it</span>
              </button>
            );
          })}
        </section>
      )}

      <div className="flex flex-wrap gap-2">
        {tryAgain ? (
          <button type="button" onClick={() => starters.level(tryAgain.unit, tryAgain.tier)} className={"min-h-12 flex-1 rounded-xl px-4 " + PRIMARY}>
            Try again
          </button>
        ) : (
          next && (
            <button type="button" onClick={() => starters.level(next.unit.id, next.tier)} className={"min-h-12 flex-1 rounded-xl px-4 py-1.5 " + PRIMARY}>
              Next: {next.unit.name}, {TIER_NAME[next.tier]}
            </button>
          )
        )}
        <button type="button" onClick={onExit} className={"min-h-12 flex-1 rounded-xl px-4 " + SECONDARY}>
          Course
        </button>
      </div>
    </div>
  );
}
