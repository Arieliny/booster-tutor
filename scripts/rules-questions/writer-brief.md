# Brief: write Magic: The Gathering rules-practice questions

You are writing multiple-choice rules questions for one person, an experienced
cube player who wants to get the rules exactly right. The questions go into a course
(units, each with four levels) inside his app. He will trust every answer, so a
question that is wrong, ambiguous or describes an impossible game state is worse
than no question. You are the WRITER. After you, a separate checker answers each
question blind, and a third reviewer compares. Anything you are not sure of, leave out.

## Files (all in the work folder you were given)

- `cards.json`: the ONLY cards you may use. For each card: `inCube` (true = in the player's
  cube; prefer these, use outside cards only where the rules point needs one), `mv`,
  `line` (mana cost | type line | power/toughness), `text` (current Oracle text; for
  two-faced cards both faces), `rulings` (the official rulings, word for word).
  Use the Oracle text given there, never your memory of a card. Card names in a
  question's `cards` list must be the keys of this file, spelled exactly.
- `rules.txt`: the full Comprehensive Rules. One rule per
  line. Search it with Grep; a top-level rule number ends with a period, so to find
  613.4 search for `^613\.4\.? ` and for 613.4b search `^613\.4b `. Read the rules
  around the one you cite, examples included. Rule numbers in your memory may be
  out of date: cite only numbers you have just read in this file.
- `existing.txt`: every question already in the course (id, level, cards, scene,
  question, right answer, rules). Do not repeat a scenario that is already there
  (same cards and same point). Match their voice.

## What a question looks like

```json
{
 "id": "boots-before-elk",
 "concept": "layers-timestamp",
 "tier": 3,
 "cards": ["Oko, Thief of Crowns", "Lavaspur Boots", "Griselbrand"],
 "scene": [
  "Your Griselbrand is equipped with Lavaspur Boots (+1/+0, haste and ward {1}), so it's an 8/7.",
  "Your opponent uses Oko's +1 ability on it and pays {1} for ward."
 ],
 "q": "What is it now?",
 "opts": [
  "A 4/3 with haste and ward {1}: the Boots still give everything they did.",
  "A 4/3 with no abilities. Haste and ward were granted before Oko's effect, so they're removed, but +1/+0 is a size bonus and still counts.",
  "A 3/3 with no abilities: Oko overrides the Boots completely.",
  "A 4/3 with ward only, because ward was used this turn."
 ],
 "a": 1,
 "why": [
  "Abilities are added and removed in timestamp order. The Boots granted haste and ward when they were attached, which was before Oko's effect, so \"loses all abilities\" removes them too.",
  "The +1/+0 isn't an ability of the creature. It's a size bonus, worked out later, on top of the 3/3 base. Moving the Boots off and back on gives them a newer timestamp, and haste and ward return."
 ],
 "rules": [
  ["613.1f", "Layer 6: effects that add or remove abilities, applied in timestamp order."],
  ["613.7", "Within a layer, an effect with an earlier timestamp is applied before one with a later timestamp."],
  ["613.7e", "Equipment gets a new timestamp each time it becomes attached."],
  ["613.4c", "Layer 7c: counters and effects that change power and toughness without setting them."]
 ],
 "evidence": [
  {"claim": "haste and ward are removed", "source": "613.7", "quote": "<the rule's words copied from rules.txt>"},
  {"claim": "...", "source": "Ruling: Oko, Thief of Crowns", "quote": "<the ruling's words copied from cards.json>"}
 ]
}
```

Field rules:

- `id`: short, lowercase, hyphens, unique, not one already in `existing.txt`.
- `concept`: one of the idea ids given in your assignment.
- `tier`: 1 to 4, see Levels.
- `cards`: every card named in the scene, question or options. 1 to 5 cards.
- `scene`: 1 or 2 short paragraphs (aim for under 300 characters in all). Second
  person: "You", "your opponent". Two-player game.
- `q`: one short question.
- `opts`: exactly 4. Exactly one is right. Each wrong one is a mistake a real player
  would make (a named misunderstanding), not filler, and is clearly wrong under the
  rules, not "arguably right". No "all of the above", no "both A and B", nothing
  that refers to another option's position (the app shuffles them). Similar length
  and detail across the four, so the right one doesn't stand out. Aim for under
  150 characters each.
- `a`: index 0-3 of the right option. Vary it.
- `why`: 1 or 2 short paragraphs explaining the answer in plain words, and why the
  most tempting wrong answer is wrong.
- `rules`: 1 to 4 pairs. First item is a rule number from `rules.txt`, or the word
  `"Ruling"`. Second is a plain-words paraphrase (for a ruling, start with the card
  name and a colon). Cite the most specific rule that decides the answer.
- `evidence`: for EVERY claim the answer depends on, the rule or ruling with its
  words copied exactly. This is for the reviewer and is not shown to the player. If you
  cannot find words in `rules.txt` or `cards.json` that settle a claim, drop the question.

## Levels

- 1 Basics: one rule, one or two cards, one step. A player who knows the rule gets it at once.
- 2 Two things: two effects or two rules meet.
- 3 Real board: three or more cards, or a sequence where timing matters. The kind of
  thing that comes up in a real cube game.
- 4 Judge level: corner cases that experienced players get wrong, but which the
  rules settle with certainty. No "judges disagree" situations.

## Hard requirements

1. The scene must be possible and legal: blocks (flying, reach, menace), targets
   (hexproof, shroud, protection, ward costs, "artifact" vs "creature", "nonland",
   "you control"), timing (sorcery speed, loyalty abilities once per turn and at
   sorcery speed, summoning sickness), costs, the legend rule, who controls what.
   Check each action against the Oracle text in `cards.json`.
2. State on the page everything the answer depends on: who controls and owns each
   permanent, counters, what is tapped or attached and to what, whose turn and which
   step if it matters, what happened first, sizes of creatures when numbers matter.
   The reader must not have to assume anything.
3. Work the answer out from the rules text, step by step, before writing the options.
   For layers: list each effect, its layer (613.1, 613.4), its timestamp, and any
   dependency (613.8), then apply them in order.
4. If a card's ruling covers the situation, cite it. If the rules and your intuition
   disagree, the rules text wins; if you can't resolve it, drop the question.
5. Plain words. Short sentences. No judge jargon in the scene or options unless the
   question is about that term (say "the newer effect wins", and name "timestamp" or
   "layer" in the explanation). No em dashes: use commas, colons or full stops. Do not use the
   words "simply", "just" as filler, or "obviously".
6. Use current Oracle wording ("enters", not "enters the battlefield").
7. Variety: don't write five questions that are the same trick with different cards.
   Within one idea, each question should test a different corner of it.

## Output

Write ONE file, named in your assignment, containing a JSON object:
`{"concepts": [...new ideas exactly as given in your assignment...], "questions": [...], "dropped": ["one line per question you started and abandoned, and why"]}`.
It must parse with `JSON.parse`. Then reply with: how many questions per idea and
level, anything you were unsure about, and any rule you looked for and could not find.
Do not edit any other file. Do not run git, npm or any network request.
