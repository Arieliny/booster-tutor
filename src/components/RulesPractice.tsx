import { Fragment, useEffect, useMemo, useState } from "react";
import { flagRuling } from "../lib/judge";
import {
  CARD_TEXT,
  CHECKED_AGAINST,
  CONCEPTS,
  QUESTIONS,
  STATUS_LABEL,
  addRetest,
  buildSet,
  conceptById,
  conceptStatus,
  dayKey,
  describeSet,
  loadProgress,
  loadSession,
  newSession,
  pickQuestion,
  questionById,
  recordAnswer,
  saveConceptProgress,
  saveSession,
  type Progress,
  type Question,
  type Session,
  type Status,
} from "../lib/rules-practice";
import { REMOTE_CHANGE_EVENT } from "../lib/user-sync";
import { Icon } from "./Icon";
import { Pip } from "./ManaCost";

const LETTERS = "ABCD";

const STATUS_TONE: Record<Status, string> = {
  new: "border-(--color-border) text-(--color-text-dim)",
  retest: "border-red-500/60 bg-red-500/15 text-red-200",
  due: "border-amber-500/60 bg-amber-500/15 text-amber-200",
  learning: "border-(--color-accent)/50 bg-(--color-accent)/10 text-(--color-accent-bright)",
  solid: "border-emerald-500/60 bg-emerald-500/15 text-emerald-200",
};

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

/** "1 retest, 2 reviews and 2 new" */
function setSummary(ids: string[], progress: Progress, today: string): string {
  const d = describeSet(ids, progress, today);
  const parts = [
    d.retest ? plural(d.retest, "retest") : "",
    d.review ? plural(d.review, "review") : "",
    d.fresh ? `${d.fresh} new` : "",
  ].filter(Boolean);
  return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}` : (parts[0] ?? "");
}

/**
 * Rules practice: a few game situations a day, built from cube cards. Miss one
 * and "Try one like it" asks another question on the same rule idea; the idea
 * also comes back first in the next set until it's answered right.
 */
export function RulesPractice() {
  const today = dayKey();
  const [progress, setProgress] = useState<Progress>(loadProgress);
  const [session, setSession] = useState<Session | null>(() => {
    const s = loadSession();
    return s && s.day === today ? s : null;
  });
  // The rule ideas list, or the set in progress.
  const [inSet, setInSet] = useState(() => !!session && session.i < session.queue.length);

  useEffect(() => saveSession(session), [session]);
  // Another device answered something: pick up its progress.
  useEffect(() => {
    const reload = () => setProgress(loadProgress());
    window.addEventListener(REMOTE_CHANGE_EVENT, reload);
    return () => window.removeEventListener(REMOTE_CHANGE_EVENT, reload);
  }, []);

  const start = (s: Session) => {
    setSession(s);
    setInSet(true);
    window.scrollTo(0, 0);
  };

  if (inSet && session) {
    return (
      <PracticeSet
        session={session}
        progress={progress}
        today={today}
        onChange={setSession}
        onAnswer={(q, correct) => {
          const entry = recordAnswer(progress[q.concept], q.id, correct, today, Date.now());
          setProgress(saveConceptProgress(q.concept, entry));
        }}
        onMore={() => {
          const queue = buildSet(progress, today, 5, new Set(session.queue));
          if (queue.length) start(newSession("more", queue, today));
        }}
        onExit={() => {
          setInSet(false);
          window.scrollTo(0, 0);
        }}
      />
    );
  }

  return (
    <PracticeHome
      progress={progress}
      session={session}
      today={today}
      onStart={(queue, kind) => start(newSession(kind, queue, today))}
      onResume={() => {
        setInSet(true);
        window.scrollTo(0, 0);
      }}
    />
  );
}

// ---------------------------------------------------------------- the rule ideas list

function PracticeHome({
  progress,
  session,
  today,
  onStart,
  onResume,
}: {
  progress: Progress;
  session: Session | null;
  today: string;
  onStart: (queue: string[], kind: Session["kind"]) => void;
  onResume: () => void;
}) {
  const daily = useMemo(() => buildSet(progress, today), [progress, today]);
  const unfinished = session && session.i < session.queue.length ? session : null;
  const finished = session && session.i >= session.queue.length ? session : null;
  const finishedScore = finished ? finished.queue.filter((id) => finished.picks[id] === questionById(id)?.a).length : 0;
  const [open, setOpen] = useState<string | null>(null);

  return (
    <div className="space-y-5">
      <section className="rounded-xl border border-(--color-border) bg-(--color-bg-elev) p-4">
        <h2 className="text-lg font-semibold text-(--color-text)">Rules practice</h2>
        {unfinished ? (
          <>
            <p className="mt-1 text-sm text-(--color-text-dim)">
              You're on question {unfinished.i + 1} of {unfinished.queue.length}.
            </p>
            <button
              type="button"
              onClick={onResume}
              className="mt-3 min-h-11 w-full rounded-lg bg-(--color-accent) px-4 font-medium text-(--color-accent-ink) hover:bg-(--color-accent-bright)"
            >
              Carry on
            </button>
          </>
        ) : finished ? (
          <>
            <p className="mt-1 text-sm text-(--color-text-dim)">
              Done for today: {finishedScore} of {finished.queue.length} right.
              {daily.length > 0 && ` Up next: ${setSummary(daily, progress, today)}.`}
            </p>
            {daily.length > 0 && (
              <button
                type="button"
                onClick={() => onStart(buildSet(progress, today, 5, new Set(finished.queue)), "more")}
                className="mt-3 min-h-11 w-full rounded-lg border border-(--color-accent)/60 px-4 font-medium text-(--color-accent-bright) hover:bg-(--color-accent)/10"
              >
                5 more
              </button>
            )}
          </>
        ) : (
          <>
            <p className="mt-1 text-sm text-(--color-text-dim)">
              {daily.length} questions from your cube's cards: {setSummary(daily, progress, today)}.
            </p>
            <button
              type="button"
              onClick={() => onStart(daily, "daily")}
              disabled={!daily.length}
              className="mt-3 min-h-11 w-full rounded-lg bg-(--color-accent) px-4 font-medium text-(--color-accent-ink) hover:bg-(--color-accent-bright) disabled:opacity-50"
            >
              Start today's {daily.length}
            </button>
          </>
        )}
        <p className="mt-3 text-xs text-(--color-text-dim)">
          Each question tests one rule idea. Miss one and you can try another on the same idea straight away; it also comes back
          first next time, until you get it right. Ideas you know come back less and less often.
        </p>
      </section>

      <section>
        <h3 className="mb-2 text-sm font-semibold text-(--color-text-dim)">Rule ideas</h3>
        <ul className="divide-y divide-(--color-border) overflow-hidden rounded-xl border border-(--color-border)">
          {CONCEPTS.map((c) => {
            const p = progress[c.id];
            const status = conceptStatus(p, today);
            const total = QUESTIONS.filter((q) => q.concept === c.id).length;
            const seen = p ? Object.keys(p.seen).length : 0;
            const expanded = open === c.id;
            return (
              <li key={c.id} className="bg-(--color-bg-elev)">
                <button
                  type="button"
                  onClick={() => setOpen(expanded ? null : c.id)}
                  aria-expanded={expanded}
                  className="flex min-h-12 w-full items-center gap-3 px-3 py-2 text-left hover:bg-white/5"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm text-(--color-text)">{c.name}</span>
                    <span className="block text-xs text-(--color-text-dim)">
                      {seen} of {total} questions done
                    </span>
                  </span>
                  <span className={"shrink-0 rounded-full border px-2 py-0.5 text-xs " + STATUS_TONE[status]}>{STATUS_LABEL[status]}</span>
                  <Icon name="chevron" className={"h-4 w-4 shrink-0 text-(--color-text-dim) transition-transform " + (expanded ? "rotate-90" : "")} />
                </button>
                {expanded && (
                  <div className="space-y-3 px-3 pb-3">
                    {p ? (
                      <p className="text-sm text-(--color-text-dim)">{c.lesson}</p>
                    ) : (
                      <p className="text-sm text-(--color-text-dim)">Not tried yet. The idea is explained after your first answer.</p>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const queue: string[] = [];
                        for (let q = pickQuestion(c.id, progress); q && queue.length < 3; q = pickQuestion(c.id, progress, new Set(queue))) {
                          queue.push(q.id);
                        }
                        onStart(queue, "topic");
                      }}
                      className="min-h-10 rounded-lg border border-(--color-border) px-3 text-sm text-(--color-text) hover:bg-white/5"
                    >
                      Practice this idea
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        <p className="mt-3 text-xs text-(--color-text-dim)">
          {QUESTIONS.length} questions, each checked against the {CHECKED_AGAINST}.
        </p>
      </section>
    </div>
  );
}

// ---------------------------------------------------------------- a set of questions

function PracticeSet({
  session,
  progress,
  today,
  onChange,
  onAnswer,
  onMore,
  onExit,
}: {
  session: Session;
  progress: Progress;
  today: string;
  onChange: (s: Session) => void;
  onAnswer: (q: Question, correct: boolean) => void;
  onMore: () => void;
  onExit: () => void;
}) {
  const { queue, i } = session;
  const done = i >= queue.length;
  const go = (next: Session) => {
    onChange(next);
    window.scrollTo(0, 0);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={onExit}
          className="-ml-2 flex min-h-10 items-center gap-1 rounded-lg px-2 text-sm text-(--color-text-dim) hover:bg-white/5 hover:text-(--color-text)"
        >
          <Icon name="back" className="h-4 w-4" />
          Rule ideas
        </button>
        <span className="ml-auto text-sm text-(--color-text-dim) tabular-nums">{done ? "Done" : `${i + 1} of ${queue.length}`}</span>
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
        <SetResults session={session} progress={progress} today={today} onChange={go} onMore={onMore} onExit={onExit} />
      ) : (
        <QuestionView
          key={queue[i]}
          q={questionById(queue[i])!}
          session={session}
          progress={progress}
          onPick={(q, k) => {
            if (session.picks[q.id] !== undefined) return;
            onAnswer(q, k === q.a);
            onChange({ ...session, picks: { ...session.picks, [q.id]: k } });
          }}
          onNext={() => go({ ...session, i: i + 1 })}
          onTryLike={(q) => {
            const next = addRetest(session, q.id, progress);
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
  onPick,
  onNext,
  onTryLike,
}: {
  q: Question;
  session: Session;
  progress: Progress;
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
  const likeAvailable = !right && !likeQueued && !!pickQuestion(q.concept, progress, new Set([...session.queue, q.id]));
  const shownLetter = (k: number) => LETTERS[order.indexOf(k)];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2 text-xs">
        <span className="rounded-full bg-(--color-accent)/15 px-2.5 py-1 font-medium text-(--color-accent-bright)">{concept?.name}</span>
        <span className="rounded-full border border-(--color-border) px-2.5 py-1 text-(--color-text-dim)">{q.level}</span>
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
  today,
  onChange,
  onMore,
  onExit,
}: {
  session: Session;
  progress: Progress;
  today: string;
  onChange: (s: Session) => void;
  onMore: () => void;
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
  const stillMissed = [...lastByConcept.values()].filter((r) => !r.right);
  const more = buildSet(progress, today, 5, new Set(session.queue));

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
            {stillMissed.length === 1 ? "This idea comes back" : "These ideas come back"} first next time. Or try one like it now:
          </p>
          {stillMissed.map((r) => {
            const canTry = !!pickQuestion(r.q.concept, progress, new Set(session.queue));
            return (
              <button
                key={r.q.concept}
                type="button"
                disabled={!canTry}
                onClick={() => {
                  const next = addRetest(session, r.q.id, progress);
                  onChange({ ...next, i: next.queue.indexOf(r.q.id) + 1 });
                }}
                className="flex min-h-11 w-full items-center gap-2 rounded-lg border border-(--color-border) bg-(--color-bg-elev) px-3 text-left text-sm text-(--color-text) hover:bg-white/5 disabled:opacity-50"
              >
                <span className="flex-1">{conceptById(r.q.concept)?.name}</span>
                <span className="shrink-0 text-xs text-(--color-accent-bright)">{canTry ? "Try one like it" : "No other question yet"}</span>
              </button>
            );
          })}
        </section>
      )}

      <div className="flex flex-wrap gap-2">
        {more.length > 0 && (
          <button
            type="button"
            onClick={onMore}
            className="min-h-12 flex-1 rounded-xl bg-(--color-accent) px-4 font-semibold text-(--color-accent-ink) hover:bg-(--color-accent-bright)"
          >
            {more.length} more
          </button>
        )}
        <button
          type="button"
          onClick={onExit}
          className="min-h-12 flex-1 rounded-xl border border-(--color-border) px-4 font-semibold text-(--color-text-dim) hover:bg-white/5"
        >
          Rule ideas
        </button>
      </div>
    </div>
  );
}
