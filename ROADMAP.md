# Booster Tutor — Roadmap

Original roadmap captured 2026-04-29. Reviewed 2026-07-31: **all 5 numbered items
below shipped** — kept here as a changelog. Live planning is now the
"Future / under consideration" section.

---

## ✅ Shipped (was the 2026-04-29 roadmap)

1. **Legal / fan-site disclaimer** — `Footer.tsx`: WotC Fan Content Policy link,
   IP disclaimer, Scryfall attribution. (No separate `/about`; footer covers it.)
2. **Configurable pack size** — `Controls.tsx` numeric input; `pack-generator.ts`
   default 15, bounds 1–40, proportional Color-Balanced scaling.
3. **Multiple cubes / user uploads** — `CubeManager.tsx` upload + paste,
   `CubeSelector.tsx` dropdown, in-browser Scryfall enrichment with progress bar
   (`scryfall-enrich.ts`), per-cube sessions, IndexedDB (`cubes`/`sessions`/
   `meta`/`inventories`), legacy localStorage migration.
4. **Mobile-first picking UX** — `Spotlight.tsx` enlarged view + card strip +
   Back/Pick + DFC flip; old confirmation modal removed.
5. **Pack-open flow: "this game" vs "new match"** — two buttons in `Controls.tsx`
   + `HelpTip.tsx` tooltip; explicit Reset kept.

Also shipped beyond the original list: **Inventory** (received/missing per cube),
**cloud sync** (`sync.ts` + `api/`), **cube archive / soft-delete**,
**CubeCobra import** (below).

## ✅ Shared public library + edit password (2026-09-18)

Replaced per-user sync codes with **one shared library** everyone can read.

- `src/lib/sync.ts` uses a fixed namespace (`boostertutor`) — no code to enter,
  no setup, and cubes survive a cleared browser because they live in Upstash.
- **Writes are gated server-side**: `POST /api/sync` requires the `x-edit-key`
  header to match the **`EDIT_PIN`** env var (constant-time compare). GET is
  open to anyone. A client-only gate would have been decorative — anyone could
  POST directly — so the check lives in the API.
- **Rate limited**: a short numeric PIN is only ~10k guesses wide, so wrong
  attempts are counted per IP in Redis — 10 failures locks that IP out for 15
  minutes, and a correct PIN clears the counter. That's what makes a memorable
  PIN safe here. Per-IP (not global) so a stranger can't lock the owner out.
- **Fails closed**: with `EDIT_PIN` unset the API returns 503 instead of
  leaving the library world-writable. **Set `EDIT_PIN` in Vercel or editing is
  impossible.**
- `EditAccess.tsx` (replaces `SyncSettings.tsx`) is the unlock panel; the cube
  manager hides add/rename/archive/refresh while locked.
- Drafting and pack-opening are never synced, so visitors can use the tool
  freely without touching the library.
- Deliberately not an account system. If the tool ever gets real users, that's
  the point to revisit multi-user.

## ✅ CubeCobra import (2026-09-18)

Import a cube straight from CubeCobra instead of uploading a list every time —
and re-pull it later in place.

- `src/lib/cubecobra.ts`: paste a cube URL or bare id → `/cube/api/cubeJSON/{id}`.
- Both CubeCobra API endpoints (`cubeJSON`, `cubelist`) send
  `access-control-allow-origin: *`, so this runs **entirely client-side — no
  serverless proxy**. (The `/cube/download/*` exports are NOT CORS-enabled.)
- Every CubeCobra card carries its `scryfall_id`, so the import skips the
  one-request-per-card enrichment and batches through Scryfall's
  `/cards/collection` (75 per request, CORS preflight verified). A 559-card cube
  costs ~8 requests instead of 559 — seconds instead of ~2 minutes, with exact
  printings.
- Cubes remember their `cubecobraId`; the cube list shows a **CubeCobra** badge
  and a **Refresh** button that re-pulls in place and reports `+added / −removed`.
- Duplicate printings are skipped (the app keys cards by `scryfall_id`), and
  unresolvable cards (CubeCobra custom cards) are reported as failures.

## ✅ Set review tab (2026-09-23)

A fourth tab: a searchable, filterable table of a podcast set review.

- Ships with **Reality Fracture** (set `fra`) commons & uncommons, graded by
  Marshall Sutcliffe and Luis Scott-Vargas on Limited Resources 872.
- Columns: card, mana cost (rendered as pips), type, rules text, rarity, a
  single grade, and a one-line note. Search across name/type/rules/notes;
  filter by rarity, colour, and "graded only"; sort by grade, name, cost or
  rarity. Defaults to grade, best first.
- **One grade, Luis first.** Luis is the primary reviewer; Marshall's grade is
  used when Luis didn't give one, with no marker in the table — Ari's call, the
  two are close enough in practice. Both grades stay in the data. 154 Luis, 27
  Marshall.
- **Sideboard is its own grade.** The show's two subgrades work differently:
  "build-around" modifies a letter, but "sideboard" replaces it, so a sideboard
  card renders **SB** and counts as graded.
- **Works on a phone.** Below `md` the table is replaced by a stacked card list
  (no horizontal scrolling) with its own sort control. Tapping a card anywhere
  opens its image; desktop keeps the hover preview and adds click-to-open.
- **Card facts come from Scryfall, not the transcript** — names, costs, rules
  text and rarity are authoritative rather than transcribed from speech. Only
  the grades and notes come from the review.
- Data is baked into `src/data/set-review-fra.json` at authoring time, and the
  tab is lazy-loaded so that file stays out of the initial bundle.
- `scripts/build-set-review.mjs` regenerates the data file from Scryfall plus
  `scripts/set-review-grades-fra.json`; its header documents the chunked LLM
  extraction that produced the grades.

**Coverage: 181 of 195 cards graded.** The 14 without a grade are all
legitimate: 5 basic lands and the 5 "Commons" lands are never discussed on the
show, and 4 cards (Refute Destiny, Semester Foreseer, Artifist Acumen, Living
Library) were discussed but never given a letter grade. Cards are left
ungraded rather than having a grade inferred from tone. The five "Annex" lands
were graded as a cycle ("they're all the same") and share that grade.

### Offline / installable (PWA)

Built for using the set review at a prerelease, where venue wifi is unusable.

- `vite-plugin-pwa` generates a manifest + Workbox service worker.
  `registerType: 'autoUpdate'`, so a deploy refreshes the app on next visit
  rather than pinning people to a stale build.
- The precache covers the app shell **and the set-review data chunk**, so the
  whole table — grades, rules text, notes — works with no connection.
- `navigateFallbackDenylist: [/^\/api\//]` keeps the SW from ever handing the
  SPA shell back for an API call. Sync failing offline is already handled.
- Card images are the one thing that can't be precached (~15 MB), so
  `src/lib/offline.ts` + `OfflinePanel.tsx` let you pull the whole set down
  deliberately while on wifi. It writes straight into the same `scryfall-images`
  cache the SW reads from, so it works even before the SW takes control.
- Icons are generated by `scripts/make-icons.mjs`, which hand-rolls the PNGs so
  the repo doesn't need an image toolchain for three flat images.

Verified by stopping the server and reloading: the app booted, all 195 rows
rendered, and a cached image served — while `/api/sync` correctly failed
instead of being served a stale shell.

### Real mana symbols

- `scripts/build-mana-symbols.mjs` pulls Scryfall's official symbol SVGs for
  exactly the symbols present in the set-review data and writes
  `src/data/mana-symbols.json` as inline `data:` URIs (23 symbols, ~75 KB).
- Inlined rather than hotlinked **because of the offline requirement** —
  runtime requests to `svgs.scryfall.io` are precisely what fails at a
  prerelease. Anything not baked in falls back to the old lettered disc.
- Colour filter buttons use the real symbols for WUBRG; multicolour is a gold
  disc (there's no official multicolour symbol) and colourless stays a plain
  disc, which covers lands and artifacts fine.

### Stale-chunk recovery (found while testing the PWA)

Asset filenames are content-hashed, so after a deploy a tab still running the
previous build — or one served from the old service-worker precache — can try
to lazy-load a chunk that no longer exists. Observed live: a 404 on the old
`SetReview-*.js`, a rejected dynamic import, and a blank page.

`src/main.tsx` listens for `vite:preloadError` and reloads once, picking up the
new `index.html` and assets. A 15-second cooldown in `sessionStorage` prevents
a reload loop if the chunk is genuinely gone.

A second, subtler version of the same problem: the worker uses `skipWaiting` +
`clientsClaim`, so a new build activates and claims open tabs — but **claiming
a page does not reload it**. The tab keeps running whatever the old worker
served, which is how `/set-review` could load a build that predated routing and
silently show the default tab. `main.tsx` also listens for `controllerchange`
and reloads when a new worker takes over, guarded by whether the page had a
controller at startup so a first-ever install doesn't refresh itself.

### Per-tab URLs

Each tab has a real path, so views can be linked and bookmarked:
`/` (packs), `/rotisserie`, `/inventory`, `/set-review`.

- `src/lib/routes.ts` is a hand-rolled path<->tab map. No router dependency:
  four static routes, no params, no nesting. `App.tsx` seeds the tab from
  `location.pathname`, pushes state on tab change, and listens for `popstate`
  so back/forward work.
- `vercel.json` rewrites unknown paths to `index.html`, excluding `/api/` so
  the serverless functions still resolve.
- Offline deep links work too — the service worker's `navigateFallback` serves
  the precached shell, verified by loading `/set-review` with the server
  stopped.

### Print view (`/set-review/print`)

A condensed reference for use at the table, asked for by a friend who wanted
"as condensed as possible, no need for what's on the card".

- Grade, name, mana cost and the comment only — no rules text, no images.
  Grouped into colour sections (W/U/B/R/G/multicolour/colourless), ordered by
  mana value ascending within each.
- Toggles for comments and graded-only; defaults to graded-only (185 cards).
- Sortable within each colour: mana value, grade or name, with a direction
  toggle. Each key picks the direction that reads as "best first" when
  selected. Equal keys fall back to mana value then name, so grade order
  stays scannable (all the B's ordered cheap to expensive).
- **"Page per colour" toggle**, because the two people using this want opposite
  things — one likes a page per colour as a reference, the other wants the
  fewest pages possible. It changes the structure, not just a break rule:
  - *off (default, fewest pages)*: every colour flows through one shared
    two-column stream, so a section starts wherever the last one ended.
  - *on*: each section gets its own two-column block and
    `break-before: page` — except the first, or you get a blank leading page.
    Columns live on the section's list so the forced break lands on a normal
    block rather than inside a multi-column flow, where browsers are
    inconsistent.
- `break-inside: avoid` applies to individual entries only, so a single card
  never splits; headings use `break-after: avoid` so they aren't orphaned.
- The title block is screen-only (`print:hidden`) — on paper it consumed a page
  of its own.
- The app shell is a `min-h-screen` flex column for the screen, which fragments
  badly across printed pages; `print:block print:min-h-0 print:p-0` collapses it.
- **The whole theme flips light for print** by overriding the CSS variables in
  a single `@media print` block in `index.css`, rather than per-component print
  rules. App chrome (header, tabs, footer) is `print:hidden`.
- Mana pips are `<img>` data URIs, so they still print when the browser's
  "background graphics" option is off — CSS-background pips would vanish.
- Split cards show the front face for both name and cost, so the two agree.

## ✅ Cube export (.txt) + pancake draft file (2026-09-18)

Export any cube as plain text from Manage cubes → **Export** (read-only, so it
works whether or not editing is unlocked).

- `src/lib/cube-export.ts` + `CubeExport.tsx`.
- **Cube list**: `1 Name (SET) 123` per line — Draftmancer / MTGO / Cockatrice,
  and round-trips through our own paste importer. Double-faced cards export as
  their front face, which is what deck-list tools expect.
- **Pancake draft file**: the same list wrapped in Draftmancer's custom card
  list format with a `[Settings]` block that configures the format outright.

### How pancake maps onto Draftmancer

Pancake (Joost Vunderink, 2013) is a 2-player pick-and-burn cube format:
11-card packs; per pack the opener picks 1, passes, the opponent picks 2 and
burns 2, passes back, and the opener picks 2 and burns the last 4.

Draftmancer has **no** Pancake mode, but its `boosterSettings` accepts a
sequence of pick/burn phases per booster, and with two players a pack changes
hands after every phase — which *is* the swap. So it falls out as:

```
"boosterSettings": [{ "picks": [1,2,2], "burns": [0,2,4] }, ...]
```

5 picked + 6 burned = an 11-card pack, with `[Pancake(11)]` setting pack size
and `boostersPerPlayer: 9` (clamped down for cubes smaller than 198 cards).

---

## ✅ Cards and rules keep themselves current (2026-11-02)

New sets reach the offline card list and the judge's Comprehensive Rules without a code push.

- Both are fetched at build time (`build-card-db.mjs`, `fetch-cr.mjs`). `write-data-version.mjs`
  then records what the build got: card-db build time, Scryfall's card count, the CR file URL
  (`public/data-version.json` for the app, `data/data-version.json` for the function).
- The daily cron (`api/keepalive.ts`, shares the keep-alive so the Hobby cron limit isn't an issue)
  runs `api/_data-refresh.ts`: if Wizards' rules page links a new CR file, Scryfall's card count
  changed (new previews), or the build is over 14 days old, it POSTs the project's Vercel Deploy
  Hook (env `DEPLOY_HOOK_URL`, one per Vercel project: Booster Tutor and LifeTutor each rebuild
  themselves). At most one rebuild per project per 20 hours (Redis key per `VERCEL_PROJECT_ID`).
  The cron's JSON answer says what it decided (`current` / `rebuilding` / `waiting` / `no-hook`).
- Devices that downloaded the offline database check `/card-db/index.json` when the app opens (at
  most every 12 hours, online, not on Data Saver) and download a changed database in the background
  (`refreshDbIfNewer` in `lib/card-db.ts`), and again when the phone comes back online or changes network.
  **Wi-Fi only** (Ari, 2026-11-02): on by default, a checkbox under the card database in Settings turns it
  off. Uses Chrome's `navigator.connection.type`; where the browser won't say (iPhone, Firefox) a touch
  device waits and a computer goes ahead (`networkAllows`). The CHECK (the small index) runs on any
  connection; only the download waits. A newer database found but not downloaded is remembered
  (`booster-tutor-card-db-newer`) and shown as a notice (`CardDbNotice`: "New cards are out" + Update now) on
  the life counter's Look up a card and the Look up tab's other-cards box; nothing shows there otherwise.
  The panel with the settings lives only in Settings (Booster Tutor's Settings sheet; LifeTutor's Settings
  page via `CardDbSettings`, and LifeTutor runs `useCardDbAutoUpdate` too).
- **Updates download only what changed** (Ari, 2026-11-02). The database is ~220 parts under
  `/card-db/`, one per month of first printing (`scripts/lib/card-db-parts.mjs`), each named by a hash of
  its content, plus `index.json` (parts, gzip sizes, and a `version` hashed from them). A phone fetches
  only the part files it lacks, writes the index last, then deletes parts no longer listed. "Newer"
  means a different `version`, not a later build time: before this, every deploy (any code push)
  made every phone re-download the whole 4 MB. Measured against the Oct 11 database (358 new cards,
  8 changed): 0.2 MB by month vs 1.4 MB by year vs 4 MB whole. The notice and Settings show the
  update's real size ("Update (~50 KB)"); with nothing waiting the button is "Check for updates".
  Phones holding the old one-file `/card-db.json` keep reading it and move to parts on their first
  update (a full download, once).
- Not covered: Set grades for a new set are still a manual build (`build-set-review.mjs`).

---

## ✅ "Did you mean ...?" in card searches (2026-11-02)

When no card's name contains what was typed, the search offers the closest names as a line under
the box ("Did you mean **Lightning Bolt**? Or ..."); tapping one opens the card.

- Offline database: `lib/fuzzy.ts` (normalize: no accents/apostrophes; edit distance with neighbour
  swaps; 0 typos up to 3 letters, 1 up to 5, 2 up to 9, then 3; also matched against the START of
  longer names while typing (+0.5), and each face of split/double-faced cards; reprints whose face
  repeats a name are de-duplicated). `didYouMean()` in `lib/card-db.ts` builds the index once per
  database (~25 ms) and runs after a 200 ms typing pause (`useSettled`), ~2-20 ms per search on a PC.
  `searchDb` now returns `named` (any name contains the text, on screen or not) so an exact cube hit
  on the Look up tab never triggers a guess.
- No database: Scryfall's `/cards/named?fuzzy=` when autocomplete returns nothing
  (`scryfallFuzzyName`).
- Where: the life counter's Look up a card (both apps) and the Look up tab's other-cards box.

---

## ✅ Commit changes to Cube Cobra and Moxfield (2026-11-07)

Ari: "a way to commit changes that updates Cube Cobra and Moxfield". Neither site lets an app
edit a list (Cube Cobra: read-only public JSON; Moxfield: no official API, sign-in bot-gated),
so My cube → **Commit changes** (`components/CommitChanges.tsx`, `lib/cube-commit.ts`) prepares
what each site's own import takes:

- **Cube Cobra:** reads the live cube JSON, applies the decisions (every copy of a Cut out, each
  Add in as its chosen printing, else its default; printing looked up on Scryfall) and downloads
  a CSV for List → Edit → Import → **Replace with CSV Upload**. From Cube Cobra's source: replace
  is a diff keyed on set + collector number, so the unchanged rows (written exactly as Cube Cobra
  has them, from the JSON's `details`) are left alone with their status and tags; a board missing
  from the file is EMPTIED, so every board goes in (Ari's has `basics`). Its Confirm Import page
  is the check before saving. Refuses to write if a card has no printing (it would be removed).
- **The loop closes by itself:** the build records `mine: {cubeId, hash}` (listHash of the
  mainboard Oracle ids) in data-version.json, and the daily check (`_data-refresh.ts`, Booster
  Tutor only) compares the live cube's hash and rebuilds when it changed, so the adds then read
  Keep and the cuts leave.
- **Moxfield:** a names checklist's cards not ticked (flagged ones count as still to come) as
  "1 Name (SET) 123" lines for the deck's Bulk Edit; the deck link defaults to the pauper
  "still missing" list and is remembered per device.

## ✅ Checklists (2026-11-07)

Ari, receiving the CubeOrdering orders: tick off cards coming in and cards going out, several
checklists, each keeping its progress. The My cube → Checklists page (route `/inventory`, was the
Collection checklist) lists:

- **Each uploaded cube's collection** (the old received/missing marks, `Inventory.tsx`, unchanged).
- **Checklists made here** (`lib/checklists.ts`, `components/Checklists.tsx`): a name plus where
  the cards come from. Cube review sources follow the decisions live (Coming in = Add, Going out =
  Cut, Maybes, The cube after changes, The cube as it is), so a new Add appears by itself and a
  tick stays with its card; or a pasted list of names (counts, set codes, `*F*` and section
  headers tolerated; keyed by front-face name, pictures from the Cube review cards, then the
  uploaded cubes).
- Per card: tap = got it, the flag = a problem (wrong printing, damaged, missing). Filters To do /
  Done / Problems / All, search, sort A–Z or by colour. Rename, Start over (clears that list only),
  Delete (a stamped tombstone).
- **Order files and what to expect** (same day): "Open a file…" reads the CubeOrdering card-by-card
  CSV (quoted commas; Cube, Qty, Source, Printing, Condition columns), a store cart snapshot
  (`qty|Name [num] [Set]|cond|...`; Topdeck Hero's price tier isn't a condition) or an MPC order XML
  (fronts, copies = slots); plain lists keep `(SET) 123` and `*F*` as the printing. A file with
  several cubes or sources shows chips to drop any (one file -> one checklist per box). Each row
  shows "×7 · The Hobbit #173 · NM · Face to Face"; search covers it; sort by Source groups by box.
  Details are stored on the list (`source.details` by nameKey). `scripts/check-checklist-import.ts`
  parses the real CubeOrdering files as a check (2026-11-07: CSV 289 cards / 305 copies, F2F order
  218 copies, MPC 72).
- Stored as one stamped map (`l:<id>` lists, `m:<id>:<card>` marks) and synced per entry by the
  account sync (new kind `checklists` in `user-sync.ts` and `api/userdata.ts`), so ticking on two
  devices at once keeps both.

## ✅ Judge: game rules only, and a test set (2026-11-03)

Ari: the judge is for card interactions at the table, not tournament policy.

- **Scope.** The topic check (`api/_judge-guard.ts`) sorts questions into MAGIC / POLICY / OTHER.
  POLICY (penalties, infractions, MTR/IPG/JAR, REL) gets a fixed reply pointing at the event's
  judge, uses no ruling and isn't counted as a refusal. The judge's prompt has no tournament
  section; its web search is limited to magic.wizards.com (new sets' release notes, fresh bans).
- **Fixed on the way:** Haiku 5.5 thinks by default and used up the check's 5-token reply, so
  some real questions were refused as off-topic. Thinking off; only an explicit OTHER refuses.
- **Sources:** every official ruling on a card (was the newest 20), and the CR's table of
  contents in the prompt (`crIndex` in `api/_cr.ts`: sections plus keyword numbers), since
  numbers move between versions.
- **Test set:** `tests/judge-eval/questions.json`, 50 questions (10 marked `hard`: several cards
  or rules at once, a rule that changed recently, a follow-up that needs a new lookup), each with
  the facts a right answer must state, checked against the CR and current rulings. Free runs:
  Claude Code subagents given `scripts/print-judge-prompt.ts` and `scripts/judge-brief.ts`, graded
  by a separate subagent. Real-judge runs: `scripts/judge-eval.ts` (local handler, key in
  `.env.local`, `--budget` cap), only a handful at a time (Ari: ~$1). Results in `runs/`.
  First results: 40/40 free, 10/10 real ($0.57); the set was too easy, hence the hard batch.

---

## ✅ Life counter: names, partner commanders, the Enduring Story (2026-11-03)

For handing the counter to friends (Ari). All in the player's ⋯ menu:

- **Names.** The menu's header is a name field (blank = the seat's name: You/Opponent or P1-P6).
  `Player.name`, kept from game to game like the color; `playerName(game, i)` everywhere a seat
  is named, history lines included. Not a game action (no history entry).
- **Two commanders.** "My deck has two commanders" on a player's own menu (`Player.partners`,
  also kept game to game). Every opponent's commander-damage strip then shows a second sword
  (marked ²) for that seat, with its own count to 21: `Player.cmdr2[from]`, `changeCmdr(...,
  second)`, history entries carry `second` and never merge with the first commander's.
- **The Enduring Story** (storied: three permanents that are artifacts, Sagas and/or legendary):
  a marker like the city's blessing (`Player.story`, `setStory`, the rose book icon above the
  total, a toggle in the menu, a tracker switch in Settings).

- **Two custom counters** (same day): tickets and rad are gone (stripped from saved games in
  `parseGame`); in their place two *Custom* tiles. Tapping one opens a picker in the menu:
  presets (Treasure, Food, Clue, Blood, Map, Powerstone, Prowess) or any name with any of the
  symbols; `Game.custom[custom1|custom2] = {name, icon}`, kept for the next game like the poison
  symbol; `counterLabel()` / `counterIcon()` resolve them everywhere (card rows, menu, history).
  The grid stays even at eight. Energy now shows the official {E} symbol (Scryfall, inlined by
  `scripts/build-mana-symbols.mjs` like the mana pips) instead of a generic bolt.

- **Eliminated players** (same day): "Out of the game" in the ⋯ menu (`Player.out`, `setOut`, a
  history entry so undo works). The card dims, its life taps are off, an "Out of the game" pill
  sits above the total, opponents' commander-damage strips drop that seat, the monarch picker skips
  it, and going out releases the monarch or initiative if held (the rules pass it to the active
  player, whom the counter doesn't track). A new game starts everyone in.
- **Round timer** (same day): a clock in the tray (`Game.timer`, `startTimer`/`pauseTimer`/
  `resetTimer`/`setTimerLimit`, not in history). The sheet has start/pause/reset and a countdown
  (20/30/50/60 min, kept for the next game); while it runs a small pill under the middle button
  shows the time on every screen; a countdown turns red and buzzes once at zero and keeps counting
  past it. Settings switch `timer`.
- **Four custom slots** (same day): custom3/custom4 (off by default), Tickets and Rad as presets,
  Powerstone dropped.
- **The camera cutout** (same day, Ari asked for per-phone handling): the table is laid out below
  `env(safe-area-inset-top)` (every seat the same height, the middle button in the middle of them)
  and the top seats reach up behind the cutout on their own (`topEdge`: the card grows upward by
  the inset and pads its contents by the same). So every total sits the same distance from the
  middle button whatever the phone's cutout; a browser tab (inset 0) is unchanged. The web only
  ever learns the strip's height, not where the hole is; nothing matters in that strip anyway.

## Future / under consideration

### A. Rotisserie draft mode  *(REMOVED 2026-10-12 at Ari's request; kept below as history)*

A multiplayer, full-information draft from the whole cube: no packs, one card per
turn, snake order, every pick public. See **`docs/ROTISSERIE_DESIGN.md`** for the
full design. Summary:

- **Server-authoritative** state (unlike the rest of the app, where local IDB is
  the source of truth) — the shared pool + turn order can't live on one client.
- Reuses the existing **sync-code / Upstash Redis** backbone as the draft's
  join mechanism.
- Requires **atomic pick-claim** (a Redis Lua script: verify it's your turn →
  verify card unclaimed → claim → advance the snake pointer, all in one op) so
  two players can't grab the same card.
- Phased: **✅ Phase 1 = local hotseat** (pass-and-play, no server — SHIPPED
  2026-07-31) → **✅ Phase 2 = networked async** (join by code, poll for state —
  BUILT 2026-07-31, pending a deploy smoke-test on Vercel + Upstash; the
  networked path can't run under local `npm run dev`).
- Explicitly reverses the old "multi-user / draft mode = out of scope" call.

**Phase 2 (built):** a "Pass & play" / "Online" toggle in the Rotisserie tab.
Server-authoritative: `api/draft.ts` (create / poll-state / cube / pick / undo)
with an **atomic Lua pick-claim** (verify turn → verify unclaimed → claim →
advance cursor) + Lua undo; `api/_redis.ts` draft keys/meta. Client:
`src/lib/rotisserie-net.ts` (draft API + per-code "my seat" / resume storage),
`RotisserieOnline.tsx` (create / join-by-code / seat-pick / resume),
`RotisserieOnlineBoard.tsx` (2.5s polling, turn identity, pick/undo). The local
and online boards share the extracted presentational `DraftBoardView.tsx`.
Trust model: no auth; seat identity is local (localStorage), snake order is
enforced server-side by the Lua script.

**Phase 1 (shipped):** a "Rotisserie" tab. `src/lib/rotisserie.ts` (snake-order
logic + localStorage persistence per cube), `RotisserieLobby.tsx` (players 2–8,
names, cards-per-player), `RotisserieBoard.tsx` (turn banner, per-seat piles,
full-cube grid with claimed cards greyed + owner badge, search/hide-drafted
filters, claim-confirm modal, undo, new-draft), `Rotisserie.tsx` (container).
Wired into `App.tsx` as a third tab. Draft survives page reload.

**Phase 1 review pass (also shipped):** drafted cards brighten to full opacity
on hover (name shows as a tooltip); clicking any seat pile "focuses" that
player — the grid filters to just their drafted cards for easy async review,
with a "Show whole cube" reset.

### Phase 2 follow-on: export deck lists

Once players are on separate machines (Phase 2), each person needs to export
their picked cards for a client. Support **MTGO / Cockatrice** plain-text `.txt`
format (lines like `1 Ancestral Recall`) — a per-seat "Export" button that
downloads or copies the list. (Trivial to add for local hotseat too; deferred
per Ari's sequencing — do it with/after Phase 2.)

### B. Per-cube power tagging

Power-Weighted generation mode is removed from the UI (`GenerationMode` is only
`"random" | "color-balanced"`). Likely future direction: make tier data a
per-cube property set during upload (optional column or a tagging step), and only
expose Power-Weighted for cubes that carry tier data.

### C. Life counter as its own store app  *(potential — researched 2026-10-29, not started)*

The idea: the life counter as a standalone app on Google Play and the App Store, with
a home screen ("New game": players, starting life, format) instead of opening inside
Booster Tutor. The Judge becomes a paid add-on (Ari's first guess: ~$5/month for ~100
rulings). Research notes, not a plan yet:

**Spinning it off is mostly packaging, not a rewrite.** The counter only depends on
`LifeCounter`, `LifePanel`, `lib/life.ts`, `dungeons`, `emblems`, `dice3d` (three.js),
`coin-art`, `Icon`, `Sheet`, `ManaCost`, `use-back-to-close`. Game state is already local.
Judge and card search are lazy-loaded and need the server (`api/judge`, `api/card-search`).
Likely shape: a second Vite entry in this repo, wrapped with Capacitor (same React code in
a native shell), plus native touches (keep-awake, haptics, orientation, status bar).

**Store work, roughly in order of effort:**
- *Accounts + payments* (only needed for the paid Judge): the invite-link/PIN sign-in
  isn't fit for the public. Needs real sign-in (Sign in with Apple if Google sign-in is
  offered), in-app account deletion (Apple 5.1.1(v)), in-app purchase for the
  subscription on both stores (Apple 3.1.1; RevenueCat is the usual shortcut), and the
  server checking the entitlement before each ruling.
- *iOS builds need a Mac* (or a cloud Mac: Codemagic / GitHub Actions macOS runners).
  Apple Developer $99/yr. Google Play $25 once.
- *Google Play, new personal account:* 12 testers opted in for 14 days of closed
  testing before production unlocks (organisation accounts are exempt but need a D-U-N-S).
- *Listing paperwork:* privacy policy URL, Apple privacy labels / Google data-safety
  form, age rating, screenshots. AI-specific: disclose that questions go to a
  third-party AI (Apple 5.1.2(i)), plus a way to report bad answers (Apple 1.2 / 4.7).
- Apple's "not just a website" rule (4.2) shouldn't bite: a life counter is app-like,
  and dozens are already listed (Lotus, Life Counter Magic, Dragon Counter...).

**Money:** the Judge costs ~7–12¢ per ruling on Opus 5.5, so 100 rulings ≈ $7–12 of API
spend against $5 minus the store's 15% (small-business rate) ≈ $4.25. As guessed, heavy
users lose money. Options: fewer rulings per tier (~30–40), a cheaper model for the paid
tier (test quality first), or credit packs. Comparables: MagicJudge (iOS) Pro plans
$7.99 / $14.99 / $29.99; StackCaster credit packs from $5; Ask Judge has a "Pro" tier.

**Legal (not legal advice — get a short IP-lawyer read before charging):**
- *Wizards Fan Content Policy:* fan content "must be free"; "You can't require payments
  ... subscriptions ... to access your Fan Content"; sponsorships, ads and donations are
  allowed; Wizards can revoke at any time. The Wizards Terms say the policy "only
  permits noncommercial activities". A paid Judge built on the Comprehensive Rules and
  Oracle text is the part that conflicts. Plenty of store apps charge anyway (unlocks,
  ad removal, AI judge plans), but that's tolerance, not permission.
- *Scryfall:* the data is free "under the Wizards Fan Content Policy" and may not be
  paywalled. Card search must stay free, image credits stay visible, and the app must
  add value beyond repackaging.
- *Trademarks:* no "MTG" / "Magic: The Gathering" or Wizards logos in the app name or
  icon (Apple 5.2.1 rejects these, and the Fan Content Policy bars logos/trademarks).
  Use our own name plus the unofficial-fan-content disclaimer.
- The life counter itself is low-risk: life totals and dice aren't Wizards IP. The
  Wizards material in it (mana symbols, emblem/dungeon text, "Monarch") is ordinary fan
  use as long as it's free.
- *Lowest-risk model:* everything free, including a monthly Judge allowance, with an
  optional supporter subscription/tip that raises the allowance (the Lotus / MTJudge
  pattern). Still ambiguous under "can't require payment to access", hence the lawyer read
  (or written permission from Wizards).

### D. Life counter home screen + settings  *(later — Ari, 2026-11-01; cube work comes first)*

Independent of the store app (item C), and a step towards it. Today the Life tab drops straight
into a game with everything switched on. Instead:

- **An opening screen**: *New game* (players, starting life) and *Settings*.
- **Settings choose which trackers a player wants**: dungeons / the initiative, day/night, the Ring,
  the city's blessing, emblems, monarch, commander damage, the counter list. Most people don't care
  about dungeons or day/night; their tray and ⋯ menu should only show what they picked. The defaults
  stay as they are now for Ari.
- Per device (localStorage), since guests aren't signed in; signed-in players could sync it later.
- Ties into **access**: people who get only the life counter need a thought-through experience, not
  the owner's. What to give them beyond the counter (Judge? card search?) is still to decide.

---

### E. LifeTutor: the life counter for friends  *(built 2026-11-02; live at lifetutorapp.vercel.app)*

Why: Ari wants to hand the counter to his friend group. Decided 2026-11-02, revised the same day:

- **A standalone life counter, nothing else.** LifeTutor shows the home screen, the table and
  Settings, and that's all, even to the owner. No packs, decks or cube tools inside it (an
  earlier version opened the whole guest app from the home screen; Ari didn't want that).
- **The counter is open to anyone.** No sign-in to play: nothing of Ari's is exposed and
  nothing costs him. The game in progress survives a reload (localStorage). Card lookup by
  name is in the tray for everyone (it only talks to Scryfall from the browser).
- **The judge is the one thing an invite unlocks.** Signed out, the tray still shows the Judge,
  locked: a box explains it and points at Settings. Signing in lives at the foot of Settings
  (paste the personal link, or the owner PIN; a `/join#token` link signs in on the spot), with
  "Signed in as … / Sign out" once in. Same accounts, invites and per-guest judge limits as
  Booster Tutor (shared Upstash store).
- **Settings is its own page** (gear top-right on the home screen): the tracker switches, then
  the counter switches (which player counters the ⋯ menu offers; one already on a card stays),
  then the judge section. The home screen is just the table, New game and a first-visit
  welcome, centred on the screen both ways (2026-11-03).
- **Second entry, same repo, its own Vercel project.** `src/lib/app-flavor.ts` reads `VITE_APP`;
  `main.tsx` loads `TableApp` (LifeTutor) or `BoosterTutor` (AuthGate + App); `vite.config.ts`
  picks the manifest and icons (`public/lifetutor-*.png`) the same way. Locally
  `npm run dev:table` (reads `.env.table`; the desktop app's `lifetutor-dev` entry, port 5188).
  The Vercel project `lifetutorapp` builds this repo with `VITE_APP=table`, the same
  `ANTHROPIC_API_KEY` / `EDIT_PIN`, and the existing Upstash store connected.
- **On a laptop, LifeTutor sits in a drawn phone** (Ari, 2026-11-02: to try it on the PC as it
  looks on a phone). `TableApp` renders a 412×915 iframe of itself inside a bezel, scaled to fit
  the window, whenever the window is wide and has a mouse; inside the iframe the app renders
  plainly (`window.self !== window.top`), so it's a real phone viewport and nothing in the
  counter needs to know. Same origin, so the game and settings are shared with the plain view.
- **Light mode** (Ari picked "option B" from a mock-up canvas, 2026-11-02): Settings > Appearance =
  Follow phone / Light / Dark (`lib/appearance.ts`, `data-theme` on <html>, key
  `booster-tutor-appearance-v1`; LifeTutor only, Booster Tutor stays dark). Light tokens in
  `index.css` under `:root[data-theme="light"]`; new tokens `--color-accent-ink` (text on an
  accent button), `--color-table` (gutters), `--color-tray` / `--color-tray-ink` (the bar and
  its icons). The seats keep their colours and white numbers; the round tray button is white in
  both modes, its ring takes the gutter colour and it has a soft shadow. The seat menu, the
  dungeon map, the Ring and the emblem screens are all on tokens too (Ari: light mode across
  everything), with `--color-gold` for the monarch / coin / Ring gold (darker in light mode) and
  the accent standing in for the old lavender on the dungeon map.
- Shared pieces: `components/SignIn.tsx` (the form, used by Booster Tutor's gate and LifeTutor's
  Settings), `takeLinkToken` in `lib/auth.ts`, `LifeHome` / `LifeSettingsPage` in
  `components/LifeHome.tsx`. (Booster Tutor had its own Life tab until 2026-11-10; the life
  counter now lives only in LifeTutor, and /life on Booster Tutor goes to Play.)

Not changing: the Fan Content position (everything stays free), the owner-only cube tools,
the existing guest/admin screens. Later: store packaging = item C (Capacitor around this
entry), only if the friends use it.

**Fixed 2026-11-16 after a fake-friends test (Dana, Ben, Cara, Eli, Gus, Hana, Ivy):** Admin links
can point at LifeTutor (the default for a judge-only friend), because a Booster Tutor link
tapped first signs in there and is used up; LifeTutor says so when a link fails, and confirms
a sign-in ("Signed in as Hana. The judge is in the tray..."); the open tray is two rows of
48px buttons, 16px off the edges; the locked judge knows "signed in, no judge" from "signed
out", and a judge that finds the phone signed out says what to do and locks itself; the page
title and link previews say LifeTutor.

### F. A first-time walkthrough of the features  *(built 2026-11-16: components/LifeTour.tsx; install card lib/install.ts + components/InstallCard.tsx)*

The welcome card is four lines of text and most features are behind the round button or a
seat's ⋯, so a new friend never finds them. A short, skippable walkthrough the first time
LifeTutor opens (and again from Settings, "Show me around"): it starts a 2-player table and
points at the real controls, one step at a time with Next / Skip, a highlight around the
thing and the table dimmed behind it. Nothing it does changes the game. Seen once per phone
(like the welcome card); a later version can add "new since you last looked" steps.

The steps (Ari, 2026-11-16):

1. **Life:** tap the left half to lose 1, the right half to gain 1, hold for 10; the running
   "−3" beside the total.
2. **A seat's ⋯:** counters (poison, energy, commander tax...), commander damage (with
   partners), the seat's colour.
3. **The round button:** opens the tray; the X closes it.
4. **History:** every change, to check or fix a mistake.
5. **Dice and Chooser:** roll a die or flip a coin; pick who goes first.
6. **Cards:** look up any card, free (offline with the card database).
7. **Judge:** ask a rules question mid-game (or: it needs an invite, in Settings).
8. **Where the extras are** (a pointer, not how each works): Monarch, Day/night and the Timer
   in the tray; each seat's Dungeons button; the Ring, emblems, the city's blessing and the
   Enduring Story in a seat's ⋯; and Settings > On the table to switch any of them off.
9. **Home and Settings:** resume or start a new game; switch off unused trackers, light/dark.

Outside the game: a prompt to add LifeTutor to the home screen (full screen, works offline),
and a nudge toward the card database download in Settings.

Booster Tutor could get the same for My cube later, but LifeTutor's friends need it most.

### G. LifeTutor polish left from the 2026-11-16 test  *(fixed 2026-11-16)*

- Out of rulings: the judge's header says "No rulings left this month" (it kept the old count).
- "Looks wrong?" flags say which app sent them ("Kim from LifeTutor"), and Booster Tutor shows
  the owner "N judge rulings flagged" with Review (GET /api/admin?count=flags, FlagNotice).
- No "Owner? Sign in with your PIN" in LifeTutor (SignInForm ownerPin={false}); Ari signs his
  phone in with Admin's "Add one of your devices" link, switched to LifeTutor.
- The welcome card reads left-aligned; the resume button has a name ("Back to the table: life 20, 20");
  a looked-up card shows its text at once and its oldest art follows (it waited for both, 3-6 s).

### H. LifeTutor tournaments  *(roadmap drafted 2026-11-29 at Ari's request; not started; decisions below are Ari's to make)*

Run a whole event from LifeTutor: who's playing, seats for the draft, pairings each round,
results, standings with proper tiebreakers, a top cut, and each match played on the life
counter it already is. Built on what LifeTutor has: player names, the round timer, the judge,
invites, and the Upstash store + sync code Booster Tutor uses.

**Decisions first (they change the build):**

1. **Formats.** 1v1 matches (cube draft, sealed, constructed) only, or Commander pods
   (3-5 players, placement points) as well? *Proposal: 1v1 first, pods later (phase 6).*
2. **Phones.** One organiser phone runs everything (works offline, nothing to join), or every
   player's phone joins and sees its own pairing and reports its own result (needs internet and
   the server)? *Proposal: one phone first (phases 1-4), joining as phase 5; the event lives on
   the organiser's phone either way, and the server copy only mirrors it.*
3. **Match length.** Best of 3 needs a game score per match on the table (Ari declined a
   "best-of-3 match score" for plain games on 2026-10-16; in a tournament it's needed). Bo1
   option too?
4. **Who can change things.** Anyone at the event, or only the organiser (results, drops,
   re-pairs)? Proposal: players report, the organiser can fix anything, every change is undoable.
5. **Sign-in.** None to join (LifeTutor's rule, and the Fan Content Policy: no required sign-up
   for free content). Organiser features open to all, or behind an invite like the judge?

**Features:**

- **H1. Event setup.** Name, format, players (pick from a saved roster of regulars, or type new
  names), match length, round length (the timer's countdowns), number of Swiss rounds
  (suggested from the player count: 3 for 5-8, 4 for 9-16, 5 for 17-32), top cut (none, top 4,
  top 8). Can start with 2-64 players.
- **H2. Draft seating (cube / booster draft).** Random seats around the table, pods of 6-8 when
  there are more players (pods kept for pairings), pass direction per pack. Round 1 pairs across
  the table (seat 1 vs 5 in an 8-pod), the usual cube convention; or random.
- **H3. Swiss pairings (the engine).** By match points, never a rematch if avoidable, random
  within a points group, the bye (counts as a 2-0 win) to the lowest-ranked player who hasn't
  had one; late entries (join with a loss or zero), drops (no more pairings, results stay),
  table numbers, and the organiser can swap or re-pair by hand. Pure logic in `lib/tournament.ts`,
  tested hard (pure functions like `life.ts`).
- **H4. Results.** Per match: games won by each and draws (2-0, 2-1, 1-1, 1-1-1, intentional
  draw, a draw at time). Entered at the table phone or by the organiser; the round closes when
  every result is in (organiser can force it). Changing an old result redoes later standings.
- **H5. Standings and tiebreakers (Magic Tournament Rules, appendix C).** Match points 3/1/0;
  opponents' match-win %, game-win %, opponents' game-win %, each floored at 33%; byes left out
  of the opponents' figures. Shown after every round, with each player's record.
- **H6. Top cut.** Single elimination seeded from the standings (1 v 8, 4 v 5 ...), higher seed
  chooses to play or draw, the bracket on screen, a winner screen.
- **H7. Playing a match on the life counter.** From a pairing, "Play": the table opens as a
  2-player game with both names and the round's countdown; life resets between games, game wins
  show at the top of each card (1-0); at match end, "Report 2-1" fills in the result. Time
  called: the MTR's five extra turns, counted on the table.
- **H8. Event clock.** The organiser starts the round; every phone at the event shows the same
  countdown (one start time from the server, so phones agree), warnings at 10 and 5 minutes, then
  "Time: 5 turns".
- **H9. Joining from your own phone (if decision 2 says so).** A short event code and a QR on
  the organiser's screen; joining picks your name from the player list. You see your table,
  opponent, the clock, the standings; you report your match and your opponent confirms (or the
  organiser does). Live updates by polling the server every few seconds; the organiser's phone
  stays the source of truth and keeps working if the internet drops (it syncs when it's back).
  Server: `api/event.ts` + Redis keys per event, expiring after 30 days; same rate limits and
  "fails closed" habits as the other endpoints.
- **H10. Commander pods (if decision 1 says so).** Pods of 4 (3s or 5s to fit the count),
  random seats, points by placement or win/draw, re-podding that avoids repeat tables.
- **H11. Roster, history and sharing.** Saved regulars (names, colours) for quick setup; past
  events with final standings; each player's record and head-to-head; share the standings
  (image or text) to the group chat. A season / league table later, if wanted.
- **H12. Screens.** Events (current, past, "New event"); setup; seating; the round (pairings with
  table numbers and status, the clock); report result; standings; bracket; for a player: "my
  match". All at phone size first, readable across a table.

**Phases (each one usable on its own):**

1. **Swiss on one phone.** H1 (without the roster), H3, H4 by the organiser, H5, event clock on
   one phone. Enough to run a cube night.
2. **Matches on the counter.** H7, with game wins and Report.
3. **Draft seating and top cut.** H2, H6.
4. **Roster and history.** H11.
5. **Everyone's phones.** H8 across phones, H9.
6. **Commander pods.** H10.

**Testing:** unit tests for pairings and tiebreakers against worked examples (including the
MTR's), simulated events of 5 to 64 players with drops, byes and late entries (no rematches,
everyone paired, standings match a hand count), then a fake-friends run through the screens on
phone sizes like the 2026-11-16 LifeTutor test.

---

## Out of scope (still)

- Statistics / analytics.
- Authentication.
- ~~Multi-user / shared sessions~~ and ~~draft mode~~ — reconsidered; see item A.
