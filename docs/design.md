# apodeix: design of version 1

You paste an English text or give a web address. apodeix finds the arguments, checks each step with Lean, and explains in plain language which conclusions follow from what the text assumes. It never judges whether the assumptions are true.

It is a local demo for one user, meant to be shown and published as open source. Terms are defined in the [glossary](../GLOSSARY.md).

## What happens in a run

1. **Read.** Get the text from the text box and split it into paragraphs. For a web address, the article on that page is put in the text box first, so that you see what will be checked and can keep only a part. Texts over 3,000 words get a clear message and are not checked.
2. **Find the steps.** Claude marks premises, conclusions and steps, and labels each step deductive or non-deductive. It also names the main conclusion, and says for each premise and conclusion how much it claims: that something is actual, possible in practice, or possible in principle.
3. **Translate.** Claude writes each deductive step as a Lean statement, linked to its sentences. From then on that statement is fixed.
4. **Read back.** A separate Claude call sees only the Lean statement and says in plain language what it means. If that differs from the original sentence, the paragraph is marked "translation uncertain".
5. **Look for contradictions.** If the premises contradict each other, that becomes the main finding, and steps that depend on them are not called valid.
6. **Check.** Claude proposes a proof or a counterexample, and Lean accepts or rejects it. After three failed attempts the step is undecided.
7. **Repair.** For an invalid step, Claude looks for the missing premise that would connect the premises to the conclusion, first in the rest of the text. It is shown only if Lean confirms that the step is valid with it, together with Claude's opinion on whether readers will grant it.
8. **Weigh.** Non-deductive steps can't be proven. Claude says what they take for granted, what speaks for and against them, what would make them stronger, and whether they are strong, fair or weak ([decision 3](adr/0003-steps-that-cannot-be-proven-are-weighed.md)).
9. **Report.** The report fills in paragraph by paragraph and is saved on this computer.

## Rules that keep it honest

- Only Lean produces a verdict ([decision 2](adr/0002-the-language-model-never-gives-the-verdict.md)).
- A proof that adds assumptions or leaves gaps is rejected.
- When a sentence has several readings, the one that favours the author is used, and the report says so. A word that changes meaning partway is reported as equivocation.
- A conclusion is only held to what it claims. "This can be done" is not refuted by nobody doing it, but "this can happen" does not prove "this will happen" either.
- What Claude thinks of a step is always marked as its opinion and never counted together with the verdicts.
- A step is judged on its own, and marked "rests on a failed step" when an earlier conclusion it uses did not hold up.
- The report names the kind of logic used: predicate logic, necessity and possibility, or obligation and permission.

## The counts

The summary counts the results, for example "6 missing an argument" under "Checked by Lean" and "2 strong, 3 fair, 1 weak" under "Weighed by Claude". There is no overall score or percentage: a sensible essay without strict proofs would get 0%, which says more about its genre than about its quality.

## The screen

- **Left:** the input. After a run it shows the text, with each step coloured by verdict.
- **Right:** the counts and summary on top, including whether the main conclusion is supported all the way down. Below that, one note per step with the verdict or assessment and the reason. "I read this as…" is shown when the translation is uncertain, and otherwise with the formal version. Clicking a note highlights its sentences, and an icon copies it.
- The Lean code is read-only, behind "show formal version".
- A report can be copied or downloaded in two forms. The readable report has the findings in plain language. The formal report also has the numbered text, the formulas, their vocabulary and the Lean proofs, with an explanation for a reader, such as an AI, that doesn't know apodeix.
- Some sites, such as Medium, refuse programs. apodeix does not pretend to be a browser. It uses the feed that Medium offers, which has the last ten posts of an author. Otherwise the reader copies the whole page in their own browser and pastes it, and apodeix keeps only the article.
- Each report shows what the run cost. The same text reopens its saved report, and "run again" makes a new one.

## Technology

- One SvelteKit and TypeScript app that runs locally.
- Lean 4 ([decision 1](adr/0001-lean-4-as-the-hidden-formal-language.md)) in a Docker container without network or access to the user's files. Checking a Lean file can run code, and that code is based on text from arbitrary web pages.
- Claude Opus 5.6, through the user's own API account, or through their own Claude Code login when they run the demo for themselves. Claude Desktop has no documented way to be called by another program. Anthropic keeps the data for 30 days, which the README has to mention.

## Done when

Each of these gives the expected result three times in a row:

| Text | Expected result |
|---|---|
| Socrates is mortal | Valid |
| All birds can fly, penguins are birds, so penguins can fly | Valid, with "all birds can fly" listed as a premise |
| If it rains, the street is wet. It is wet, so it rained | Invalid, with a counterexample |
| I think, therefore I am | Missing premise: whatever thinks exists |
| Nothing is better than happiness; a sandwich is better than nothing… | Equivocation |
| You ought to help, and ought implies can, so you can help | Valid, using obligation logic |
| A Freud passage from an out-of-copyright translation | Mostly non-deductive steps |
| A barber who shaves exactly those who do not shave themselves | Contradictory premises |
| Every chess game can be written down, so last night's game can be | Valid, using possibility |
| Every acorn can grow into an oak, so this acorn will | Invalid: from what can happen to what will happen |

The first eight did so on 27 December 2026, with `npm run accept -- --rounds 3 --claude-code`. After levels and assessments were added, all ten did so in three rounds on 28 December 2026, the last two of them with the final prompts.

Stretch goal: Gödel's 1970 axioms for the existence of God, reported as contradictory.

## Not in version 1

PDFs and books, languages other than English, correcting a translation by hand, accounts and hosting, and the logics of knowledge, time, fuzziness and tolerated contradiction.

## Build order

1. **The check, without a screen.** A command that takes the Socrates, rain and Descartes texts all the way to a verdict. This tests the riskiest part first, and shows what a run costs.
2. **The other test texts**, including contradictions, equivocation and obligation logic.
3. **The app**: input, coloured text, notes, saved reports.
4. **Web pages as input**, the README, and the stretch goal.

## What we don't know yet

- The cost and duration of a long text. A one-step text takes about 25 seconds and $0.03 to $0.08. A test passage of 177 words with six steps took 67 seconds and $0.24, by Claude Code's estimate (27 December 2026). A blog post of 2,300 words with twelve steps took about six minutes and $1.15 (28 December 2026). The number of deductive steps matters more than the number of words.
- How often Claude's translation is faithful. Step 4 of a run reduces this risk but does not remove it.
- Whether a valid step hides a contradiction. Lean's automation looks for contradictory premises in every step, but Claude, which finds the harder ones, is only asked when the automation could not settle the step. Contradictions between premises of different steps are not looked for yet.
- How stable the assessments are. Between two runs on the same blog post, one step went from weak to fair, and the text was cut into steps slightly differently.
- How many steps end up undecided, because Lean has no counterexample finder of its own.
