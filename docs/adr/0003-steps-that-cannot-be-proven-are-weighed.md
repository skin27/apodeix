# Steps that cannot be proven are weighed, and marked as opinion

At first, steps by analogy, by induction or to the best explanation were only labelled, because no proof checker can say whether they are good. On real essays that left most of the argument without any comment. Now Claude weighs each of these steps: what it takes for granted, what speaks for and against it, what would make it stronger, and whether it is strong, fair or weak.

This does not change [decision 2](0002-the-language-model-never-gives-the-verdict.md). A verdict still only comes from Lean. An assessment is counted separately from the verdicts, has its own colour, and says that it is an opinion.

## Considered options

- **Rewriting every step as a deductive one with an added premise**, so that Lean can judge all of them. That works for any argument, so it only moves the question to whether the added premise is acceptable, which is again an opinion, but one that looks like a proof.
- **Leaving these steps out.** Honest, but useless for the texts apodeix is meant for.

## Consequences

- Two runs can weigh the same step differently. Verdicts are more stable.
- A step that rests on a weighed step has not failed because of that, unless that step was weak.
