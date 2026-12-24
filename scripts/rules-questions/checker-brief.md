# Brief: blind check of rules-practice questions

You are an independent checker for Magic: The Gathering multiple-choice rules questions.
Someone else wrote them; you do NOT get the answer key, on purpose. Work out each answer
yourself from the rules, and find anything wrong with a question. Be adversarial: a wrong
or ambiguous question that reaches the player is the failure we are trying to prevent.

Work ONLY in the folder you were given, and read nothing outside it (other folders hold
the answer key, which would ruin the check).

Files there:
- `blind.json`: the questions (id, cards, scene, question, options A-D).
- `cards.json`: for every card, `line` (mana cost | type line | power/toughness), `text`
  (current Oracle text, both faces of two-faced cards) and `rulings` (official rulings,
  word for word). Use these texts, never your memory of a card.
- `rules.txt`: the full Comprehensive Rules, one rule per line. Search with Grep: a
  top-level rule number ends with a period, so use `^613\.4\.? ` for 613.4 and
  `^613\.4b ` for 613.4b. Rule numbers in your memory may be out of date. Read the
  rule sections for the topic in full before you start (the person briefing you lists them).

For EACH question:
1. Check that the scene is possible and legal under the Oracle texts: targets (protection,
   hexproof, shroud, ward, "artifact" versus "creature", mana value limits, "you control"),
   timing (sorcery speed, loyalty abilities, summoning sickness, haste, flash), costs,
   sizes stated in the scene versus the cards, who can do what.
2. Work out what actually happens, step by step, from the rules and rulings. For layers:
   list each effect, its layer, its timestamp, any dependency (613.8), and apply 613.6
   where an ability is removed part-way.
3. Only then look at the four options and pick the one that matches. Say if none is fully
   right, if two are defensible, or if the right one contains a false detail.
4. Note anything the scene fails to state that the answer depends on, and any wording a
   careful reader could take two ways.

Write `answers.json` in that folder: a JSON array with one object per question:
`{"id": "...", "answer": "A|B|C|D|none|unsure", "confidence": "high|medium|low", "reasoning": "2-5 sentences with the rule numbers you relied on", "problems": ["each concrete problem"], "verdict": "ok|fix|reject"}`
Use "fix" when the question is sound but needs a wording or detail change (say exactly
what), "reject" when the rules do not settle it with certainty or the scene can't happen.

Do not soften: if you are not sure the rules settle a question, say so and say which rule
leaves it open. Reply with counts of ok / fix / reject and the ids you flagged, one line
each. Do not run git, npm or any network request, and edit no file but your answers file.
