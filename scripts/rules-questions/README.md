# How new Rules practice questions are made

Questions in `src/data/rules-practice.json` are never written live in front of the player.
Each batch goes through four checks before it is merged: the writer's own evidence, an
automatic check, a human-level read against the rules, and a blind check.

## Aim a batch at what was missed

`npm run practice-results` prints the owner's own results from the live database: levels
passed per unit, the ideas missed (those still to get right first), the questions last
answered wrong, and the ideas with no fresh questions left. Start a batch from that list.

It can only read. It uses Upstash's read-only key from `.env.local`
(`BT_READONLY_REDIS_URL`, `BT_READONLY_REDIS_TOKEN`; in Vercel > Storage these are
`KV_REST_API_URL` and `KV_REST_API_READ_ONLY_TOKEN`), refuses to run with a full-access
key, and sends three fixed commands (`results.mjs`). The report itself is in
`results-summary.mjs`, tested in `tests/practice-results.test.ts`.

## Steps

1. **Work folder** (outside the repo, any scratch folder):
   - `cube.json`: `[{ "n": "<card name>" }, ...]` from the live Cube Cobra list
     (`https://cubecobra.com/cube/api/cubeJSON/PiemanPoweredCube`, `cards.mainboard[].details.name`).
   - `rules.txt`: the Comprehensive Rules as text (URL in `public/data-version.json`, `cr.source`).
   - `cards.json`: Oracle text and official rulings for the card pool. Edit the name list
     in `fetch-pack.mjs`, then `node --use-system-ca <repo>/scripts/rules-questions/fetch-pack.mjs`
     from the work folder. It marks each card `inCube`. (Two-faced cards come back as
     "A // B": key them by the front name and fix `inCube` for them.)
2. **Decide the ideas** (concepts: id, unit, name, one-line lesson) and how many questions
   per level. Give scenario seeds WITHOUT answers.
3. **Writer** (one agent per unit): `writer-brief.md` plus the assignment (unit, ideas,
   counts, seeds, rule sections to read, output file). The writer must give an `evidence`
   list with the rule's or ruling's words copied exactly.
4. **Automatic check**: `node <repo>/scripts/rules-questions/validate.cjs <repo>/src/data/rules-practice.json draft-*.json`
   from the work folder. It checks shape, ids, card names, rule numbers, lengths, and that
   every evidence quote really appears in `rules.txt` or `cards.json`.
5. **Read every question** against the rules yourself. Reword anything that hinges on a
   point the rules leave debatable.
6. **Blind check**: `blind.cjs` writes `blind.json` (no answers) and `key.json`. Copy
   `blind.json`, `cards.json` and `rules.txt` to a SEPARATE folder and give a fresh agent
   `checker-brief.md`. Then `compare.cjs answers.json` next to `key.json`.
7. **Fix, merge, test**: strip `evidence`, then
   `node scripts/rules-questions/merge.cjs src/data/rules-practice.json accepted.json`,
   `node --use-system-ca scripts/build-rules-practice-cards.mjs`, `npm test`.
   `npm test` checks every cited rule number against `data/cr.json`, which is not in git and can be
   older than the rules the questions were written from. Refresh it from the same text first:
   `node scripts/rules-questions/local-cr.mjs <work folder>/rules.txt`.

## Batch record

| Date | Units | Asked | Written | Kept | Blind check | Tokens (writers + checkers) |
|---|---|---|---|---|---|---|
| 2026-12-23 | all (first 38, written by hand) | 38 | 38 | 38 | agreed 37 of 38, 1 impossible scene rewritten | about 108k (checker only) |
| 2026-12-24 | layers, copy, control | about 59 | 64 | 64 | agreed 64 of 64, 3 wording fixes | 501k + 339k = 840k |
| 2026-12-24 | the other eight units | about 91 | 99 | 98 | agreed 98 of 98, 2 wording fixes | 777k + 510k = 1,287k |

Batch of 2026-12-24: three Opus writers and three Opus checkers. The writers dropped 19
ideas themselves (duplicates, or points the rules did not settle). One question
(`kaito-under-dress-down`) was reworded so its answer no longer depends on whether Kaito
keeps hexproof, which rests on a fine reading of 613.6 against 613.8.

Second batch of 2026-12-24: four Opus writers (two units each, one card pack each) and four
Opus checkers. One question was dropped because two writers had written the same case. Both
batches came to about 13,000 tokens for each question kept.

When several writers work at once, compare their drafts for the same case told twice before
the blind check. Seeds given to more than one writer are the usual cause.
