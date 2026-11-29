import { Fragment, Suspense, lazy, useEffect, useRef, useState } from "react";
// Latin digits only: Nunito Black for the big numbers.
import "@fontsource/nunito/latin-900.css";
import { DUNGEONS, INITIATIVE_TEXT, dungeonOf, isLastRoom, mapLinks, roomsAhead, type DungeonKey, type MapLink } from "../lib/dungeons";
import {
  type CounterKey,
  type Timer,
  MARKERS,
  addCounter,
  addEmblem,
  changeCmdr,
  counterLabel,
  formatClock,
  pauseTimer,
  playerName,
  resetTimer,
  changeCounter,
  changeLife,
  colorHex,
  colorInk,
  completeDungeon,
  enterRoom,
  giveMarker,
  lifeAfter,
  newGame,
  parseGame,
  removeCounter,
  removeEmblem,
  rollDice,
  setBlessing,
  setCmdrTracking,
  setCustom,
  setName,
  setOut,
  setPartners,
  setStory,
  setTimerLimit,
  startTimer,
  timerElapsed,
  setColor,
  setCounterIcon,
  setDayNight,
  temptRing,
  undo,
  type DayNight,
  type Entry,
  type Game,
  type Player,
} from "../lib/life";
import { RING_ABILITIES, emblemArtist, emblemText, searchEmblems } from "../lib/emblems";
import { Icon, type IconName } from "./Icon";
import { LifePanel, Turned, type Corner, type Turn } from "./LifePanel";
import { Sheet } from "./Sheet";
import { useBackToClose } from "../lib/use-back-to-close";
import { startQuestionAbout } from "../lib/judge";
import { COIN_HEAD, COIN_TAIL } from "../lib/coin-art";
import { loadSettings, saveSettings, type LifeSettings } from "../lib/life-settings";
import { LifeHome, LifeSettingsPage, NewGameForm } from "./LifeHome";
import { LifeTour } from "./LifeTour";

// The rules judge, opened over the counter from the tray (loaded only when first opened).
const Judge = lazy(() => import("./Judge").then((m) => ({ default: m.Judge })));
// Card search by name, for everyone, opened the same way.
const CardSearch = lazy(() => import("./CardSearch").then((m) => ({ default: m.CardSearch })));

/**
 * Full-screen life counter for 2-6 players around one phone. Left half of a
 * seat loses life, right half gains it, holding steps by 10, tapping the total
 * types one. The round button in the middle slides open the table tools: exit,
 * undo, history, new game, the monarch and the initiative (tap, then tap who
 * takes it), who goes first, and a die. Taking the initiative ventures into
 * Undercity on the dungeon map, where each room says what it does.
 * The game is kept on this device, and the screen stays awake while it's open.
 * It opens on a home screen (resume, new game, settings), which the tray's
 * Home button comes back to.
 */

const KEY = "booster-tutor-life-v2";
const OLD_KEY = "booster-tutor-life-v1";

function load(): Game {
  try {
    const g = parseGame(JSON.parse(localStorage.getItem(KEY) ?? "null")) ?? parseGame(JSON.parse(localStorage.getItem(OLD_KEY) ?? "null"));
    if (g) return g;
  } catch {
    // Fall through to a fresh game.
  }
  return newGame(2, 20);
}

function useWakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let live = true;
    const grab = async () => {
      if (document.visibilityState !== "visible" || !("wakeLock" in navigator)) return;
      try {
        lock = await navigator.wakeLock.request("screen");
        if (!live) void lock.release();
      } catch {
        // Battery saver or no permission: the counter still works.
      }
    };
    void grab();
    // The browser drops the lock when the tab is hidden; take it back on return.
    document.addEventListener("visibilitychange", grab);
    return () => {
      live = false;
      document.removeEventListener("visibilitychange", grab);
      void lock?.release();
    };
  }, []);
}

/**
 * In a browser tab: true full screen (hides the phone's status and navigation
 * bars) while the counter is open, locked to portrait so it doesn't flip when
 * the phone lies flat. The installed app is full screen anyway. Browsers only allow it right after a tap: opening Life counts; after a
 * reload, or if someone swiped the bars back, the next tap does it. iPhones
 * don't support it in the browser, so there the counter just fills the page.
 */
function useFullscreen() {
  useEffect(() => {
    const el = document.documentElement;
    // The installed app already runs full screen (manifest display: fullscreen). Asking again
    // would only bring up Chrome's "to exit full screen" banner, so only do it in a browser tab.
    // Inside LifeTutor's phone frame (an iframe) the frame is the point, so not there either.
    if (!el.requestFullscreen || !window.matchMedia("(display-mode: browser)").matches || window.self !== window.top) return;
    const orientation = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
    const enter = () => {
      if (document.fullscreenElement) return;
      el.requestFullscreen({ navigationUI: "hide" })
        .then(() => orientation?.lock?.("portrait").catch(() => {}))
        .catch(() => {
          // Not allowed without a tap yet: the next tap tries again.
        });
    };
    enter();
    document.addEventListener("pointerup", enter);
    return () => {
      document.removeEventListener("pointerup", enter);
      orientation?.unlock?.();
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    };
  }, []);
}

function useWide() {
  const [wide, setWide] = useState(() => window.matchMedia("(min-width: 768px)").matches);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    const on = () => setWide(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return wide;
}

/**
 * Which corner of each seat gets the dungeons door while the tray is open.
 * The tray bar runs across the middle of the screen, so a seat touching it
 * puts the door in a corner on its far side. Which side that is, from the
 * player's view, depends on which way the seat is turned. The bottom right
 * is always the ⋯ menu.
 */
function doorCorners(seats: { i: number; turn: Turn; span: boolean }[], cols: number, rows: number): Record<number, Corner> {
  const out: Record<number, Corner> = {};
  let row = 0;
  let inRow = 0;
  for (const s of seats) {
    // Where the bar is from this seat on screen: below it, above it, or across its middle.
    const bar = (row + 1) / rows <= 0.5 ? "down" : row / rows >= 0.5 ? "up" : null;
    // The same direction from the player's side of the table.
    const side =
      bar === null
        ? null
        : s.turn === 0
          ? bar === "up" ? "top" : "bottom"
          : s.turn === 180
            ? bar === "up" ? "bottom" : "top"
            : s.turn === 90
              ? bar === "up" ? "left" : "right"
              : bar === "up" ? "right" : "left";
    out[s.i] = side === "top" ? "bl" : side === "left" ? "tr" : "tl";
    if (s.span || ++inRow === cols) {
      row++;
      inRow = 0;
    }
  }
  return out;
}

/**
 * Seats with the middle button at the middle of their top edge, from the player's side, so their
 * contents start below it: an upright or upside-down seat across the whole width whose edge is on
 * the screen's middle line (2 players, the far seat with 3), or a sideways seat in the middle row of
 * an odd number of rows (5 and 6 players), whose inner edge is its top.
 */
function buttonOnTop(seats: { i: number; turn: Turn; span: boolean }[], cols: number, rows: number): Record<number, boolean> {
  const out: Record<number, boolean> = {};
  let row = 0;
  let inRow = 0;
  for (const s of seats) {
    const across = s.span || cols === 1;
    const below = (row + 1) / rows === 0.5; // this seat's bottom edge (on screen) is the middle line
    const above = row / rows === 0.5;
    const middleRow = rows % 2 === 1 && row === (rows - 1) / 2;
    out[s.i] =
      (across && ((below && s.turn === 180) || (above && s.turn === 0))) || (middleRow && cols === 2 && (s.turn === 90 || s.turn === 270));
    if (s.span || ++inRow === cols) {
      row++;
      inRow = 0;
    }
  }
  return out;
}

/** Judge or card search: full screen over the counter; closing it (✕ or the phone's Back) comes straight back to the game. */
function ToolScreen({ icon, title, what, onClose, children }: { icon: IconName; title: string; what: string; onClose: () => void; children: React.ReactNode }) {
  useBackToClose(onClose);
  return (
    <div className="absolute inset-0 z-50 flex flex-col bg-(--color-bg) text-(--color-text)" style={{ paddingTop: "env(safe-area-inset-top)" }}>
      <div className="flex h-14 shrink-0 items-center gap-2 border-b border-(--color-border) px-4">
        <Icon name={icon} className="h-5 w-5 text-(--color-text-dim)" />
        <span className="flex-1 text-lg font-semibold">{title}</span>
        <button type="button" onClick={onClose} aria-label={`Close ${what}`} className="rounded-full p-1.5 text-(--color-text-dim) hover:bg-(--color-text)/10">
          <Icon name="close" className="h-6 w-6" />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-4">
        <Suspense fallback={<p className="text-sm text-(--color-text-dim)">Loading {what}…</p>}>{children}</Suspense>
      </div>
    </div>
  );
}


/**
 * Where each seat goes. On a phone: with 2 players, the opponent faces you
 * from the far end; with more, players sit along both long sides (an odd one
 * out takes the far end). On a laptop they all sit upright.
 */
function seating(count: number, wide: boolean): { i: number; turn: Turn; span: boolean }[] {
  const all = Array.from({ length: count }, (_, i) => i);
  if (wide) return all.map((i) => ({ i, turn: 0, span: false }));
  if (count === 2) return [{ i: 1, turn: 180, span: false }, { i: 0, turn: 0, span: false }];
  const out: { i: number; turn: Turn; span: boolean }[] = [];
  let rest = all;
  if (count % 2 === 1) {
    out.push({ i: 0, turn: 180, span: true });
    rest = all.slice(1);
  }
  rest.forEach((i, k) => out.push({ i, turn: k % 2 === 0 ? 90 : 270, span: false }));
  return out;
}

type SheetKind =
  | { kind: "history" }
  | { kind: "new" }
  | { kind: "judge" }
  | { kind: "judgeLocked" }
  | { kind: "cards" }
  | { kind: "daynight" }
  | { kind: "timer" }
  | { kind: "dungeon"; p: number }
  | { kind: "ring"; p: number }
  | { kind: "emblems"; p: number };

const DICE = [4, 6, 8, 10, 12, 20];

/** A roll on the table: what was rolled, what it shows now (it tumbles first), and a key to restart the animation. */
interface Roll {
  what: number | "coin";
  /** Where it landed. */
  final: string;
  /** What it shows right now (other dice flick through faces as they tumble). */
  shown: string;
  rolling: boolean;
  id: number;
  /** Coin: how far it spins (ends on the side it landed on). */
  ry: number;
  /** Dice: seeds the tumble, so the copy facing each side moves the same way. */
  seed: number;
}

export function LifeCounter({
  title = "Life",
  onExit,
  canJudge = false,
  welcome,
  judgeAccess,
  appearance,
  cardDbSettings,
  banner,
  judgeSignedInAs,
  onJudgeAccessLost,
}: {
  /** The home screen's heading. */
  title?: string;
  /** Back to the app around the counter (from the home screen); none in the table app. */
  onExit?: () => void;
  canJudge?: boolean;
  /**
   * Something above everything on the home screen (LifeTutor's first-visit welcome). A function
   * gets `startTour`, so the welcome can offer "Show me around".
   */
  welcome?: React.ReactNode | ((startTour: () => void) => React.ReactNode);
  /**
   * The foot of Settings (LifeTutor: signing in for the judge). With this and no
   * judge, the tray still shows the judge, locked, pointing at Settings.
   */
  judgeAccess?: React.ReactNode;
  /** The first section of Settings (LifeTutor: light or dark). */
  appearance?: React.ReactNode;
  /** A Settings section above the judge's (LifeTutor: the offline card database). */
  cardDbSettings?: React.ReactNode;
  /** Under the top bar on the home screen and Settings, never over a game (LifeTutor: "A new version is ready"). */
  banner?: React.ReactNode;
  /** LifeTutor: who this phone is signed in as, when the invite doesn't include the judge (the locked box says so). */
  judgeSignedInAs?: string;
  /** LifeTutor: the judge found this phone signed out (401) or without the judge any more (403). */
  onJudgeAccessLost?: (status: 401 | 403) => void;
}) {
  const [game, setGame] = useState<Game>(load);
  const [screen, setScreen] = useState<"home" | "settings" | "game">("home");
  // "Show me around" (LifeTour): walks over the table as it is; it only looks, so the game is untouched.
  const [touring, setTouring] = useState(false);
  const [settings, setSettings] = useState<LifeSettings>(loadSettings);
  const show = settings.show;
  const [sheet, setSheet] = useState<SheetKind | null>(null);
  const [barOpen, setBarOpen] = useState(false);
  const [giving, setGiving] = useState<"monarch" | null>(null);
  // The round timer: a tick a second while it runs, and one buzz when a countdown hits zero.
  // Only read while the clock runs (a paused clock is just its stored time), so render stays pure.
  const [now, setNow] = useState(0);
  const timerRunning = !!game.timer?.running;
  useEffect(() => {
    if (!timerRunning) return;
    const tick = () => setNow(Date.now());
    const first = window.setTimeout(tick, 0);
    const id = window.setInterval(tick, 1000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
    };
  }, [timerRunning]);
  const timerElapsedNow = timerRunning ? timerElapsed(game.timer, now) : (game.timer?.elapsed ?? 0);
  const timeLeft = game.timer?.limit ? game.timer.limit - timerElapsedNow : undefined;
  const timeUp = timeLeft !== undefined && timeLeft <= 0;
  const timerShown = timerRunning || timerElapsedNow > 0;
  const clockText = formatClock(timeLeft ?? timerElapsedNow);
  const buzzed = useRef(false);
  useEffect(() => {
    if (!timeUp) {
      buzzed.current = false;
      return;
    }
    if (buzzed.current || !timerRunning) return;
    buzzed.current = true;
    try {
      navigator.vibrate?.([200, 100, 200, 100, 400]);
    } catch {
      // No vibration motor: the clock turns red anyway.
    }
  }, [timeUp, timerRunning]);
  const [spin, setSpin] = useState<number | null>(null);
  const [first, setFirst] = useState<number | null>(null);
  // The tray shows the dice instead of the tools; the latest roll.
  const [diceTray, setDiceTray] = useState(false);
  const [roll, setRoll] = useState<Roll | null>(null);
  const rollTimer = useRef<number | undefined>(undefined);
  const timers = useRef<number[]>([]);
  const wide = useWide();
  useWakeLock();
  useFullscreen();

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(game));
      localStorage.removeItem(OLD_KEY);
    } catch {
      // Blocked storage: the game still works until the page closes.
    }
  }, [game]);
  useEffect(() => saveSettings(settings), [settings]);
  useEffect(
    () => () => {
      timers.current.forEach((t) => window.clearTimeout(t));
      window.clearInterval(rollTimer.current);
    },
    [],
  );
  // The page underneath mustn't scroll while the counter covers it.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  const n = game.players.length;
  const seats = seating(n, wide);
  const cols = wide ? (n === 2 || n === 4 ? 2 : 3) : n === 2 ? 1 : 2;
  const rows = wide ? Math.ceil(n / cols) : n === 2 ? 2 : Math.ceil(n / 2);
  const doors = doorCorners(seats, cols, rows);
  const nearButton = buttonOnTop(seats, cols, rows);
  // With 5-6 players the open tools cover the middle row's two sideways cards, so their dungeons doors
  // go beside the X instead, each on its player's side and turned to face them.
  const sideDoors = seats.filter((s) => nearButton[s.i] && (s.turn === 90 || s.turn === 270));
  const trayDoor = (turn: Turn) => {
    const s = sideDoors.find((x) => x.turn === turn);
    if (!s || diceTray) return null;
    const p = game.players[s.i];
    if (!(show.dungeons || p.dungeon || p.completed)) return null;
    return (
      <button
        type="button"
        onClick={() => {
          setBarOpen(false);
          setSheet({ kind: "dungeon", p: s.i });
        }}
        aria-label={`${playerName(game, s.i)}: dungeons and the initiative`}
        className="flex flex-col items-center rounded-2xl px-3 py-2 shadow-[0_0_0_2px_currentColor]"
        style={{ background: colorHex(p.color), color: colorInk(p.color), transform: `rotate(${turn}deg)` }}
      >
        <Icon name="door" className="h-7 w-7" />
        <span className="text-xs font-semibold">Dungeons</span>
      </button>
    );
  };

  /**
   * Flicker around the table, slowing down, then land on someone: the seat
   * the flicker reaches next, so the pick never jumps. Everyone else dims and
   * the winner gets a breathing frame and a banner facing them, with a buzz
   * on phones that can. It clears on the first life change, or after 8 s.
   */
  const whoGoesFirst = () => {
    setBarOpen(false);
    timers.current.forEach((t) => window.clearTimeout(t));
    setFirst(null);
    const buzz = (ms: number | number[]) => {
      try {
        navigator.vibrate?.(ms);
      } catch {
        // No vibration motor or not allowed: the screen still shows it.
      }
    };
    let at = Math.floor(Math.random() * n);
    // Random start and length, so the landing seat is random too.
    const ticks = 12 + Math.floor(Math.random() * n);
    timers.current = Array.from({ length: ticks }, (_, k) =>
      window.setTimeout(() => {
        at = (at + 1) % n;
        if (k < ticks - 1) {
          setSpin(at);
          buzz(8);
        } else {
          setSpin(null);
          setFirst(at);
          buzz([60, 60, 120]);
        }
      }, 70 + k * k * 4),
    );
    timers.current.push(window.setTimeout(() => setFirst(null), 70 + ticks * ticks * 4 + 8000));
  };

  /** Roll a die (or flip the coin): it tumbles through faces for a moment, then lands. */
  const rollIt = (what: number | "coin") => {
    window.clearInterval(rollTimer.current);
    const { final, ry, seed } = decideRoll(what);
    let left = 12; // 1.2 s, then the result label shows
    setRoll((r) => ({ what, final, shown: final, rolling: true, id: (r?.id ?? 0) + 1, ry, seed }));
    rollTimer.current = window.setInterval(() => {
      left -= 1;
      if (left <= 0) {
        window.clearInterval(rollTimer.current);
        setRoll((r) => r && { ...r, rolling: false });
      }
    }, 100);
  };

  const backToTools = () => {
    setDiceTray(false);
    setRoll(null);
    window.clearInterval(rollTimer.current);
  };

  const closeTray = () => {
    setBarOpen(false);
    setDiceTray(false);
    setRoll(null);
    window.clearInterval(rollTimer.current);
  };

  // No closeTray() here: it touches the dice timer, and the home screen hands this out while rendering.
  const startTour = () => {
    setSheet(null);
    setGiving(null);
    setBarOpen(false);
    setDiceTray(false);
    setScreen("game");
    setTouring(true);
  };

  /** Someone was picked to become the monarch. */
  const pick = (i: number) => {
    setGiving(null);
    setGame((g) => giveMarker(g, i, "monarch"));
  };

  if (screen === "settings") {
    return (
      <div className="fixed inset-0 z-[60] bg-(--color-bg)">
        <LifeSettingsPage settings={settings} onSettings={setSettings} onBack={() => setScreen("home")} appearance={appearance} banner={banner} onTour={startTour} more={
            <>
              {cardDbSettings}
              {judgeAccess}
            </>
          } />
      </div>
    );
  }

  if (screen === "home") {
    return (
      <div className="fixed inset-0 z-[60] bg-(--color-bg)">
        <LifeHome
          title={title}
          game={game}
          settings={settings}
          onSettings={setSettings}
          onResume={() => setScreen("game")}
          onStart={(count, start) => {
            setGame((g) => newGame(count, start, g));
            setFirst(null);
            setScreen("game");
          }}
          onOpenSettings={() => setScreen("settings")}
          onExit={onExit}
          welcome={typeof welcome === "function" ? welcome(startTour) : welcome}
          banner={banner}
        />
      </div>
    );
  }

  return (
    // The table sits below the camera cutout, so every seat is the same height and the middle button is
    // in the middle of them; the top seats then reach up behind the cutout on their own (LifePanel topEdge).
    <div
      data-life-table
      className="fixed inset-0 z-[60] flex flex-col bg-(--color-table) p-1.5 select-none"
      style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "max(env(safe-area-inset-bottom), 0.375rem)" }}
    >
      <div className="relative min-h-0 flex-1">
        <div
          className="grid h-full gap-1.5"
          style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))` }}
        >
          {seats.map(({ i, turn, span }, k) => (
            <div key={i} data-life-seat={i} className="min-h-0" style={span ? { gridColumn: "1 / -1" } : undefined}>
              <LifePanel
                index={i}
                name={playerName(game, i)}
                player={game.players[i]}
                turn={turn}
                topEdge={seats[0].span ? k === 0 : k < cols}
                buttonOnTop={nearButton[i]}
                doorInTray={sideDoors.some((s) => s.i === i)}
                markers={game.markers}
                icons={game.icons}
                custom={game.custom}
                others={game.players.flatMap((o, j) => (j === i ? [] : [{ index: j, name: playerName(game, j), color: o.color, partners: o.partners, out: o.out }]))}
                highlight={first === i ? "first" : spin === i ? "spin" : first !== null ? "out" : spin !== null ? "waiting" : null}
                trayOpen={barOpen && !diceTray}
                show={show}
                counters={settings.cardCounters}
                doorCorner={doors[i]}
                picking={giving && !game.players[i].out ? "Becomes the monarch" : null}
                onPick={() => pick(i)}
                onLife={(by) => {
                  setFirst(null);
                  setGame((g) => changeLife(g, i, by));
                }}
                onCounter={(key, by) => setGame((g) => changeCounter(g, i, key, by))}
                onAddCounter={(key) => setGame((g) => addCounter(g, i, key))}
                onRemoveCounter={(key) => setGame((g) => removeCounter(g, i, key))}
                onOfferCounter={(key) => setSettings((s) => ({ ...s, cardCounters: { ...s.cardCounters, [key]: true } }))}
                onCounterIcon={(key, icon) => setGame((g) => setCounterIcon(g, key, icon))}
                onCustom={(key, def) => setGame((g) => setCustom(g, key, def))}
                onMenu={closeTray}
                onCmdr={(from, by, second) => setGame((g) => changeCmdr(g, i, from, by, Date.now(), false, second))}
                onCmdrTracking={(on) => setGame((g) => setCmdrTracking(g, i, on))}
                onDungeon={() => {
                  setBarOpen(false);
                  setSheet({ kind: "dungeon", p: i });
                }}
                onColor={(c) => setGame((g) => setColor(g, i, c))}
                onRing={() => (closeTray(), setSheet({ kind: "ring", p: i }))}
                onEmblems={() => (closeTray(), setSheet({ kind: "emblems", p: i }))}
                onBlessing={(on) => setGame((g) => setBlessing(g, i, on))}
                onStory={(on) => setGame((g) => setStory(g, i, on))}
                onOut={(on) => setGame((g) => setOut(g, i, on))}
                onName={(name) => setGame((g) => setName(g, i, name))}
                onPartners={(on) => setGame((g) => setPartners(g, i, on))}
                // 1v1: the crown just switches sides. More players: pick who gets it.
                onPassMonarch={() => {
                  if (n === 2) setGame((g) => giveMarker(g, i === 0 ? 1 : 0, "monarch"));
                  else {
                    closeTray();
                    setGiving("monarch");
                  }
                }}
              />
            </div>
          ))}
        </div>

        {/* With the tools open the table greys out behind them (each seat's dungeons door stays lit, z-26 in
            LifePanel); a tap on the grey puts them away. Ari 2026-11-29: the tools were too small squeezed
            into a bar that left the cards showing, so they get the middle of the table instead. */}
        {barOpen && !giving && (
          <div
            aria-hidden="true"
            onClick={closeTray}
            className="fixed inset-0 z-[25] bg-black/65"
            style={{ animation: "bt-fade-in 150ms ease-out" }}
          />
        )}

        {/* The middle button, which opens into the tools (or the dice) around it. */}
        <div className="pointer-events-none absolute inset-0 z-30 flex flex-col items-center justify-center gap-2">
          {roll && <RollResult roll={roll} flipped onClear={() => setRoll(null)} />}
          {giving ? (
            <button
              type="button"
              onClick={() => setGiving(null)}
              className="pointer-events-auto rounded-full border-4 border-(--color-table) bg-white px-5 py-3 text-sm font-semibold text-black shadow-[0_2px_10px_rgba(0,0,0,0.22)]"
            >
              Cancel
            </button>
          ) : barOpen ? (
            // Two rows of tools with the button between them, so it stays exactly where it was. Rows keep
            // their height when one holds fewer tools, which keeps the button in the middle.
            <div
              className="pointer-events-auto flex w-full max-w-[26rem] flex-col gap-2 rounded-3xl border-4 border-(--color-table) bg-(--color-tray) p-3 shadow-[0_4px_24px_rgba(0,0,0,0.45)]"
              style={{ animation: "bt-tray-in 160ms ease-out" }}
            >
              <div className={TRAY_ROW}>
                {diceTray ? (
                  DICE.slice(0, 4).map((d) => <DieButton key={d} label={`d${d}`} onClick={() => rollIt(d)} />)
                ) : (
                  <>
                    <Tool icon="exit" label="Home" hint="Home: resume, new game, settings" onClick={() => (closeTray(), setScreen("home"))} />
                    <Tool icon="history" label="History" onClick={() => setSheet({ kind: "history" })} />
                    <Tool icon="refresh" label="New" hint="New game" onClick={() => setSheet({ kind: "new" })} />
                    <Tool icon="flag" label="Chooser" hint="Choose who goes first" onClick={whoGoesFirst} />
                    <Tool icon="dice" label="Dice" onClick={() => setDiceTray(true)} />
                  </>
                )}
              </div>
              {/* Taller when it holds the sideways doors (turned, they stand ~70px). */}
              <div className={"grid grid-cols-[1fr_auto_1fr] items-center " + (sideDoors.length && !diceTray ? "h-[4.75rem]" : "")}>
                <div className="flex justify-center">{trayDoor(90)}</div>
                <MiddleButton open dice={diceTray} onClick={closeTray} />
                <div className="flex justify-center">{trayDoor(270)}</div>
              </div>
              <div className={TRAY_ROW}>
                {diceTray ? (
                  <>
                    {DICE.slice(4).map((d) => (
                      <DieButton key={d} label={`d${d}`} onClick={() => rollIt(d)} />
                    ))}
                    <DieButton label="Coin" coin onClick={() => rollIt("coin")} />
                    {/* Back to the tools (the X closes the whole tray). */}
                    <Tool icon="back" label="Back" onClick={backToTools} />
                  </>
                ) : (
                  <>
                    {/* Hidden trackers keep their button while they're in play, so they can be put away. */}
                    {(show.dayNight || game.dayNight) && (
                      <Tool
                        icon={game.dayNight === "night" ? "moon" : "sun"}
                        label={game.dayNight === "night" ? "Night" : game.dayNight === "day" ? "Day" : "Day/night"}
                        hint="Day and night"
                        tint={game.dayNight ? DAY_NIGHT_TINT[game.dayNight] : undefined}
                        onClick={() => setSheet({ kind: "daynight" })}
                      />
                    )}
                    {show.monarch && <Tool icon="crown" label="Monarch" tint="var(--color-gold)" onClick={() => (setBarOpen(false), setGiving("monarch"))} />}
                    {(show.timer || game.timer?.running) && (
                      <Tool icon="clock" label={timerShown ? clockText : "Timer"} hint="Round timer" tint={timeUp ? "#fca5a5" : undefined} onClick={() => setSheet({ kind: "timer" })} />
                    )}
                    {canJudge ? (
                      <Tool icon="scales" label="Judge" onClick={() => setSheet({ kind: "judge" })} />
                    ) : (
                      judgeAccess && (
                        <Tool
                          icon="scales"
                          label="Judge"
                          hint={judgeSignedInAs ? "Judge (not in your invite)" : "Judge (needs an invite)"}
                          onClick={() => setSheet({ kind: "judgeLocked" })}
                        />
                      )
                    )}
                    <Tool icon="cardBack" label="Cards" onClick={() => setSheet({ kind: "cards" })} />
                  </>
                )}
              </div>
            </div>
          ) : (
            <div className="relative">
              <div className="pointer-events-auto rounded-full border-4 border-(--color-table) bg-(--color-tray) shadow-[0_2px_10px_rgba(0,0,0,0.22)]">
                <MiddleButton open={false} dice={false} onClick={() => setBarOpen(true)} />
              </div>
              {/* The clock hangs under the middle button while it runs (or a countdown is set), for the whole table. */}
              {timerShown && (
                <button
                  type="button"
                  onClick={() => setSheet({ kind: "timer" })}
                  aria-label={`Round timer: ${clockText}`}
                  className="pointer-events-auto absolute top-full left-1/2 mt-0.5 -translate-x-1/2 rounded-full border-2 border-(--color-table) bg-(--color-tray) px-2 py-0.5 font-life text-xs font-black text-(--color-tray-ink) tabular-nums"
                  style={timeUp ? { color: "#fca5a5" } : undefined}
                >
                  {clockText}
                </button>
              )}
              {/* Day or night shows on the middle button too, so the whole table sees it with the tray shut. */}
              {game.dayNight && (
                <span
                  className="absolute top-0 flex h-6 w-6 -translate-y-1 items-center justify-center rounded-full border-2 border-(--color-table) bg-(--color-tray)"
                  style={{ left: "calc(50% + 1.1rem)", color: DAY_NIGHT_TINT[game.dayNight] }}
                  aria-label={game.dayNight === "day" ? "It's day" : "It's night"}
                >
                  <Icon name={game.dayNight === "day" ? "sun" : "moon"} className="h-3.5 w-3.5" />
                </span>
              )}
            </div>
          )}
          {roll && <RollResult roll={roll} onClear={() => setRoll(null)} />}
        </div>
      </div>

      {sheet?.kind === "history" && <HistorySheet game={game} onUndo={() => setGame(undo)} onClose={() => setSheet(null)} />}
      {sheet?.kind === "judge" && (
        <ToolScreen icon="scales" title="Judge" what="the judge" onClose={() => setSheet(null)}>
          <Judge
            embedded
            onAccessLost={onJudgeAccessLost}
            accessLostMessage={
              onJudgeAccessLost
                ? (status) =>
                    status === 401
                      ? "This phone has been signed out of the judge. Ask Ari for a new LifeTutor link, then sign in under Settings."
                      : "Your invite doesn't include the judge any more. Ask Ari if you'd like it back."
                : undefined
            }
          />
        </ToolScreen>
      )}
      {sheet?.kind === "judgeLocked" && (
        <JudgeLockedBox
          signedInAs={judgeSignedInAs}
          onInvite={() => {
            setSheet(null);
            closeTray();
            setScreen("settings");
          }}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet?.kind === "cards" && (
        <ToolScreen icon="cardBack" title="Look up a card" what="card search" onClose={() => setSheet(null)}>
          <CardSearch
            // A card's "Ask the judge" opens the judge here, about that card, without leaving the game.
            onAskJudge={
              canJudge
                ? (name) => {
                    startQuestionAbout(name);
                    setSheet({ kind: "judge" });
                  }
                : undefined
            }
          />
        </ToolScreen>
      )}
      {sheet?.kind === "dungeon" && (
        <DungeonTracker
          game={game}
          p={sheet.p}
          turn={seats.find((x) => x.i === sheet.p)?.turn ?? 0}
          name={playerName(game, sheet.p)}
          // Venturing into Undercity is how the initiative works, so it takes the initiative too.
          onEnter={(key, room) => {
            const who = sheet.p;
            setGame((g) => enterRoom(g, who, key, room, Date.now(), key === "undercity"));
            // Picking the room is the whole move: back to the game.
            setSheet(null);
          }}
          onComplete={() => setGame((g) => completeDungeon(g, sheet.p))}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet?.kind === "daynight" && (
        <DayNightSheet state={game.dayNight} onSet={(to) => setGame((g) => setDayNight(g, to))} onClose={() => setSheet(null)} />
      )}
      {sheet?.kind === "timer" && (
        <TimerSheet
          timer={game.timer}
          now={now}
          onStart={() => setGame((g) => startTimer(g))}
          onPause={() => setGame((g) => pauseTimer(g))}
          onReset={() => setGame((g) => resetTimer(g))}
          onLimit={(ms) => setGame((g) => setTimerLimit(g, ms))}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet?.kind === "ring" && (
        <RingScreen
          player={game.players[sheet.p]}
          turn={seats.find((x) => x.i === sheet.p)?.turn ?? 0}
          name={playerName(game, sheet.p)}
          onTempt={() => setGame((g) => temptRing(g, sheet.p))}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet?.kind === "emblems" && (
        <EmblemScreen
          player={game.players[sheet.p]}
          turn={seats.find((x) => x.i === sheet.p)?.turn ?? 0}
          name={playerName(game, sheet.p)}
          onAdd={(name) => setGame((g) => addEmblem(g, sheet.p, name))}
          onRemove={(name) => setGame((g) => removeEmblem(g, sheet.p, name))}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet?.kind === "new" && (
        <NewGameSheet
          game={game}
          customLife={settings.customLife}
          onCustomLife={(n) => setSettings((s) => ({ ...s, customLife: n }))}
          onStart={(count, start) => {
            setGame((g) => newGame(count, start, g));
            setFirst(null);
            setSheet(null);
            setBarOpen(false);
          }}
          onClose={() => setSheet(null)}
        />
      )}
      {touring && (
        <LifeTour
          canJudge={canJudge}
          onTray={setBarOpen}
          onDone={() => {
            setTouring(false);
            closeTray();
          }}
        />
      )}
    </div>
  );
}

/** One row of the open tools: up to five big buttons, centred, each at most 76px wide. */
const TRAY_ROW = "flex h-[4.5rem] justify-center gap-1";

/** The round button in the middle of the table: opens the tools, and shut (X) sits between their two rows. */
function MiddleButton({ open, dice, onClick }: { open: boolean; dice: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={open ? (dice ? "Put the dice away" : "Close the tools") : "Open the tools"}
      aria-expanded={open}
      className="flex h-[3.25rem] w-[3.25rem] shrink-0 items-center justify-center rounded-full bg-white text-black"
    >
      <Icon name={open ? "close" : "menu"} className="h-6 w-6" />
    </button>
  );
}

/** A tool: a big icon and a short label; `hint` is the fuller name for tooltips and screen readers. */
function Tool({ icon, label, hint, onClick, tint, disabled }: { icon: IconName; label: string; hint?: string; onClick: () => void; tint?: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={hint ?? label}
      title={hint ?? label}
      className="flex h-[4.5rem] max-w-[4.75rem] min-w-0 flex-1 basis-0 flex-col items-center justify-center rounded-xl text-(--color-tray-ink) hover:bg-(--color-tray-ink)/10 disabled:opacity-30"
      style={tint ? { color: tint } : undefined}
    >
      <Icon name={icon} className="h-8 w-8" />
      <span className="mt-1.5 max-w-full truncate px-0.5 text-xs leading-none text-(--color-tray-ink)/75">{label}</span>
    </button>
  );
}

// ---------------------------------------------------------------- sheets

function describe(g: Game, e: Entry, index: number): string {
  const who = playerName(g, e.p);
  const sign = (d: number) => (d > 0 ? `+${d}` : `−${-d}`);
  switch (e.kind) {
    case "life":
      return `${who} ${sign(e.d)} → ${lifeAfter(g, index)}`;
    case "set":
      return `${who} set to ${e.d}`;
    case "counter":
      return `${who} ${counterLabel(g, e.key as CounterKey)} ${sign(e.d)}`;
    case "cmdr": {
      const life = e.withLife ? ` → ${lifeAfter(g, index)}` : "";
      return e.d > 0
        ? `${who} took ${e.d} commander damage from ${playerName(g, e.from ?? 0)}${e.second ? "'s second commander" : ""}${life}`
        : `${who}: ${-e.d} commander damage from ${playerName(g, e.from ?? 0)}${e.second ? "'s second commander" : ""} taken back${life}`;
    }
    case "marker": {
      const label = MARKERS.find((m) => m.key === e.key)?.label ?? e.key;
      return e.d > 0 ? `${who} took ${label === "Monarch" ? "the monarch" : "the initiative"}` : `${who} lost ${label}`;
    }
    case "dungeon":
      return e.room ? `${who} ventured into ${e.room}` : `${who} completed a dungeon`;
    case "ring":
      return `The Ring tempted ${who} (${(e.before[0]?.player.ring ?? 0) + 1})`;
    case "blessing":
      return e.d > 0 ? `${who} got the city's blessing` : `${who}: city's blessing taken back`;
    case "story":
      return e.d > 0 ? `${who} got the Enduring Story` : `${who}: Enduring Story taken back`;
    case "out":
      return e.d > 0 ? `${who} is out of the game` : `${who} is back in the game`;
    case "emblem":
      return e.d > 0 ? `${who} got the ${e.name} emblem` : `${who}: ${e.name} emblem removed`;
    default:
      return who;
  }
}

function HistorySheet({ game, onUndo, onClose }: { game: Game; onUndo: () => void; onClose: () => void }) {
  const entries = game.history.map((e, i) => ({ e, i })).reverse();
  return (
    <Sheet
      title="This game"
      onClose={onClose}
      action={
        <button
          type="button"
          onClick={onUndo}
          disabled={!entries.length}
          className="flex items-center gap-1 rounded border border-(--color-border) px-2.5 py-1 text-sm text-(--color-text) hover:bg-(--color-text)/5 disabled:opacity-35"
        >
          <Icon name="undo" className="h-4 w-4" /> Undo last
        </button>
      }
    >
      {entries.length === 0 ? (
        <p className="text-sm text-(--color-text-dim)">Nothing yet. Life changes, counters, commander damage and dungeon moves show up here.</p>
      ) : (
        <ul className="divide-y divide-(--color-border) text-sm">
          {entries.map(({ e, i }) => (
            <li key={i} className="flex items-center gap-2 py-2">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: colorHex(game.players[e.p].color) }} />
              <span className="flex-1 text-(--color-text)">{describe(game, e, i)}</span>
              <span className="text-xs text-(--color-text-dim) tabular-nums">{new Date(e.t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</span>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}

/**
 * Where a roll lands, decided before any animation: the coin then spins to
 * that side, and the die (seeded, so both copies match) tumbles onto it.
 */
function decideRoll(what: number | "coin"): { final: string; ry: number; seed: number } {
  const final = what === "coin" ? (Math.random() < 0.5 ? "Heads" : "Tails") : String(rollDice(1, what)[0]);
  const ry = 360 * (4 + Math.floor(Math.random() * 2)) + (final === "Tails" ? 180 : 0);
  return { final, ry, seed: Math.floor(Math.random() * 2 ** 31) };
}

/** A die (or the coin) in the dice tray: tap to roll it straight away. */
function DieButton({ label, coin, onClick }: { label: string; coin?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={coin ? "Flip a coin" : `Roll a ${label}`}
      className="flex h-[4.5rem] max-w-[4.75rem] min-w-0 flex-1 basis-0 items-center justify-center rounded-xl text-(--color-tray-ink) hover:bg-(--color-tray-ink)/10"
    >
      <span
        className={
          "flex h-14 min-w-14 items-center justify-center border-2 px-1 font-life text-lg font-black " +
          (coin ? "rounded-full border-(--color-gold) text-(--color-gold)" : "rounded-lg border-(--color-tray-ink)/70")
        }
      >
        {coin ? "Coin" : label}
      </span>
    </button>
  );
}

/** The roll, shown at the middle of the table; `flipped` faces the far side. Tap to clear. */
function RollResult({ roll, flipped, onClear }: { roll: Roll; flipped?: boolean; onClear: () => void }) {
  const label = roll.what === "coin" ? "Coin" : `d${roll.what}`;
  return (
    <button
      type="button"
      onClick={onClear}
      aria-label={`${label}: ${roll.rolling ? "rolling" : roll.final}. Tap to clear.`}
      className={"pointer-events-auto flex flex-col items-center " + (flipped ? "rotate-180" : "")}
    >
      {/* Drops in and bounces; the die itself turns inside. */}
      <span key={roll.id} className="block" style={{ animation: "bt-drop 0.95s ease-out" }}>
        {roll.what === "coin" ? <Coin roll={roll} /> : <Die3D roll={roll} sides={roll.what} />}
      </span>
      <span className={"mt-1 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-semibold text-white " + (roll.rolling ? "opacity-0" : "")}>
        {label} · {roll.final}
      </span>
    </button>
  );
}

/** A coin that spins to the side it landed on: a dragon's head for heads, a dragon's tail for tails (art: lib/coin-art.ts). */
function Coin({ roll }: { roll: Roll }) {
  const face = "absolute inset-0 flex items-center justify-center rounded-full border-4 border-[#b8860b] bg-[#F5C04A] text-[#5a3d00]";
  return (
    <span className="block h-20 w-20" style={{ perspective: 400 }}>
      <span
        className="relative block h-full w-full"
        style={
          {
            transformStyle: "preserve-3d",
            "--end": `${roll.ry}deg`,
            animation: "bt-coin 1s cubic-bezier(.2,.7,.3,1) forwards",
          } as React.CSSProperties
        }
      >
        <span className={face} style={{ backfaceVisibility: "hidden" }}>
          {/* Heads: a spiked dragon head. */}
          <svg viewBox="0 0 512 512" className="h-14 w-14" fill="currentColor" aria-hidden="true">
            <path d={COIN_HEAD} />
          </svg>
        </span>
        <span className={face} style={{ backfaceVisibility: "hidden", transform: "rotateY(180deg)" }}>
          {/* Tails: a reptile tail. */}
          <svg viewBox="0 0 512 512" className="h-14 w-14" fill="currentColor" aria-hidden="true">
            <path d={COIN_TAIL} />
          </svg>
        </span>
      </span>
    </span>
  );
}

/**
 * A real 3D die (three.js, loaded the first time anyone rolls). If 3D can't
 * run on this device, the result shows as a plain number instead.
 */
function Die3D({ roll, sides }: { roll: Roll; sides: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  const { id, seed, final } = roll;
  useEffect(() => {
    let live = true;
    let stop: (() => void) | undefined;
    import("../lib/dice3d")
      .then((m) => (live && ref.current ? m.rollDie(ref.current, { sides, result: Number(final), seed }) : undefined))
      .then((cleanup) => {
        if (live) stop = cleanup;
        else cleanup?.();
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
      stop?.();
    };
  }, [id, sides, seed, final]);
  if (failed) {
    return <span className="flex h-28 w-28 items-center justify-center rounded-2xl bg-white font-life text-5xl font-black text-black">{final}</span>;
  }
  return <canvas ref={ref} className="block h-28 w-28" />;
}

/**
 * The dungeons and the initiative, full screen and turned to face the player
 * who opened it. Every player's marker shows in the room they're in; the
 * rooms this player can venture into next are marked.
 */
function DungeonTracker({
  game,
  p,
  turn,
  name,
  onEnter,
  onComplete,
  onClose,
}: {
  game: Game;
  p: number;
  turn: Turn;
  name: string;
  onEnter: (key: DungeonKey, room: string) => void;
  onComplete: () => void;
  onClose: () => void;
}) {
  const player = game.players[p];
  const cur = player.dungeon;
  const [tab, setTab] = useState<DungeonKey>(cur?.key ?? "undercity");
  const d = dungeonOf(tab);
  const holds = game.markers.initiative === p;
  const hex = colorHex(player.color);

  // Out of a dungeon: any dungeon's first room (Undercity's means taking the initiative).
  const canGo = (room: string) => (cur ? cur.key === tab && (d.rooms[cur.room]?.next ?? []).includes(room) : room === d.rows[0][0]);
  // In this dungeon, the paths still open are lit and the rooms left behind fade.
  const inside = cur?.key === tab;
  const ahead = inside ? roomsAhead(d, cur.room) : new Set<string>();
  const links = mapLinks(d);
  const lineState = (l: MapLink): LineState =>
    !inside ? "plain" : (l.a === cur.room || ahead.has(l.a)) && ahead.has(l.b) ? "open" : "closed";
  const markersIn = (key: DungeonKey, room?: string) =>
    game.players.flatMap((pl, i) => (pl.dungeon?.key === key && (!room || pl.dungeon.room === room) ? [{ i, color: pl.color }] : []));
  const dot = (color: string, mine: boolean) => (
    <span
      className={"inline-block shrink-0 rounded-full " + (mine ? "h-3.5 w-3.5 ring-2 ring-(--color-text)" : "h-3 w-3 ring-1 ring-(--color-text)/60")}
      style={{ background: color }}
    />
  );

  return (
    <PlayerScreen turn={turn} color={hex} title="Dungeons" name={name} onClose={onClose}>
              <div className="rounded-xl bg-(--color-text)/5 p-3 text-sm">
                <p className="flex items-start gap-2">
                  <Icon name="door" className="mt-0.5 h-5 w-5 shrink-0 text-[#C9B8FF]" />
                  <span>
                    {holds ? (
                      <>
                        <b className="font-semibold">You have the initiative.</b> At your upkeep, venture into Undercity: tap the room you move to.
                      </>
                    ) : (
                      <>
                        Venturing into Undercity <b className="font-semibold">takes the initiative</b>. Just looking? Close without tapping a room.
                      </>
                    )}
                  </span>
                </p>
                <p className="mt-2 text-xs text-(--color-text-dim)">{INITIATIVE_TEXT}</p>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {DUNGEONS.map((x) => {
                  const inside = markersIn(x.key);
                  return (
                    <button
                      key={x.key}
                      type="button"
                      onClick={() => setTab(x.key)}
                      aria-pressed={tab === x.key}
                      className={
                        "flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs " +
                        (tab === x.key ? "border-(--color-text) bg-(--color-text) text-(--color-bg)" : "border-(--color-border) text-(--color-text) hover:bg-(--color-text)/10")
                      }
                    >
                      {x.name}
                      {inside.map((m) => (
                        <span key={m.i} className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: colorHex(m.color) }} />
                      ))}
                    </button>
                  );
                })}
              </div>

              <div>
                {d.rows.map((row, r) => (
                  <Fragment key={r}>
                    {r > 0 && <MapLines links={links.filter((l) => l.row === r - 1)} state={lineState} />}
                    <div className="flex gap-2">
                      {row.map((roomName, slot) => {
                        if (!roomName) {
                          // The empty slot a longer path runs through.
                          const through = links.find((l) => l.row === r && l.from === slot);
                          return (
                            <div key={slot} className="flex min-w-0 flex-1 justify-center">
                              <div className={"w-0.5 " + LINE_CLASS[through ? lineState(through) : "plain"]} />
                            </div>
                          );
                        }
                        const here = markersIn(tab, roomName);
                        const go = canGo(roomName);
                        const mineHere = inside && cur.room === roomName;
                        const next = d.rooms[roomName].next;
                        return (
                          <button
                            key={roomName}
                            type="button"
                            disabled={!go}
                            onClick={() => onEnter(tab, roomName)}
                            className={
                              "min-w-0 flex-1 rounded-xl border p-2.5 text-left " +
                              (go ? "border-2 border-dashed border-(--color-accent) bg-(--color-accent)/10" : mineHere ? "border-2" : "border-(--color-border)") +
                              (inside && !mineHere && !ahead.has(roomName) ? " opacity-35" : "")
                            }
                            style={mineHere ? { borderColor: hex, background: `color-mix(in srgb, ${hex} 22%, transparent)` } : undefined}
                          >
                            <span className="flex items-center gap-1.5 text-sm font-semibold">
                              <span className="min-w-0 flex-1">{roomName}</span>
                              {here.map((m) => (
                                <span key={m.i}>{dot(colorHex(m.color), m.i === p)}</span>
                              ))}
                            </span>
                            <span className="mt-1 block text-xs leading-snug text-(--color-text-dim)">{d.rooms[roomName].effect}</span>
                            {go && (
                              <span className="mt-1.5 block text-xs leading-snug text-(--color-accent)">
                                <b className="font-semibold">Venture here</b>
                                {next.length ? <> · then {next.join(" or ")}</> : <> · the last room</>}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </Fragment>
                ))}
              </div>

              {cur && cur.key === tab && isLastRoom(cur.key, cur.room) && (
                <button type="button" onClick={onComplete} className="w-full rounded-lg bg-(--color-text) py-2.5 text-sm font-semibold text-(--color-bg)">
                  Complete the dungeon
                </button>
              )}
              {player.completed ? <p className="text-xs text-(--color-text-dim)">Dungeons you've completed this game: {player.completed}</p> : null}
    </PlayerScreen>
  );
}

/**
 * A full-screen page for one player (dungeons, the Ring, emblems), turned to
 * face them, in their color. ✕ or the phone's Back closes it.
 */
function PlayerScreen({
  turn,
  color,
  title,
  name,
  onClose,
  children,
}: {
  turn: Turn;
  color: string;
  title: string;
  name: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  useBackToClose(onClose);
  return (
    <div className="absolute inset-0 z-40 bg-(--color-bg) text-(--color-text)">
      <Turned turn={turn}>
        {() => (
          <div className="flex h-full flex-col">
            <div className="flex items-center gap-2 border-b border-(--color-border) px-4 py-3">
              <span className="inline-block h-3.5 w-3.5 shrink-0 rounded-full ring-2 ring-(--color-text)" style={{ background: color }} />
              <span className="flex-1 text-base font-semibold">{title}</span>
              <span className="sr-only">for {name}</span>
              <button type="button" onClick={onClose} aria-label="Close" className="rounded-full p-1.5 text-(--color-text-dim) hover:bg-(--color-text)/10">
                <Icon name="close" className="h-6 w-6" />
              </button>
            </div>
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 py-3">{children}</div>
          </div>
        )}
      </Turned>
    </div>
  );
}

/** The Ring: its four abilities, lit as it tempts this player, and the tap for "the Ring tempts you". */
function RingScreen({ player, turn, name, onTempt, onClose }: { player: Player; turn: Turn; name: string; onTempt: () => void; onClose: () => void }) {
  const times = player.ring ?? 0;
  return (
    <PlayerScreen turn={turn} color={colorHex(player.color)} title="The Ring" name={name} onClose={onClose}>
      <p className="text-sm text-(--color-text-dim)">
        {times ? `The Ring has tempted you ${times === 1 ? "once" : `${times} times`}.` : "The Ring hasn't tempted you yet."} Each time, choose a creature you
        control as your Ring-bearer.
      </p>
      <ol className="space-y-2">
        {RING_ABILITIES.map((text, k) => (
          <li
            key={k}
            className={"flex gap-2.5 rounded-xl border p-2.5 text-sm leading-snug " + (k < times ? "border-(--color-gold) bg-(--color-gold)/10" : "border-(--color-border) text-(--color-text-dim)")}
          >
            <span className={"font-semibold " + (k < times ? "text-(--color-gold)" : "")}>{k + 1}</span>
            <span>{text}</span>
          </li>
        ))}
      </ol>
      <button type="button" onClick={onTempt} className="w-full rounded-lg bg-(--color-text) py-2.5 text-sm font-semibold text-(--color-bg)">
        The Ring tempts you
      </button>
      <p className="text-xs text-(--color-text-dim)">
        Abilities come in order and stay for the rest of the game. A mistap? Undo it from History.
      </p>
    </PlayerScreen>
  );
}

/** This player's emblems, and every emblem in the game to search and add (built in, so it works offline). */
function EmblemScreen({
  player,
  turn,
  name,
  onAdd,
  onRemove,
  onClose,
}: {
  player: Player;
  turn: Turn;
  name: string;
  onAdd: (name: string) => void;
  onRemove: (name: string) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState("");
  const mine = [...new Set(player.emblems ?? [])].map((e) => ({ name: e, count: player.emblems!.filter((x) => x === e).length }));
  const found = searchEmblems(q);
  const owned = new Set(player.emblems ?? []);
  return (
    <PlayerScreen turn={turn} color={colorHex(player.color)} title="Emblems" name={name} onClose={onClose}>
      {mine.length > 0 && (
        <ul className="space-y-1.5">
          {mine.map((e) => (
            <li key={e.name} className="rounded-xl border border-(--color-border) bg-(--color-text)/5 p-2.5 text-sm">
              {/* − count +: another copy is one tap away here, not only from the search (Ari 2026-11-29). */}
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 font-semibold">{e.name}</span>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onRemove(e.name)}
                    aria-label={e.count > 1 ? `Remove one ${e.name} emblem` : `Remove the ${e.name} emblem`}
                    className="flex h-10 w-10 items-center justify-center rounded-full border border-(--color-border) text-(--color-text) hover:bg-(--color-text)/10"
                  >
                    <Icon name="minus" className="h-5 w-5" />
                  </button>
                  <span className="min-w-8 text-center font-semibold tabular-nums">×{e.count}</span>
                  <button
                    type="button"
                    onClick={() => onAdd(e.name)}
                    aria-label={`Add another ${e.name} emblem`}
                    className="flex h-10 w-10 items-center justify-center rounded-full border border-(--color-accent) text-(--color-accent) hover:bg-(--color-accent)/10"
                  >
                    <Icon name="plus" className="h-5 w-5" />
                  </button>
                </div>
              </div>
              <p className="mt-1 text-xs leading-snug text-(--color-text-dim)">{emblemText(e.name)}</p>
              {/* Its art shows on the badge, so the artist and copyright show here (Scryfall's rule for art crops). */}
              {emblemArtist(e.name) && (
                <p className="mt-1 text-[11px] text-(--color-text-dim) italic">Art by {emblemArtist(e.name)} · © Wizards of the Coast</p>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="relative">
        <Icon name="search" className="pointer-events-none absolute top-1/2 left-3 h-4.5 w-4.5 -translate-y-1/2 text-(--color-text-dim)" />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="A planeswalker, or what it does"
          aria-label="Search emblems"
          className="w-full rounded-lg border border-(--color-border) bg-(--color-text)/5 py-2 pr-3 pl-9 text-base text-(--color-text) placeholder:text-(--color-text-dim)"
        />
      </div>
      {found.length === 0 ? (
        <p className="text-sm text-(--color-text-dim)">No emblem matches “{q.trim()}”.</p>
      ) : (
        <ul className="divide-y divide-(--color-border)">
          {found.map((e) => (
            <li key={e.name} className="flex items-start gap-2 py-2">
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold">{e.name}</div>
                <p className="text-xs leading-snug text-(--color-text-dim)">{e.text}</p>
              </div>
              <button
                type="button"
                onClick={() => onAdd(e.name)}
                aria-label={owned.has(e.name) ? `Add another ${e.name} emblem` : `Add the ${e.name} emblem`}
                className="shrink-0 rounded-full border border-(--color-accent) px-2.5 py-1 text-xs font-semibold whitespace-nowrap text-(--color-accent) hover:bg-(--color-accent)/10"
              >
                {owned.has(e.name) ? "Add another" : "Add"}
              </button>
            </li>
          ))}
        </ul>
      )}
    </PlayerScreen>
  );
}

const DAY_NIGHT_TINT: Record<DayNight, string> = { day: "#FFD43B", night: "#A9B8FF" };

const DAY_NIGHT_RULE = {
  day: "At the start of each turn: if the player whose turn just ended cast no spells during it, it becomes night.",
  night: "At the start of each turn: if the player whose turn just ended cast two or more spells during it, it becomes day.",
  off: "It starts the first time a daybound or nightbound card comes in (or a card says it becomes day). After that it's always day or night for the rest of the game.",
};

/** Day/night for the whole table: which it is, and what turns it over next. */
function DayNightSheet({ state, onSet, onClose }: { state: DayNight | undefined; onSet: (to: DayNight | undefined) => void; onClose: () => void }) {
  useBackToClose(onClose);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const chip = (on: boolean) =>
    "flex flex-1 items-center justify-center gap-1.5 rounded-full border px-3 py-2 text-sm " +
    (on ? "border-(--color-text) bg-(--color-text) text-(--color-bg)" : "border-(--color-border) text-(--color-text-dim) hover:bg-(--color-text)/5");
  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-label="Day and night" className="relative w-full max-w-sm space-y-4 rounded-2xl border border-(--color-border) bg-(--color-bg-elev) p-5 shadow-2xl">
        <div className="flex items-center gap-2">
          <Icon name={state === "night" ? "moon" : "sun"} className="h-5 w-5" />
          <h2 className="flex-1 text-lg font-semibold text-(--color-text)">{state === "day" ? "It's day" : state === "night" ? "It's night" : "Day and night"}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-full p-1 text-(--color-text-dim) hover:bg-(--color-text)/10">
            <Icon name="close" className="h-5 w-5" />
          </button>
        </div>
        <div className="flex gap-1.5">
          <button type="button" onClick={() => onSet("day")} aria-pressed={state === "day"} className={chip(state === "day")}>
            <Icon name="sun" className="h-4 w-4" /> Day
          </button>
          <button type="button" onClick={() => onSet("night")} aria-pressed={state === "night"} className={chip(state === "night")}>
            <Icon name="moon" className="h-4 w-4" /> Night
          </button>
          <button type="button" onClick={() => onSet(undefined)} aria-pressed={!state} className={chip(!state)}>
            Neither
          </button>
        </div>
        <p className="text-sm text-(--color-text-dim)">{DAY_NIGHT_RULE[state ?? "off"]}</p>
      </div>
    </div>
  );
}

const TIMER_LIMITS = [20, 30, 50, 60];

/** The round timer: the clock, start/pause/reset, and an optional countdown for a store's round. */
function TimerSheet({
  timer,
  now,
  onStart,
  onPause,
  onReset,
  onLimit,
  onClose,
}: {
  timer: Timer | undefined;
  now: number;
  onStart: () => void;
  onPause: () => void;
  onReset: () => void;
  onLimit: (ms: number | undefined) => void;
  onClose: () => void;
}) {
  useBackToClose(onClose);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const elapsed = timerElapsed(timer, now);
  const limit = timer?.limit;
  const left = limit ? limit - elapsed : undefined;
  const running = !!timer?.running;
  const chip = (on: boolean) =>
    "rounded-full border px-3 py-1.5 text-sm " +
    (on ? "border-(--color-text) bg-(--color-text) text-(--color-bg)" : "border-(--color-border) text-(--color-text-dim) hover:bg-(--color-text)/5");
  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-label="Round timer" className="relative w-full max-w-sm space-y-4 rounded-2xl border border-(--color-border) bg-(--color-bg-elev) p-5 shadow-2xl">
        <div className="flex items-center gap-2">
          <Icon name="clock" className="h-5 w-5" />
          <h2 className="flex-1 text-lg font-semibold text-(--color-text)">Round timer</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-full p-1 text-(--color-text-dim) hover:bg-(--color-text)/10">
            <Icon name="close" className="h-5 w-5" />
          </button>
        </div>
        <div className="text-center">
          <div className={"font-life text-6xl font-black tabular-nums " + (left !== undefined && left <= 0 ? "text-red-400" : "text-(--color-text)")} aria-live="polite">
            {formatClock(left ?? elapsed)}
          </div>
          <div className="mt-1 text-xs text-(--color-text-dim)">
            {left === undefined ? "Time played" : left <= 0 ? `Time's up · ${formatClock(elapsed)} played` : `Left in the round · ${formatClock(elapsed)} played`}
          </div>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={running ? onPause : onStart}
            className="flex-1 rounded-lg bg-(--color-accent) py-2.5 text-base font-semibold text-(--color-accent-ink) hover:bg-(--color-accent-bright)"
          >
            {running ? "Pause" : elapsed ? "Resume" : "Start"}
          </button>
          <button
            type="button"
            onClick={onReset}
            disabled={!elapsed && !running}
            className="rounded-lg border border-(--color-border) px-4 py-2.5 text-sm text-(--color-text) hover:bg-(--color-text)/5 disabled:opacity-35"
          >
            Reset
          </button>
        </div>
        <div className="space-y-1.5">
          <div className="text-[11px] font-medium tracking-wide text-(--color-text-dim) uppercase">Countdown</div>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" onClick={() => onLimit(undefined)} aria-pressed={!limit} className={chip(!limit)}>
              Off
            </button>
            {TIMER_LIMITS.map((min) => (
              <button key={min} type="button" onClick={() => onLimit(min * 60_000)} aria-pressed={limit === min * 60_000} className={chip(limit === min * 60_000)}>
                {min} min
              </button>
            ))}
          </div>
          <p className="text-xs text-(--color-text-dim)">A countdown buzzes at zero and keeps counting past it. It stays set for the next game.</p>
        </div>
      </div>
    </div>
  );
}

type LineState = "plain" | "open" | "closed";
const LINE_CLASS: Record<LineState, string> = { plain: "bg-(--color-text)/40", open: "bg-(--color-accent)", closed: "bg-(--color-text)/10" };
const ARROW_CLASS: Record<LineState, string> = { plain: "text-(--color-text)/40", open: "text-(--color-accent)", closed: "text-(--color-text)/10" };

/** The moves from one row of a dungeon map to the next: an arrow straight down for each. */
function MapLines({ links, state }: { links: MapLink[]; state: (l: MapLink) => LineState }) {
  return (
    <div className="relative h-5" aria-hidden="true">
      {links.map((l, i) => (
        <svg
          key={i}
          viewBox="0 0 10 20"
          className={"absolute top-0 h-5 w-2.5 -translate-x-1/2 " + ARROW_CLASS[state(l)]}
          style={{ left: `${l.x}%` }}
        >
          {l.into ? (
            <>
              <line x1="5" y1="0" x2="5" y2="13" stroke="currentColor" strokeWidth="2" />
              <path d="M1 12 L5 19 L9 12 Z" fill="currentColor" />
            </>
          ) : (
            // Halfway along a move that skips a row: it carries on through the empty slot below.
            <line x1="5" y1="0" x2="5" y2="20" stroke="currentColor" strokeWidth="2" />
          )}
        </svg>
      ))}
    </div>
  );
}

/** LifeTutor, signed out: what the judge is and that it takes an invite. */
/** `signedInAs`: this phone is signed in, just without the judge, so there's no invite to enter. */
function JudgeLockedBox({ signedInAs, onInvite, onClose }: { signedInAs?: string; onInvite: () => void; onClose: () => void }) {
  useBackToClose(onClose);
  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-label="The judge" className="relative w-full max-w-sm space-y-4 rounded-2xl border border-(--color-border) bg-(--color-bg-elev) p-5 shadow-2xl">
        <div className="flex items-center gap-2">
          <Icon name="scales" className="h-5 w-5 text-(--color-text-dim)" />
          <h2 className="flex-1 text-lg font-semibold text-(--color-text)">The judge</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-full p-1 text-(--color-text-dim) hover:bg-(--color-text)/10">
            <Icon name="close" className="h-5 w-5" />
          </button>
        </div>
        <p className="text-sm text-(--color-text-dim)">
          Ask a rules question about the cards on the table and get a ruling with the rules it rests on, without leaving the game.
        </p>
        {signedInAs ? (
          <p className="text-sm text-(--color-text-dim)">
            You're signed in as <strong className="text-(--color-text)">{signedInAs}</strong>, but your invite doesn't include the judge, because each ruling
            costs Ari a little. Ask him if you'd like it. Looking up a card is free: that's the Cards button.
          </p>
        ) : (
          <p className="text-sm text-(--color-text-dim)">
            It needs an invite from Ari, because each ruling costs him a little; you sign in with it under Settings. Looking up a card doesn't: that's the Cards
            button.
          </p>
        )}
        {signedInAs ? (
          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-lg border border-(--color-border) py-3 text-base text-(--color-text) hover:bg-(--color-text)/5"
          >
            OK
          </button>
        ) : (
          <button
            type="button"
            onClick={onInvite}
            className="w-full rounded-lg bg-(--color-accent) py-3 text-base font-semibold text-(--color-accent-ink) hover:bg-(--color-accent-bright)"
          >
            I have an invite
          </button>
        )}
      </div>
    </div>
  );
}

function NewGameSheet({
  game,
  customLife,
  onCustomLife,
  onStart,
  onClose,
}: {
  game: Game;
  customLife: number;
  onCustomLife: (n: number) => void;
  onStart: (count: number, start: number) => void;
  onClose: () => void;
}) {
  useBackToClose(onClose);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    // A box in the middle of the table, not a panel from the edge.
    <div className="absolute inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-label="New game" className="relative w-full max-w-sm space-y-4 rounded-2xl border border-(--color-border) bg-(--color-bg-elev) p-5 shadow-2xl">
        <div className="flex items-center">
          <h2 className="flex-1 text-lg font-semibold text-(--color-text)">New game</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-full p-1 text-(--color-text-dim) hover:bg-(--color-text)/10">
            <Icon name="close" className="h-5 w-5" />
          </button>
        </div>
        <NewGameForm game={game} customLife={customLife} onCustomLife={onCustomLife} onStart={onStart} />
      </div>
    </div>
  );
}
