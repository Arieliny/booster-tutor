import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { dungeonOf } from "../lib/dungeons";
import { badgeLayout, emblemArt, emblemBadges } from "../lib/emblems";
import type { TrackerKey } from "../lib/life-settings";
import {
  COLORS,
  COUNTERS,
  CUSTOM_ICONS,
  CUSTOM_PRESETS,
  MAX_COUNTER_NAME,
  MAX_NAME,
  colorHex,
  colorInk,
  counterIcon,
  counterLabel,
  maxTracked,
  seatName,
  trackedCount,
  tracksCmdr,
  type ColorKey,
  type CounterDef,
  type CounterIcon,
  type CounterKey,
  type CustomDef,
  type CustomIcon,
  type CustomKey,
  type Game,
  type MarkerKey,
  type Player,
} from "../lib/life";
import { Icon } from "./Icon";
import { Pip } from "./ManaCost";

/** How far a seat's panel is turned so it faces its player (0 = upright for the phone's owner). */
export type Turn = 0 | 90 | 180 | 270;
/** A corner of the seat, from its player's side of the table. */
export type Corner = "tl" | "tr" | "bl";

/**
 * Lays its child out in a frame turned to face a seat: at 90/270 the frame's
 * width and height swap, so the content still fills the space.
 */
export function Turned({ turn, children }: { turn: Turn; children: (w: number, h: number) => React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Measured now, before the first paint: waiting for the observer's first report painted the seats
    // empty for a frame, so the table flickered in every time it opened (Ari, 2026-11-16: "jumping").
    setSize({ w: el.clientWidth, h: el.clientHeight });
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const sideways = turn === 90 || turn === 270;
  const w = sideways ? size.h : size.w;
  const h = sideways ? size.w : size.h;
  return (
    <div ref={ref} className="relative h-full w-full">
      {size.w > 0 && (
        <div className="absolute top-1/2 left-1/2" style={{ width: w, height: h, transform: `translate(-50%, -50%) rotate(${turn}deg)` }}>
          {children(w, h)}
        </div>
      )}
    </div>
  );
}

/** Tap = ±1 on release; hold = ±10 (or `big`) after a moment, repeating while held. */
function useHold(step: (by: number) => void, sign: 1 | -1, big = 10) {
  const timer = useRef<number | undefined>(undefined);
  const held = useRef(false);
  const stepRef = useRef(step);
  useEffect(() => {
    stepRef.current = step;
  });
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const stop = (commit: boolean) => {
    window.clearTimeout(timer.current);
    timer.current = undefined;
    if (commit && !held.current) stepRef.current(sign);
  };
  return {
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      if (e.button !== 0) return;
      held.current = false;
      window.clearTimeout(timer.current);
      const tick = () => {
        held.current = true;
        stepRef.current(big * sign);
        timer.current = window.setTimeout(tick, 700);
      };
      timer.current = window.setTimeout(tick, 450);
    },
    onPointerUp: () => stop(true),
    // The browser took the touch for a scroll, or the finger slid off: no change.
    onPointerCancel: () => stop(false),
    onPointerLeave: () => stop(false),
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        stepRef.current(sign);
      }
    },
  };
}

interface Props {
  /** For screen readers and menus; not shown on the panel (it faces its player). */
  name: string;
  player: Player;
  turn: Turn;
  /**
   * The seat touches the top of the screen. The table is laid out below the
   * camera cutout (every seat gets the same height, the middle button sits in
   * the middle of that), and this seat's colour reaches up behind the cutout:
   * the card grows upward by the inset and pads its contents by the same, so
   * its total sits exactly where the other seats' do (Ari, 2026-11-03).
   */
  topEdge?: boolean;
  /**
   * The middle button sits at the middle of this seat's top edge (from the player's side), so the
   * contents start below it: the crown and door above the total ran into it (Ari, 2026-11-29).
   */
  buttonOnTop?: boolean;
  /** The open tools cover this card, so its dungeons door is beside the X in the tools instead. */
  doorInTray?: boolean;
  /** The other seats, for commander damage (`partners`: that seat has two commanders). */
  others: { index: number; name: string; color: ColorKey; partners?: boolean; out?: boolean }[];
  markers: Partial<Record<MarkerKey, number>>;
  /** The game's chosen counter symbols. */
  icons: Game["icons"];
  /** What the custom counters count this game. */
  custom: Game["custom"];
  index: number;
  /**
   * The chooser: "spin" while the flicker is on this seat, "waiting" while it's
   * elsewhere, then "first" for the pick and "out" for everyone else.
   */
  highlight: "first" | "spin" | "waiting" | "out" | null;
  /** The tools are open (the table greys out): show this seat's door to the dungeon tracker, lit above the grey. */
  trayOpen: boolean;
  /** Which trackers this device offers (Settings on the home screen). One already in play on this card still shows. */
  show: Record<TrackerKey, boolean>;
  /** Which counters the menu offers, the same way: one already on this card still shows. */
  counters: Partial<Record<CounterKey, boolean>>;
  /** Where the dungeons door goes while the tray is open: a corner away from the tray bar (never the ⋯ corner). */
  doorCorner: Corner;
  /** Giving out the monarch: what to say, and the tap that picks this seat. */
  picking: string | null;
  onPick: () => void;
  onLife: (by: number) => void;
  onCounter: (key: CounterKey, by: number) => void;
  onAddCounter: (key: CounterKey) => void;
  onRemoveCounter: (key: CounterKey) => void;
  /** A counter switched off in Settings was added from "More counters": switch it back on. */
  onOfferCounter: (key: CounterKey) => void;
  onCounterIcon: (key: CounterKey, icon: CounterIcon) => void;
  /** A custom counter was named (or renamed). */
  onCustom: (key: CustomKey, def: CustomDef) => void;
  /** The ... menu is opening (the tray closes so it doesn't cover the menu). */
  onMenu: () => void;
  onCmdr: (from: number, by: number, second?: boolean) => void;
  /** Show or hide this card's commander damage strip (every opponent). */
  onCmdrTracking: (on: boolean) => void;
  /** This player's deck has two commanders (partners), so opponents track damage from each. */
  onPartners: (on: boolean) => void;
  /** What this player is called ("" goes back to the seat's name). */
  onName: (name: string) => void;
  /** The Enduring Story, on or off. */
  onStory: (on: boolean) => void;
  /** Out of the game, or back in. */
  onOut: (on: boolean) => void;
  onDungeon: () => void;
  /** Tap the crown: pass the monarch (1v1: to the other player; more: pick who). */
  onPassMonarch: () => void;
  /** Open this player's Ring (where the Ring tempts them). */
  onRing: () => void;
  /** Open this player's emblems. */
  onEmblems: () => void;
  onBlessing: (on: boolean) => void;
  onColor: (c: ColorKey) => void;
}

export function LifePanel(props: Props) {
  const { name, player, turn, highlight, topEdge } = props;
  const edgePad = topEdge ? { paddingTop: "env(safe-area-inset-top)" } : undefined;
  return (
    <div
      className={
        // clip, not hidden: hidden still lets the browser scroll the card when an overhanging tap half gets focus,
        // which shoved the total and the ⋯ off-centre.
        "relative h-full min-h-0 overflow-clip rounded-2xl transition-shadow " +
        (highlight === "spin" ? "ring-4 ring-white" : "")
      }
      style={{
        background: colorHex(player.color),
        color: colorInk(player.color),
        // Up behind the cutout: taller by the inset, pulled up by the same.
        ...(topEdge && { marginTop: "calc(-1 * env(safe-area-inset-top))", height: "calc(100% + env(safe-area-inset-top))" }),
      }}
      aria-label={name}
    >
      {/* The chooser: the others fade back so the pick stands out; taps still go through. */}
      {(highlight === "out" || highlight === "waiting") && (
        <span aria-hidden="true" className={"pointer-events-none absolute inset-0 z-20 bg-black transition-opacity duration-300 " + (highlight === "out" ? "opacity-60" : "opacity-30")} />
      )}
      {highlight === "first" && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-20 rounded-2xl border-[6px] border-white"
          style={{ animation: "bt-first 1.1s ease-in-out infinite" }}
        />
      )}
      {/* A seat along the top of the screen: its colour runs up behind the phone's camera, its contents stay below it. */}
      <div className="h-full" style={edgePad}>
        <Turned turn={turn}>{(w, h) => <Face {...props} w={w} h={h} key={name} />}</Turned>
      </div>
      {/* With the tools open the table greys out (LifeCounter, z-25), but each seat's door to the dungeon
          tracker stays lit above it, facing its player, in a corner clear of the tools (see doorCorner).
          It sits out here rather than in the face: the turned face can't rise above the grey. */}
      {props.trayOpen && !props.picking && !props.doorInTray && (props.show.dungeons || player.dungeon || player.completed) && (
        <div className="pointer-events-none absolute inset-0 z-[26]">
          <div className="h-full" style={edgePad}>
            <Turned turn={turn}>
              {() => (
                <button
                  type="button"
                  onClick={props.onDungeon}
                  aria-label={`${name}: dungeons and the initiative`}
                  className={
                    "pointer-events-auto absolute flex flex-col items-center rounded-2xl px-3 py-2 shadow-[0_0_0_2px_currentColor] " +
                    (props.doorCorner === "tr" ? "top-1.5 right-1.5" : props.doorCorner === "bl" ? "bottom-1.5 left-1.5" : "top-1.5 left-1.5")
                  }
                  // The seat's own colour, so it's plain whose door it is on the greyed table.
                  style={{ background: colorHex(player.color), color: colorInk(player.color) }}
                >
                  <Icon name="door" className="h-7 w-7" />
                  <span className="text-xs font-semibold">Dungeons</span>
                </button>
              )}
            </Turned>
          </div>
        </div>
      )}
      {highlight === "first" && <span className="sr-only">{name} goes first</span>}
      {/* Picking a player (who becomes the monarch): the frame and the tap target are the whole card,
          including the strip behind the camera; the label turns to face the player like everything else. */}
      {props.picking && (
        <button
          type="button"
          onClick={props.onPick}
          className="absolute inset-0 z-20 rounded-2xl bg-black/25 text-sm font-semibold text-white ring-4 ring-white/80 ring-inset"
        >
          <span className="block h-full" style={edgePad}>
            <Turned turn={turn}>{() => <span className="flex h-full items-end justify-center pb-3">{props.picking}</span>}</Turned>
          </span>
        </button>
      )}
    </div>
  );
}

function Face(props: Props & { w: number; h: number }) {
  const { name, player, w, highlight, markers, index, others, trayOpen, doorCorner } = props;
  const [delta, setDelta] = useState(0);
  const [mode, setMode] = useState<"play" | "menu">("play");
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const step = (by: number) => {
    props.onLife(by);
    setDelta((d) => d + by);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setDelta(0), 1500);
  };
  const minus = useHold(step, -1);
  const plus = useHold(step, 1);

  const monarch = markers.monarch === index;
  const initiative = markers.initiative === index;
  // Out of the game: the card dims, life taps are off (the menu still works, to come back in).
  const out = !!player.out;
  // Players still in the game, for commander damage.
  const inPlay = others.filter((o) => !o.out);
  const shown = COUNTERS.filter((c) => player.counters[c.key] !== undefined);
  // Commander damage, switched on in the menu: one strip with every opponent (their color on the sword).
  const cmdrOn = tracksCmdr(player);
  const ring = player.ring ?? 0;
  const emblems = player.emblems?.length ?? 0;
  // The city's blessing sits with the crown and the door, above the total, so the other side of the table sees it.
  const blessing = !!player.blessing;
  const story = !!player.story;
  // The total is as big as the seat allows, after room for the crown, counters and commander damage.
  const marked = monarch || initiative || ring > 0 || blessing || story;
  // Three or more counters sit two to a row so the total stays big.
  const tracked = shown.length;
  const counterRows = tracked > 2 ? Math.ceil(tracked / 2) : tracked;
  // The strip keeps clear of the ⋯ in the bottom corner (it can be the lowest thing on a small card).
  const under = counterRows * 38 + (cmdrOn ? 32 + 28 : 0);
  // Two digits get half the seat's width; three (or a minus sign) shrink so they stay clear of - and +.
  const chars = String(player.life).length;
  const fitIn = (hh: number, above: number, below: number, widest: number, slack = 50) =>
    Math.max(40, Math.min(300, (hh - above - below - slack) * 0.9, widest));
  const tallIn = (hh: number) => Math.max(28, Math.min(64, hh * 0.13));
  // On a crowded card the crown and door shrink to badges either side of the total (the door shows the
  // room, so the room chip goes), rather than squeezing the total under big markers. The change in life
  // shows in place of the − or + there instead of keeping a row free under the total.
  const roomy = w * (chars >= 3 ? 0.33 : 0.5);
  // Emblems are chips under everything, in one row with the dungeon room.
  const otherChips = emblems > 0;
  // The big markers sit in one row above the total; if they'd be wider than the card, they go compact too.
  const markerLabels = [monarch && "Monarch", ring > 0 && `Ring · ${ring}`, initiative && "Initiative", blessing && "City's blessing", story && "Enduring story"].filter(
    (l): l is string => !!l,
  );
  // Emblem badges: smaller on short cards (5-6 players), so their row is about the height chips were.
  const badgeW = props.h < 260 ? 56 : w < 240 ? 62 : 76;
  const emblemRow = Math.round((badgeW * 2) / 3) + 7;
  const compactIn = (hh: number) => {
    const t = tallIn(hh);
    const wide = markerLabels.reduce((a, l) => a + Math.max(t, l.length * 7.5) + 24, 0) + 20 * (markerLabels.length - 1);
    return marked && (fitIn(hh, t, under + (emblems ? emblemRow : player.dungeon || otherChips ? 26 : 0), roomy) < 90 || wide > w - 16);
  };
  // The middle button's reach into this card (it's 60px across, on the edge) and a gap: the contents
  // start below it (Ari 2026-11-29: the initiative door ran into it). Upright cards (2 players, the far
  // seat with 3) always, so the total doesn't jump when someone takes the crown; the short sideways ones
  // of 5-6 players only while big markers sit above the total (it shrinks for them anyway), or rows sit
  // under it (counters, commander damage, the dungeon room, emblems), which push the total up into it.
  const crowded = tracked > 0 || cmdrOn || !!player.dungeon || emblems > 0;
  const clear = props.buttonOnTop && (props.turn % 180 === 0 || crowded || (marked && !compactIn(props.h))) ? BUTTON_CLEAR : 0;
  const h = props.h - clear;
  const fit = (above: number, below: number, widest: number, slack = 50) => fitIn(h, above, below, widest, slack);
  const tall = tallIn(h);
  const compact = compactIn(h);
  // A short card that also keeps clear of the button and has rows under the total: the change in life
  // shows in place of the − or + (as on a compact card) instead of keeping a row free under the total.
  const inlineChange = compact || (clear > 0 && props.turn % 180 !== 0 && crowded);
  const roomChip = !!player.dungeon && !(compact && initiative);
  // The emblem badges make their row taller than a chip row.
  const below = under + (emblems ? emblemRow : roomChip || otherChips ? 26 : 0);
  // Compact: the crown takes the left slot, the door the right, and the Ring and the blessing whichever has room.
  const slots: MarkerIcon[][] = [monarch ? ["crown"] : [], initiative ? ["door"] : []];
  if (ring) slots[slots[0].length <= slots[1].length ? 0 : 1].push("ring");
  if (blessing) slots[slots[0].length <= slots[1].length ? 0 : 1].push("castle");
  if (story) slots[slots[0].length <= slots[1].length ? 0 : 1].push("book");
  // The blessing and the story are switched on and off in the menu, so that's where a tap on them goes.
  const openMenu = () => (props.onMenu(), setMode("menu"));
  const badge = (icon: MarkerIcon, shared: boolean) =>
    icon === "crown" ? (
      <Badge key={icon} icon="crown" label={shared ? "" : "Monarch"} onClick={props.onPassMonarch} title="Pass the monarch" />
    ) : icon === "door" ? (
      <Badge key={icon} icon="door" label={shared ? "" : (player.dungeon?.room ?? "Initiative")} onClick={props.onDungeon} title="Open the dungeons" />
    ) : icon === "castle" ? (
      <Badge key={icon} icon="castle" label={shared ? "" : "Blessing"} onClick={openMenu} title="The city's blessing" />
    ) : icon === "book" ? (
      <Badge key={icon} icon="book" label={shared ? "" : "Story"} onClick={openMenu} title="The Enduring Story" />
    ) : (
      <Badge key={icon} icon="ring" label={shared ? String(ring) : `Ring ${ring}`} onClick={props.onRing} title="The Ring" />
    );
  const slot = (icons: MarkerIcon[]) => (
    <div className="flex gap-1" style={{ width: BADGE }}>
      {icons.map((icon) => badge(icon, icons.length > 1))}
    </div>
  );
  const crown = marked && !compact ? tall : 0;
  // The markers float above the total rather than pushing it down (Ari: the total shouldn't move when
  // someone becomes the monarch), so the total only has to leave them room: as much above as below.
  const big = compact ? fit(0, below, (w - 2 * BADGE - 2 * SIGN - 32) / (0.6 * chars), 0) : fit(2 * crown, below, roomy);
  const change = delta !== 0 && (delta > 0 ? `+${delta}` : `−${-delta}`);
  // The change in life hangs just under the total, so the total itself sits in the middle of the card;
  // whatever comes below (counters, commander damage, chips) keeps a gap for it.
  const somethingBelow = tracked > 0 || cmdrOn || roomChip || otherChips;
  const half = "h-full flex-1 select-none touch-manipulation active:bg-black/10";
  const sign = Math.max(22, Math.min(36, big * 0.4));
  // The chooser's banner: along the top when the card has room above the total
  // (and whatever sits on it), else across the middle with the total faded behind.
  const bannerFont = Math.max(16, Math.min(28, w * 0.07));
  const bannerOnTop = (h - big * 0.8) / 2 - crown > bannerFont * 2.6 + 12;
  const bannerCentred = highlight === "first" && !bannerOnTop;

  return (
    <div className="relative h-full w-full">
      {/* The chooser picked this seat: a banner along its top edge, facing its player. */}
      {highlight === "first" && (
        <div className={"pointer-events-none absolute inset-x-0 z-30 flex justify-center " + (bannerOnTop ? "top-[8%]" : "inset-y-0 items-center")}>
          <span
            className="flex items-center gap-2 rounded-full bg-white px-4 py-1.5 font-life font-black tracking-wide uppercase shadow-lg"
            style={{ color: colorHex(player.color), fontSize: bannerFont }}
          >
            <Icon name="flag" className="h-[1.1em] w-[1.1em]" />
            Goes first
          </span>
        </div>
      )}
      {/* "Out" sits just above the total (above any markers), undimmed, clear of the middle button at the card's edge. */}
      {out && (
        <div
          className="pointer-events-none absolute left-1/2 z-10 -translate-x-1/2 -translate-y-full rounded-full bg-black/55 px-3 py-1 text-xs font-bold tracking-wide text-white uppercase"
          style={{ top: `calc(50% + ${clear / 2}px - ${big / 2 + (crown ? crown + 12 : 6)}px)` }}
        >
          Out of the game
        </div>
      )}
      {/* Only buttons take taps here. */}
      <div
        className={
          "pointer-events-none absolute inset-0 flex flex-col items-center justify-center transition-opacity " +
          (bannerCentred ? "opacity-25" : out ? "opacity-35 grayscale" : "")
        }
        style={clear ? { paddingTop: clear } : undefined}
      >
        {/* The total and everything above it. */}
        <div className="relative flex flex-col items-center">
          {/* The tap halves (their − and + are drawn beside the total). They span the seat's width from its
              top edge down to the bottom of the total - or all the way down when nothing sits below it -
              so a near miss on a counter or commander damage never changes life. The seat clips what overhangs. */}
          <div
            className="pointer-events-auto absolute flex"
            style={{ left: "50%", width: w, transform: "translateX(-50%)", top: -h, bottom: tracked > 0 || cmdrOn ? 0 : -h }}
          >
            <button type="button" aria-label={`${name}: lose 1 life (hold for 10)`} className={half} disabled={out} {...minus} />
            <button type="button" aria-label={`${name}: gain 1 life (hold for 10)`} className={half} disabled={out} {...plus} />
          </div>
          {crown > 0 && (
            <div className="absolute bottom-full left-1/2 mb-1 flex -translate-x-1/2 items-end gap-5 whitespace-nowrap">
              {monarch && <Marker icon="crown" label="Monarch" size={crown} onClick={props.onPassMonarch} title="Pass the monarch" />}
              {ring > 0 && <Marker icon="ring" label={`Ring · ${ring}`} size={crown} onClick={props.onRing} title="The Ring" />}
              {initiative && <Marker icon="door" label="Initiative" size={crown} onClick={props.onDungeon} title="Open the dungeons" />}
              {blessing && <Marker icon="castle" label="City's blessing" size={crown} onClick={openMenu} title="The city's blessing" />}
              {story && <Marker icon="book" label="Enduring story" size={crown} onClick={openMenu} title="The Enduring Story" />}
            </div>
          )}
          {/* − and + right beside the total, so they stay close when counters shrink it. */}
          <div className="relative flex items-center" style={{ gap: Math.max(8, big * 0.1) }}>
            {/* Each badge keeps its slot even when alone, so the total stays centred. */}
            {compact && slot(slots[0])}
            <Sign glyph="−" size={sign} compact={inlineChange} change={inlineChange && delta < 0 ? change : false} />
            {/* At 0 or below it's dimmed, not crossed out: some cards (Platinum Angel...) keep a player in. */}
            {/* Nudged down a touch: this font's digits sit high in their line box. */}
            <div
              className={"font-life leading-[0.95] font-black tabular-nums " + (player.life <= 0 ? "opacity-60" : "")}
              style={{ fontSize: big, transform: "translateY(0.025em)" }}
              aria-live="polite"
              data-life
            >
              {player.life}
            </div>
            <Sign glyph="+" size={sign} compact={inlineChange} change={inlineChange && delta > 0 ? change : false} />
            {compact && slot(slots[1])}
          </div>
          {!inlineChange && (
            <div className="absolute top-full left-1/2 h-6 -translate-x-1/2 font-life text-lg font-black whitespace-nowrap tabular-nums">{change}</div>
          )}
        </div>
        {!inlineChange && somethingBelow && <div className="h-6 shrink-0" />}

        {tracked > 0 && (
          <div className={"relative " + (tracked > 2 ? "grid grid-cols-2 gap-x-3 gap-y-1" : "flex flex-col items-center gap-1")}>
            {shown.map((c) => {
              const v = player.counters[c.key] ?? 0;
              return (
                <TrackRow
                  key={c.key}
                  label={counterLabel(props, c.key)}
                  value={v}
                  lethal={!!c.lethal && v >= c.lethal}
                  icon={<CounterSymbol c={c} game={props} size={20} />}
                  onStep={(steps) => props.onCounter(c.key, steps * (c.step ?? 1))}
                  who={name}
                />
              );
            })}
          </div>
        )}

        {cmdrOn && <CmdrStrip others={inPlay} values={player.cmdr} values2={player.cmdr2 ?? {}} who={name} onCmdr={props.onCmdr} />}

        {((player.dungeon && roomChip) || otherChips) && (
          <div className="relative mt-1 flex max-w-[86%] flex-wrap items-center justify-center gap-1.5">
            {player.dungeon && roomChip && (
              <Chip onClick={props.onDungeon}>
                {dungeonOf(player.dungeon.key).name.split(" ")[0]} · {player.dungeon.room}
              </Chip>
            )}
            {emblems > 0 && <EmblemRow names={player.emblems ?? []} width={badgeW} onOpen={props.onEmblems} />}
          </div>
        )}
      </div>

      {/* Bottom right from this player's side of the table: counters, commander damage, color. */}
      <button
        type="button"
        onClick={() => {
          props.onMenu();
          setMode("menu");
        }}
        aria-label={`${name}: counters, commander damage and color`}
        // Big, bright dots, no circle (Ari 2026-11-29: it was easy to miss); a little smaller on small cards.
        className="absolute right-1 bottom-1 rounded-full p-1.5 hover:bg-black/10"
      >
        <Icon name="moreBold" className={h >= 300 ? "h-9 w-9" : "h-7 w-7"} />
      </button>

      {/* The door takes this corner while the tray is open. */}
      {player.completed && !(trayOpen && doorCorner === "bl") ? (
        <div className="absolute bottom-2.5 left-3 text-[11px] font-medium opacity-75">
          {player.completed} dungeon{player.completed === 1 ? "" : "s"} done
        </div>
      ) : null}

      {mode === "menu" && <Menu {...props} onClose={() => setMode("play")} />}
    </div>
  );
}

/** Arena's emblem outline (120 x 80): a shallow arch with flared corners on top, sides curving in, then the V. */
const EMBLEM_SHAPE = "M3 5Q60-2 117 5L113.5 9.5Q108.5 30 112 50L60 77 8 50Q11.5 30 6.5 9.5Z";
const inset = (k: number) => `translate(60 40) scale(${k}) translate(-60 -40)`;

/** A player's emblems on their card: up to two badges, the rest as "+N more". */
function EmblemRow({ names, width, onOpen }: { names: string[]; width: number; onOpen: () => void }) {
  const { badges, more } = emblemBadges(names);
  return (
    <>
      {badges.map((b) => (
        <EmblemBadge key={b.name} name={b.name} label={b.label} tag={b.tag} count={b.count} width={width} onClick={onOpen} />
      ))}
      {more > 0 && (
        <Chip onClick={onOpen} strong>
          +{more} more
        </Chip>
      )}
    </>
  );
}

/**
 * An emblem on the card in MTG Arena's badge shape (Ari's pick "A1", 2026-11-29): a thin gold-to-orange
 * rim, a dark gap and a silver inner rim, and how many copies in the box at the top right. The name is
 * centred and as big as fits (SVG text in the badge's own units, so it scales with the badge), with a
 * second line from the title when two on the card would say the same name. Behind it, the emblem's art
 * at full brightness once the picture has loaded (cached after that, so it shows offline too); the
 * letters get a thin dark outline then. With no picture it's the plain dark badge. Tap: the emblems.
 */
function EmblemBadge({
  name,
  label,
  tag,
  count,
  width,
  onClick,
}: {
  name: string;
  label: string;
  tag?: string;
  count: number;
  width: number;
  onClick: () => void;
}) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const [artShown, setArtShown] = useState(false);
  const art = emblemArt(name);
  const height = (width * 2) / 3;
  const outline = artShown ? { paintOrder: "stroke" as const, stroke: "rgba(0,0,0,0.78)", strokeWidth: 2.4, strokeLinejoin: "round" as const } : {};
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${label}${tag ? ` (${tag})` : ""} emblem${count > 1 ? `, ${count} copies` : ""}`}
      title={`${name} emblem`}
      className="pointer-events-auto relative shrink-0"
      style={{ width, height }}
    >
      <svg viewBox="0 0 120 80" width={width} height={height} aria-hidden="true" className="block">
        <defs>
          <linearGradient id={`${id}r`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#FFE45C" />
            <stop offset="0.5" stopColor="#F7B228" />
            <stop offset="1" stopColor="#EC5A17" />
          </linearGradient>
          <linearGradient id={`${id}i`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#454a55" />
            <stop offset="1" stopColor="#1b1e25" />
          </linearGradient>
          <clipPath id={`${id}c`}>
            <path d={EMBLEM_SHAPE} transform={inset(0.87)} />
          </clipPath>
        </defs>
        <path d={EMBLEM_SHAPE} fill={`url(#${id}r)`} />
        <path d={EMBLEM_SHAPE} fill="#14161b" transform={inset(0.94)} />
        <path d={EMBLEM_SHAPE} fill={`url(#${id}i)`} stroke="#a7adb8" strokeWidth={2.2} transform={inset(0.87)} />
        {art && (
          <image
            href={art}
            x={0}
            y={-6}
            width={120}
            height={88}
            preserveAspectRatio="xMidYMid slice"
            clipPath={`url(#${id}c)`}
            onLoad={() => setArtShown(true)}
            onError={() => setArtShown(false)}
            style={{ opacity: artShown ? 1 : 0 }}
          />
        )}
        {/* The silver inner rim again, over the art's edge. */}
        {artShown && <path d={EMBLEM_SHAPE} fill="none" stroke="#a7adb8" strokeWidth={2.2} transform={inset(0.87)} />}
        {badgeLayout(label, tag).map((l) => (
          <text
            key={l.text + l.y}
            x={60}
            y={l.y}
            textAnchor="middle"
            fontSize={l.size}
            fontWeight={l.tag ? 700 : 800}
            fill={l.tag ? "#eef0f4" : "#ffffff"}
            letterSpacing="0.04em"
            style={{ fontFamily: "inherit", ...outline }}
          >
            {l.text}
          </text>
        ))}
      </svg>
      {count > 1 && (
        <span className="absolute top-[10%] -right-1.5 rounded-[5px] border-[1.5px] border-[#F59A2A] bg-[#15171c] px-1 text-[11px] leading-snug font-extrabold text-white">
          {count}
        </span>
      )}
    </button>
  );
}

const MARKER_TINT = { crown: "#FFD43B", door: "#C9B8FF", ring: "#F5C26B", castle: "#8FE8C8", book: "#F8B4C8" } as const;
type MarkerIcon = keyof typeof MARKER_TINT;

/** A big marker above the total: the monarch's gold crown, the initiative's lavender door, the Ring, the city's mint castle, the story's rose book. */
function Marker({ icon, label, size, onClick, title }: { icon: MarkerIcon; label: string; size: number; onClick?: () => void; title?: string }) {
  const inner = (
    <>
      <span style={{ width: size, height: size }} className="block">
        <Icon name={icon} className="h-full w-full" />
      </span>
      <span className="mt-0.5 text-[11px] font-bold tracking-wide uppercase">{label}</span>
    </>
  );
  const cls = "flex flex-col items-center rounded-2xl bg-black/40 px-3 pt-1.5 pb-1 leading-none";
  const style = { color: MARKER_TINT[icon] };
  return onClick ? (
    <button type="button" onClick={onClick} aria-label={title} title={title} className={"pointer-events-auto " + cls} style={style}>
      {inner}
    </button>
  ) : (
    <div className={cls} style={style}>
      {inner}
    </div>
  );
}

/** The − or + beside the total; on a crowded card the change in life takes its place for a moment. */
function Sign({ glyph, size, compact, change }: { glyph: string; size: number; compact: boolean; change: string | false }) {
  return (
    <span aria-hidden="true" className="relative text-center" style={{ fontSize: size, minWidth: compact ? SIGN : undefined }}>
      <span className={change ? "invisible" : "opacity-45"}>{glyph}</span>
      {change && (
        <span className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 font-life text-base font-black whitespace-nowrap tabular-nums">
          {change}
        </span>
      )}
    </span>
  );
}

/** How wide a compact marker's slot is beside the total, and the − / + slots that hold the change there. */
/** How far a card's contents keep from the middle button on its top edge (it reaches ~27px in; the round timer under it ~49px). */
const BUTTON_CLEAR = 40;
const BADGE = 60;
const SIGN = 28;

/**
 * A marker shrunk to sit beside the total on a crowded card; the door's label is the current room.
 * Two sharing a slot sit side by side with just their icons (the Ring keeps its count).
 */
function Badge({ icon, label, onClick, title }: { icon: MarkerIcon; label: string; onClick?: () => void; title: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={title}
      title={title}
      className="pointer-events-auto flex min-w-0 flex-1 flex-col items-center rounded-xl bg-black/40 px-1 py-0.5 leading-none"
      style={{ color: MARKER_TINT[icon] }}
    >
      <Icon name={icon} className="h-5 w-5" />
      {label && <span className="mt-0.5 line-clamp-2 text-center text-[9px] leading-tight font-bold tracking-wide break-words uppercase">{label}</span>}
    </button>
  );
}

function Chip({ children, onClick, danger, strong }: { children: React.ReactNode; onClick: () => void; danger?: boolean; strong?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={
        "pointer-events-auto inline-flex items-center gap-1 rounded-full font-semibold " +
        (strong ? "bg-black/55 px-3 py-1 text-sm text-white ring-1 ring-white/25 " : "px-2 py-0.5 text-[11px] ") +
        (danger ? "bg-black text-red-300" : strong ? "" : "bg-black/30 text-white")
      }
    >
      {children}
    </button>
  );
}

/** A counter's symbol: a mana pip, or its icon (custom: whatever it was set to count). */
function CounterSymbol({ c, game, size }: { c: CounterDef; game: Pick<Game, "icons" | "custom">; size: number }) {
  if (c.pip) return <Pip sym={c.pip} size={size} />;
  return (
    <span className="block shrink-0" style={{ width: size, height: size }}>
      <Icon name={counterIcon(game, c.key)} className="h-full w-full" />
    </span>
  );
}

/**
 * Naming a custom counter: one of the usual things tables count, or any name
 * with any of the symbols. Small enough for a seat on a four-player table.
 */
function CustomPicker({ current, onPick, onClose }: { current?: CustomDef; onPick: (def: CustomDef) => void; onClose: () => void }) {
  const [name, setName] = useState(current?.name ?? "");
  const [icon, setIcon] = useState<CustomIcon>(current?.icon ?? "sparkle");
  const clean = name.replace(/\s+/g, " ").trim().slice(0, MAX_COUNTER_NAME);
  const chip = (on: boolean) =>
    "flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-left text-sm " +
    (on ? "border-(--color-text) bg-(--color-text)/15" : "border-(--color-border) text-(--color-text-dim) hover:bg-(--color-text)/10");
  return (
    <div className="space-y-2 rounded-lg border border-(--color-border) p-2">
      <div className="grid grid-cols-2 gap-1.5">
        {CUSTOM_PRESETS.map((p) => (
          <button
            key={p.name}
            type="button"
            onClick={() => (setName(p.name), setIcon(p.icon))}
            aria-pressed={clean === p.name && icon === p.icon}
            className={chip(clean === p.name && icon === p.icon)}
          >
            <Icon name={p.icon} className="h-4 w-4 shrink-0" />
            <span className="truncate">{p.name}</span>
          </button>
        ))}
      </div>
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Or any name"
        maxLength={MAX_COUNTER_NAME}
        aria-label="Custom counter name"
        className="w-full rounded-lg border border-(--color-border) bg-(--color-bg) px-2.5 py-1.5 text-sm text-(--color-text) placeholder:text-(--color-text-dim)"
      />
      <div className="flex flex-wrap gap-1">
        {CUSTOM_ICONS.map((ic) => (
          <button
            key={ic}
            type="button"
            onClick={() => setIcon(ic)}
            aria-label={`Symbol: ${ic}`}
            aria-pressed={icon === ic}
            className={"flex h-8 w-8 items-center justify-center rounded-lg border " + (icon === ic ? "border-(--color-text) bg-(--color-text)/15" : "border-(--color-border) opacity-60 hover:opacity-100")}
          >
            <Icon name={ic} className="h-4.5 w-4.5" />
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          disabled={!clean}
          onClick={() => onPick({ name: clean, icon })}
          className="rounded-lg bg-(--color-accent) px-3 py-1.5 text-sm font-medium text-(--color-accent-ink) hover:bg-(--color-accent-bright) disabled:opacity-40"
        >
          Count {clean || "it"}
        </button>
        <button type="button" onClick={onClose} className="rounded-lg border border-(--color-border) px-3 py-1.5 text-sm text-(--color-text-dim) hover:bg-(--color-text)/10">
          Cancel
        </button>
      </div>
    </div>
  );
}

/** A counter or commander damage under the total: - [symbol value] +. */
function TrackRow({
  label,
  value,
  lethal,
  icon,
  onStep,
  who,
}: {
  label: string;
  value: number;
  lethal: boolean;
  icon: React.ReactNode;
  /** Moves the counter this many steps (a step is 2 for commander tax). */
  onStep: (steps: number) => void;
  who: string;
}) {
  // Tap = one step; hold = 5 steps, repeating while held (life's hold is 10).
  const down = useHold(onStep, -1, 5);
  const up = useHold(onStep, 1, 5);
  const btn =
    "pointer-events-auto flex h-8 w-8 items-center justify-center rounded-full bg-black/25 select-none touch-manipulation active:bg-black/40";
  return (
    <div className="flex items-center gap-2">
      <button type="button" {...down} aria-label={`${who}: ${label} down (hold for 5)`} className={btn}>
        <Icon name="minus" className="h-4 w-4" />
      </button>
      <span
        title={label}
        aria-label={`${label} ${value}`}
        className={"flex min-w-[4.5rem] items-center justify-center gap-1.5 rounded-full px-2 " + (lethal ? "bg-black text-red-300" : "")}
      >
        {icon}
        <span className="font-life text-xl font-black tabular-nums">{value}</span>
      </span>
      <button type="button" {...up} aria-label={`${who}: ${label} up (hold for 5)`} className={btn}>
        <Icon name="plus" className="h-4 w-4" />
      </button>
    </div>
  );
}

/** How long a sword stays open for −/+ after the last tap. */
const CMDR_OPEN_MS = 3000;

/**
 * Commander damage from every opponent in one line: a sword in their color and
 * the damage (red at 21). Tap a sword to change it - it opens into − n + on its
 * own (so it fits the smallest seats) and closes a few seconds after the last
 * tap, or when its sword is tapped again. Opening first means a stray tap never
 * changes anyone's damage.
 */
/**
 * One sword per opposing commander, in that seat's color: a seat with partners
 * gets two (the second marked ²), each counting to 21 on its own.
 */
function CmdrStrip({
  others,
  values,
  values2,
  who,
  onCmdr,
}: {
  others: { index: number; name: string; color: ColorKey; partners?: boolean }[];
  values: Partial<Record<number, number>>;
  /** Damage from each seat's second commander. */
  values2: Partial<Record<number, number>>;
  who: string;
  onCmdr: (from: number, by: number, second?: boolean) => void;
}) {
  type Sword = { index: number; second: boolean };
  const [open, setOpen] = useState<Sword | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const keepOpen = (sw: Sword | null) => {
    window.clearTimeout(timer.current);
    setOpen(sw);
    if (sw) timer.current = window.setTimeout(() => setOpen(null), CMDR_OPEN_MS);
  };
  // Tap = 1; hold = 5, repeating while held (like the counters). Each step keeps the sword open.
  const stepOpen = (by: number) => {
    if (!open) return;
    onCmdr(open.index, by, open.second);
    keepOpen(open);
  };
  const down = useHold(stepOpen, -1, 5);
  const up = useHold(stepOpen, 1, 5);
  const valueOf = (sw: Sword) => (sw.second ? values2[sw.index] : values[sw.index]) ?? 0;
  const label = (x: { name: string }, second: boolean) => `${x.name}${second ? "'s second commander" : ""}`;
  const sword = (v: number, second: boolean) => (
    <>
      <span className="relative">
        <Icon name="sword" className="h-3.5 w-3.5" />
        {second && <span className="absolute -top-1.5 -right-1.5 text-[9px] font-black leading-none text-white">2</span>}
      </span>
      <span className="font-life text-[15px] font-black text-white tabular-nums" style={v >= 21 ? { color: "#fca5a5" } : undefined}>
        {v}
      </span>
    </>
  );
  const step = "pointer-events-auto flex h-8 w-8 items-center justify-center rounded-full bg-black/25 select-none touch-manipulation active:bg-black/40";
  // Every sword on the strip: one per seat, two for a seat with partners.
  const swords = others.flatMap((x) => [{ ...x, second: false }, ...(x.partners ? [{ ...x, second: true }] : [])]);

  const o = open ? swords.find((x) => x.index === open.index && x.second === open.second) : undefined;
  if (o && open) {
    const v = valueOf(open);
    return (
      <div className="relative mt-1 mb-7 flex items-center gap-2">
        <button type="button" {...down} aria-label={`${who}: commander damage from ${label(o, o.second)} down (hold for 5)`} className={step}>
          <Icon name="minus" className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => keepOpen(null)}
          aria-label={`Commander damage from ${label(o, o.second)}: ${v}. Done`}
          className="pointer-events-auto flex items-center gap-1 rounded-full bg-black/45 px-2.5 py-1"
          style={{ color: colorHex(o.color) }}
        >
          {sword(v, o.second)}
        </button>
        <button type="button" {...up} aria-label={`${who}: commander damage from ${label(o, o.second)} up (hold for 5)`} className={step}>
          <Icon name="plus" className="h-4 w-4" />
        </button>
      </div>
    );
  }
  return (
    <div className="relative mt-1 mb-7 flex max-w-full flex-wrap justify-center gap-1">
      {swords.map((x) => {
        const v = valueOf(x);
        return (
          <button
            key={`${x.index}${x.second ? "b" : ""}`}
            type="button"
            onClick={() => keepOpen({ index: x.index, second: x.second })}
            aria-label={`Commander damage from ${label(x, x.second)}: ${v}. Tap to change`}
            className={"pointer-events-auto flex items-center gap-0.5 rounded-full px-1.5 py-1 " + (v >= 21 ? "bg-black" : "bg-black/35")}
            style={{ color: colorHex(x.color) }}
          >
            {sword(v, x.second)}
          </button>
        );
      })}
    </div>
  );
}

function Menu(props: Props & { onClose: () => void }) {
  const { player, others } = props;
  const head = "text-[11px] font-medium tracking-wide text-(--color-text-dim) uppercase";
  // A card shows at most `most` rows under the total (fewer at a bigger table); when it's full, only removing is offered.
  const most = maxTracked(others.length + 1);
  const full = trackedCount(player) >= most;
  const off = "border-(--color-border) text-(--color-text-dim) hover:bg-(--color-text)/10 disabled:opacity-35 disabled:hover:bg-transparent";
  const { show } = props;
  const manaOn = COUNTERS.some((c) => c.pip && player.counters[c.key] !== undefined);
  const ring = show.ring || !!player.ring;
  const blessing = show.blessing || !!player.blessing;
  const story = show.story || !!player.story;
  const emblems = show.emblems || !!player.emblems?.length;
  // The name field: typed here, saved when it's left (or Enter).
  const [draft, setDraft] = useState(player.name ?? "");
  const seat = seatName(others.length + 1, props.index);
  const isOffered = (k: CounterKey) => props.counters[k] !== false || player.counters[k] !== undefined;
  // Counters switched off in Settings stay one tap away: "More counters" lists them, and adding one switches it back on.
  const [more, setMore] = useState(false);
  const hidden = COUNTERS.filter((c) => !c.pip && !isOffered(c.key));
  const listed = COUNTERS.filter((c) => !c.pip && (isOffered(c.key) || more));
  // The custom counter being named (its picker shows under the grid).
  const [naming, setNaming] = useState<CustomKey | null>(null);
  const customDef = (key: CustomKey) => props.custom?.[key];
  return (
    <div className="absolute inset-0 z-10 overflow-y-auto overscroll-contain bg-(--color-bg-elev) px-3 pb-3 text-left text-(--color-text)">
      {/* Stays at the top while the menu scrolls, so x is always in reach. */}
      <div className="sticky top-0 z-10 -mx-3 mb-2 flex items-center gap-2 bg-(--color-bg-elev) px-3 pt-3 pb-2">
        {/* The player's name: tap to type one (blank goes back to the seat's name). */}
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => props.onName(draft)}
          onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
          placeholder={seat}
          maxLength={MAX_NAME}
          aria-label={`${seat}'s name`}
          enterKeyHint="done"
          className="min-w-0 flex-1 rounded-lg border border-(--color-border) bg-(--color-bg) px-2.5 py-1.5 text-sm font-medium text-(--color-text) placeholder:text-(--color-text-dim)"
        />
        <button type="button" onClick={props.onClose} aria-label="Close" className="rounded-full p-1 text-(--color-text-dim) hover:bg-(--color-text)/10">
          <Icon name="close" className="h-5 w-5" />
        </button>
      </div>

      <div className="space-y-3">
        {full && (
          <p className="rounded-lg bg-(--color-text)/10 px-3 py-2 text-xs text-(--color-text-dim)">
            Your card shows {most}, the most it can with {others.length + 1} players. Remove one to add another.
          </p>
        )}
        {(listed.length > 0 || hidden.length > 0) && (
        <section className="space-y-1.5">
          <div className={head}>Counters on your life card</div>
          <div className="grid grid-cols-2 gap-1.5">
            {listed.map((c) => {
              const on = player.counters[c.key] !== undefined;
              const extra = !isOffered(c.key);
              // A custom counter that hasn't been named yet: the tap names it (and adds it).
              const unnamed = !!c.custom && !customDef(c.key as CustomKey);
              return (
                <div key={c.key} className="flex items-stretch gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      if (unnamed) return setNaming(c.key as CustomKey);
                      if (on) return props.onRemoveCounter(c.key);
                      if (extra) props.onOfferCounter(c.key);
                      props.onAddCounter(c.key);
                    }}
                    aria-pressed={on}
                    disabled={!on && full && !unnamed}
                    className={
                      "flex min-w-0 flex-1 items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-sm " +
                      (on ? "border-(--color-text) bg-(--color-text)/15" : off) +
                      (extra ? " border-dashed" : "") +
                      (unnamed ? " italic" : "")
                    }
                  >
                    <CounterSymbol c={c} game={props} size={20} />
                    <span className="min-w-0 flex-1 truncate">{unnamed ? "Custom" : counterLabel(props, c.key)}</span>
                    {on && <Icon name="check" className="h-4 w-4 shrink-0" />}
                  </button>
                  {c.custom && !unnamed && (
                    // Rename it, or make it count something else.
                    <button
                      type="button"
                      onClick={() => setNaming(c.key as CustomKey)}
                      aria-label={`Change what ${counterLabel(props, c.key)} counts`}
                      className="flex items-center rounded-lg border border-(--color-border) px-1.5 opacity-60 hover:opacity-100"
                    >
                      <Icon name="pencil" className="h-3.5 w-3.5" />
                    </button>
                  )}
                  {c.icons && (
                    // Which symbol this counter shows, for a counter that offers a choice (none does today).
                    <span className="flex flex-col overflow-hidden rounded-lg border border-(--color-border)">
                      {c.icons.map((ic) => (
                        <button
                          key={ic}
                          type="button"
                          onClick={() => props.onCounterIcon(c.key, ic)}
                          aria-label={`Show ${c.label} as ${ic}`}
                          aria-pressed={counterIcon(props, c.key) === ic}
                          className={"flex flex-1 items-center px-1.5 " + (counterIcon(props, c.key) === ic ? "bg-(--color-text)/20" : "opacity-50 hover:opacity-100")}
                        >
                          <Icon name={ic} className="h-3.5 w-3.5" />
                        </button>
                      ))}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
          {naming && (
            <CustomPicker
              current={customDef(naming)}
              onPick={(def) => {
                props.onCustom(naming, def);
                if (player.counters[naming] === undefined && !full) {
                  if (!isOffered(naming)) props.onOfferCounter(naming);
                  props.onAddCounter(naming);
                }
                setNaming(null);
              }}
              onClose={() => setNaming(null)}
            />
          )}
          {hidden.length > 0 &&
            (more ? (
              <p className="text-xs text-(--color-text-dim)">Adding one of these also switches it on in Settings.</p>
            ) : (
              <button
                type="button"
                onClick={() => setMore(true)}
                className="w-full rounded-lg border border-dashed border-(--color-border) px-2.5 py-2 text-left text-sm text-(--color-text-dim) hover:bg-(--color-text)/10"
              >
                More counters: {hidden.map((c) => counterLabel(props, c.key)).join(", ")}
              </button>
            ))}
        </section>
        )}

        {(show.mana || manaOn) && (
        <section className="space-y-1.5">
          <div className={head}>Unspent mana</div>
          <div className="flex flex-wrap gap-1.5">
            {COUNTERS.filter((c) => c.pip).map((c) => {
              const on = player.counters[c.key] !== undefined;
              return (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => (on ? props.onRemoveCounter(c.key) : props.onAddCounter(c.key))}
                  aria-pressed={on}
                  aria-label={c.label}
                  title={c.label}
                  disabled={!on && full}
                  className={
                    "flex h-11 w-11 items-center justify-center rounded-lg border " +
                    (on ? "border-(--color-text) bg-(--color-text)/15" : "border-(--color-border) opacity-60 hover:bg-(--color-text)/10 hover:opacity-100 disabled:opacity-25 disabled:hover:bg-transparent")
                  }
                >
                  <Pip sym={c.pip!} size={26} />
                </button>
              );
            })}
          </div>
        </section>
        )}

        {(show.cmdr || tracksCmdr(player) || player.partners) && (
        <section className="space-y-1.5">
          <div className={head}>Commander damage</div>
          {/* This deck runs two commanders: every opponent's strip gets a second sword for this seat. */}
          <button
            type="button"
            onClick={() => props.onPartners(!player.partners)}
            aria-pressed={!!player.partners}
            className={
              "flex w-full items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-sm " +
              (player.partners ? "border-(--color-text) bg-(--color-text)/15" : "border-(--color-border) text-(--color-text-dim) hover:bg-(--color-text)/10")
            }
          >
            <span className="relative shrink-0">
              <Icon name="sword" className="h-5 w-5" />
              <span className="absolute -top-1 -right-1.5 text-[10px] font-black leading-none">2</span>
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate">My deck has two commanders</span>
              <span className="block text-xs text-(--color-text-dim)">Partners, a Background, a companion: each counts to 21 on its own</span>
            </span>
            {player.partners && <Icon name="check" className="h-4 w-4 shrink-0" />}
          </button>
          {/* One strip with every opponent; it doesn't use up counter space. */}
          <button
            type="button"
            onClick={() => props.onCmdrTracking(!tracksCmdr(player))}
            aria-pressed={tracksCmdr(player)}
            className={
              "flex w-full items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-sm " +
              (tracksCmdr(player) ? "border-(--color-text) bg-(--color-text)/15" : "border-(--color-border) text-(--color-text-dim) hover:bg-(--color-text)/10")
            }
          >
            <Icon name="sword" className="h-5 w-5 shrink-0" />
            <span className="flex shrink-0 -space-x-1">
              {others
                .filter((o) => !o.out)
                .map((o) => (
                  <span key={o.index} className="h-3 w-3 rounded-full ring-1 ring-(--color-bg-elev)" style={{ background: colorHex(o.color) }} />
                ))}
            </span>
            <span className="min-w-0 flex-1 truncate">From each opponent</span>
            {tracksCmdr(player) && <Icon name="check" className="h-4 w-4 shrink-0" />}
          </button>
        </section>
        )}

        {(ring || blessing || story || emblems) && (
        <section className="space-y-1.5">
          <div className={head}>{[ring && "Ring", blessing && "blessing", story && "story", emblems && "emblems"].filter(Boolean).join(", ").replace(/, ([^,]*)$/, " and $1")}</div>
          <div className="grid grid-cols-1 gap-1.5">
            {ring && (
            <button
              type="button"
              onClick={() => (props.onClose(), props.onRing())}
              className={"flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-sm " + (player.ring ? "border-(--color-text) bg-(--color-text)/15" : off)}
            >
              <Icon name="ring" className="h-5 w-5 shrink-0" />
              <span className="min-w-0 flex-1 truncate">The Ring</span>
              <span className="text-xs text-(--color-text-dim)">{player.ring ? `Tempted ${player.ring}×` : "Not yet"}</span>
            </button>
            )}
            {blessing && (
            <button
              type="button"
              onClick={() => props.onBlessing(!player.blessing)}
              aria-pressed={!!player.blessing}
              className={"flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-sm " + (player.blessing ? "border-(--color-text) bg-(--color-text)/15" : off)}
            >
              <Icon name="castle" className="h-5 w-5 shrink-0" />
              <span className="min-w-0 flex-1 truncate">City's blessing</span>
              {player.blessing && <Icon name="check" className="h-4 w-4 shrink-0" />}
            </button>
            )}
            {story && (
            <button
              type="button"
              onClick={() => props.onStory(!player.story)}
              aria-pressed={!!player.story}
              className={"flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-sm " + (player.story ? "border-(--color-text) bg-(--color-text)/15" : off)}
            >
              <Icon name="book" className="h-5 w-5 shrink-0" />
              <span className="min-w-0 flex-1 truncate">Enduring Story</span>
              {player.story && <Icon name="check" className="h-4 w-4 shrink-0" />}
            </button>
            )}
            {emblems && (
            <button
              type="button"
              onClick={() => (props.onClose(), props.onEmblems())}
              className={"flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-sm " + (player.emblems?.length ? "border-(--color-text) bg-(--color-text)/15" : off)}
            >
              <Icon name="emblem" className="h-5 w-5 shrink-0" />
              <span className="min-w-0 flex-1 truncate">Emblems</span>
              <span className="text-xs text-(--color-text-dim)">{player.emblems?.length || "None"}</span>
            </button>
            )}
          </div>
        </section>
        )}

        <section className="space-y-1.5">
          <div className={head}>This game</div>
          {/* Eliminated: the card dims and stops taking life taps; opponents stop tracking this seat's commanders. */}
          <button
            type="button"
            onClick={() => props.onOut(!player.out)}
            aria-pressed={!!player.out}
            className={"flex w-full items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-sm " + (player.out ? "border-(--color-text) bg-(--color-text)/15" : off)}
          >
            <Icon name="exit" className="h-5 w-5 shrink-0" />
            <span className="min-w-0 flex-1">
              <span className="block truncate">{player.out ? "Back in the game" : "Out of the game"}</span>
              <span className="block text-xs text-(--color-text-dim)">{player.out ? "Eliminated: tap to come back" : "Eliminated; frees the monarch or initiative if held"}</span>
            </span>
            {player.out && <Icon name="check" className="h-4 w-4 shrink-0" />}
          </button>
        </section>

        <section className="space-y-1.5">
          <div className={head}>Color</div>
          <div className="flex flex-wrap gap-2">
            {/* Two players can't share a color: one someone else has is dimmed, with their seat on it. */}
            {COLORS.map((c) => {
              const owner = others.find((o) => o.color === c.key);
              return (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => props.onColor(c.key)}
                  disabled={!!owner}
                  aria-label={owner ? `${c.label} (P${owner.index + 1} has it)` : c.label}
                  aria-pressed={player.color === c.key}
                  className={
                    "relative flex h-9 w-9 items-center justify-center rounded-full border-2 " +
                    (player.color === c.key ? "border-(--color-text)" : "border-transparent")
                  }
                >
                  <span className={"absolute inset-0 rounded-full " + (owner ? "opacity-30" : "")} style={{ background: c.hex }} />
                  {owner && <span className="relative text-[11px] font-bold text-white">P{owner.index + 1}</span>}
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
