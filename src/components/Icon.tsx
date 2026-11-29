/** The handful of line icons the app uses (24px grid, stroke = currentColor). */
const PATHS = {
  play: <polygon points="7 4 20 12 7 20 7 4" />,
  cube: (
    <>
      <path d="M12 2.5 3.5 7v10l8.5 4.5 8.5-4.5V7z" />
      <path d="m3.5 7 8.5 4.5L20.5 7M12 11.5v10" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </>
  ),
  // Scales of justice, after Lucide's "scale" (ISC licence). Ari picked it for the Judge.
  scales: (
    <>
      <path d="m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z" />
      <path d="m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z" />
      <path d="M7 21h10M12 3v18M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2" />
    </>
  ),
  star: <polygon points="12 2.5 14.9 8.8 21.5 9.4 16.5 13.9 18 20.5 12 17 6 20.5 7.5 13.9 2.5 9.4 9.1 8.8" />,
  back: <path d="M15 18 9 12l6-6" />,
  chevron: <path d="m9 18 6-6-6-6" />,
  close: <path d="M18 6 6 18M6 6l12 12" />,
  filter: <path d="M4 6h16M7 12h10M10 18h4" />,
  gear: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.6 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </>
  ),
  check: <path d="M5 12.5 10 17 19 7" />,
  help: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17h.01" />
    </>
  ),
  history: (
    <>
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
      <path d="M3 3v5h5M12 7v5l3 2" />
    </>
  ),
  undo: <path d="M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />,
  dice: (
    <>
      <rect x="3.5" y="3.5" width="17" height="17" rx="3" />
      <path d="M8.5 8.5h.01M15.5 8.5h.01M12 12h.01M8.5 15.5h.01M15.5 15.5h.01" strokeWidth={2.6} strokeLinecap="round" />
    </>
  ),
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  // Who goes first.
  // Checkered (race start) flag: the pole, the flag's outline, and two rows of four squares, every other one filled (Ari's pick, option C).
  flag: (
    <>
      <path d="M5 21V3.5M5 4h14v9H5" />
      <path d="M5 4h3.5v4.5H5zM12 4h3.5v4.5H12zM8.5 8.5H12V13H8.5zM15.5 8.5H19V13h-3.5z" fill="currentColor" strokeWidth={0.6} />
    </>
  ),
  heart: <path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.1a4.3 4.3 0 0 1 7.5 2.7C19.5 15.4 12 20 12 20z" />,
  // Commander damage.
  sword: <path d="M14.5 17.5 3 6V3h3l11.5 11.5M13 19l6-6M16 16l4 4M19 21l2-2" />,
  // Counter symbols for the life counter.
  // The Phyrexian symbol (as on Phyrexian mana), Magic's usual mark for poison.
  phyrexian: (
    <>
      <circle cx="12" cy="12" r="5.5" />
      <path d="M12 2.5v19" />
    </>
  ),
  droplet: <path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z" />,
  // Energy: the card symbol's pointed shield with its bolt inside, simplified and drawn in line.
  energy: (
    <>
      <path d="M5.9 2.4Q12 3.8 18.2 2.4Q19.1 10.6 22.6 14.7Q16 16.6 12.2 21.9Q8.3 16.5 1.8 14.6Q5 10 5.9 2.4z" />
      <path d="M9.6 4.6h5.2l-3 5.7h5.9L12.4 19.6v-6.3l-6.6.2z" fill="currentColor" strokeWidth={0.8} strokeLinejoin="round" />
    </>
  ),
  bolt: <path d="M13 2.5 4.5 14H11l-1 7.5L19.5 10H13z" />,
  rad: (
    <>
      <path d="M10.5 9.4 7.75 4.64a8.5 8.5 0 0 1 8.5 0L13.5 9.4a3 3 0 0 0-3 0z" />
      <path d="M15 12h5.5a8.5 8.5 0 0 1-4.25 7.36L13.5 14.6A3 3 0 0 0 15 12z" />
      <path d="m10.5 14.6-2.75 4.76A8.5 8.5 0 0 1 3.5 12H9a3 3 0 0 0 1.5 2.6z" />
    </>
  ),
  coins: (
    <>
      <ellipse cx="12" cy="6" rx="7" ry="2.5" />
      <path d="M5 6v4c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5V6M5 10v4c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5v-4M5 14v4c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5v-4" />
    </>
  ),
  storm: (
    <>
      <path d="M7 16a4.5 4.5 0 0 1-.5-9 5.5 5.5 0 0 1 10.6 1.5A3.75 3.75 0 0 1 17 16" />
      <path d="m12.5 12-2.5 4h3l-2 4.5" />
    </>
  ),
  gauge: (
    <>
      <path d="M4.5 18a8.5 8.5 0 1 1 15 0" />
      <path d="m12 14 4-5" />
      <circle cx="12" cy="14" r="1.2" />
    </>
  ),
  ticket: (
    <>
      <path d="M3.5 7h17v3a2 2 0 0 0 0 4v3h-17v-3a2 2 0 0 0 0-4z" />
      <path d="M14.5 7.5v9" strokeDasharray="1.6 2" />
    </>
  ),
  crown: <path d="M3.5 8 7.5 12 12 5l4.5 7 4-4-1.8 10H5.3zM5.3 20.5h13.4" />,
  door: (
    <>
      <path d="M5 21V8a7 7 0 0 1 14 0v13M3 21h18" />
      <path d="M14.5 13.5h.01" strokeWidth={2.6} strokeLinecap="round" />
    </>
  ),
  // The back of a Magic card: the card, its oval, and the five mana orbs. Card search in the life counter.
  cardBack: (
    <>
      <rect x="5" y="2.5" width="14" height="19" rx="2" />
      <ellipse cx="12" cy="12" rx="4.6" ry="6.6" />
      <path d="M12 9.9h.01M14.3 11.6h.01M13.4 14.2h.01M10.6 14.2h.01M9.7 11.6h.01" strokeWidth={2.2} />
    </>
  ),
  // Day and night.
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
    </>
  ),
  moon: <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />,
  // The One Ring: a plain band seen at a slight tilt.
  ring: (
    <>
      <ellipse cx="12" cy="12.5" rx="8" ry="6" />
      <ellipse cx="12" cy="11.5" rx="5" ry="3.4" />
    </>
  ),
  // The city's blessing.
  castle: <path d="M4 21V9h3v2h2V9h2v2h2V9h2v2h2V9h3v12zM10 21v-4a2 2 0 0 1 4 0v4M3 21h18" />,
  // Custom counters: a treasure chest, food (an apple), a folded map, a powerstone, a prowess flame.
  // Treasure: a domed chest with two straps and a lock (Ari's pick, 2026-11-29).
  chest: (
    <>
      {/* One outline: the lid is as wide as the chest, its sides running straight down (Ari's "E1"). */}
      <path d="M3.5 11.5V10a5.5 5 0 0 1 5.5-5h6a5.5 5 0 0 1 5.5 5v9a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1z" />
      <path d="M3.5 11.5h17" />
      <path d="M7.5 5.4V20M16.5 5.4V20" />
      <rect x="10" y="10" width="4" height="5" rx="1" fill="currentColor" strokeWidth={1} />
    </>
  ),
  food: <path d="M12 7.5c-1.6-1.4-4-1.3-5.4.3C4.2 10.5 5 15 7.4 18.2c1 1.3 2 1.8 2.9 1.8.7 0 1.2-.5 1.7-.5s1 .5 1.7.5c.9 0 1.9-.5 2.9-1.8C19 15 19.8 10.5 17.4 7.8c-1.4-1.6-3.8-1.7-5.4-.3zM12 7.5V4.5M12 4.5c.8-1 2-1.5 3.5-1.5" />,
  map: <path d="m3 6 6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14" />,
  gem: <path d="M6 3h12l4 6-10 12L2 9zM2 9h20M8 3l4 6 4-6M12 9v12" />,
  flame: <path d="M12 2.5c.8 3 4.5 5 4.5 9.5a4.5 4.5 0 0 1-9 0c0-1.7.6-3 1.3-4.1.4 1.4 1.2 2.1 1.9 2.4.6-2.6.1-5.3 1.3-7.8z" />,
  pencil: <path d="M4 20h4L18.5 9.5a1.5 1.5 0 0 0 0-2.1l-1.9-1.9a1.5 1.5 0 0 0-2.1 0L4 16zM13 7l4 4" />,
  // The round timer.
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  // The Enduring Story: an open book.
  book: <path d="M12 7c-1.5-1.3-3.6-2-6.3-2H4v13.5h1.7c2.7 0 4.8.7 6.3 2 1.5-1.3 3.6-2 6.3-2H20V5h-1.7c-2.7 0-4.8.7-6.3 2zM12 7v13.5" />,
  minus: <path d="M5 12h14" />,
  plus: <path d="M12 5v14M5 12h14" />,
  exit: <path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M9 16l-4-4 4-4M5 12h11" />,
  refresh: <path d="M20 11a8 8 0 0 0-14.9-3.5M4 4v4h4M4 13a8 8 0 0 0 14.9 3.5M20 20v-4h-4" />,
  more: <path d="M5 12h.01M12 12h.01M19 12h.01" strokeWidth={2.8} strokeLinecap="round" />,
  // The life card's ⋯: bigger dots, so it stands out on the card.
  moreBold: <path d="M5 12h.01M12 12h.01M19 12h.01" strokeWidth={3.6} strokeLinecap="round" />,
  sparkle: <path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6" />,
  shield: <path d="M12 2.5 19.5 5.5v5.5c0 4.6-3.1 8.4-7.5 10.5-4.4-2.1-7.5-5.9-7.5-10.5V5.5z" />,
  // A planeswalker's emblem: a shield with a star.
  emblem: (
    <>
      <path d="M12 2.5 19.5 5.5v5.5c0 4.6-3.1 8.4-7.5 10.5-4.4-2.1-7.5-5.9-7.5-10.5V5.5z" />
      <path d="m12 7.6 1.3 2.7 2.9.4-2.1 2 .5 2.9-2.6-1.4-2.6 1.4.5-2.9-2.1-2 2.9-.4z" />
    </>
  ),
  columns: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M9 4v16M15 4v16" />
    </>
  ),
  cards: (
    <>
      <rect x="7" y="3" width="12" height="16" rx="2" />
      <path d="M5 7v12a2 2 0 0 0 2 2h9" />
    </>
  ),
  list: <path d="M9 6h11M9 12h11M9 18h11M4 6l1 1 1.5-2M4 12l1 1 1.5-2M4 18l1 1 1.5-2" />,
  summary: (
    <>
      <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
    </>
  ),
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, className = "h-5 w-5" }: { name: IconName; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {PATHS[name]}
    </svg>
  );
}
