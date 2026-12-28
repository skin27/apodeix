# apodeix

Checks whether the conclusions in a philosophical text follow from what the text assumes, and explains the result in plain language. It judges reasoning, never facts.

## The text

**Source text**:
The natural-language writing submitted for checking.
_Avoid_: Input, document, paper

**Argument**:
A set of premises together with the conclusion they are meant to support, as found in the source text.
_Avoid_: Thought, proof, claim

**Premise**:
A statement the source text relies on without deriving it. It is listed as an assumption and never judged true or false.
_Avoid_: Fact, axiom

**Conclusion**:
A statement the source text presents as following from premises or earlier conclusions.
_Avoid_: Result, thesis

**Main conclusion**:
The conclusion the source text as a whole argues for.
_Avoid_: Thesis, point

**Step**:
A single move from premises to one conclusion. It is the smallest thing that can receive a verdict; a paragraph can hold several steps or none.
_Avoid_: Inference, paragraph

**Deductive step**:
A step that claims its conclusion must follow. Only deductive steps can be valid or invalid.

**Non-deductive step**:
A step that argues by analogy, by induction or to the best explanation. It is neither valid nor invalid, and gets an assessment instead of a verdict.
_Avoid_: Weak step, invalid step

**Level**:
How much a statement claims: that something is actual, possible in practice, or possible in principle. Each level includes the ones after it, so what is actual is also possible, but not the other way round.
_Avoid_: Modality, strength

**Actual**:
Said of what is, was, will be or must be so.
_Avoid_: Real, realised

**Possible in practice**:
Said of what could really be done or happen, given how the world works, whether or not it ever does.
_Avoid_: Physically possible, feasible

**Possible in principle**:
Said of what there is room for without contradiction, whether or not anyone could bring it about.
_Avoid_: Logically possible, thinkable

**Contradictory premises**:
Premises that cannot all be true together. Anything follows from them, so a step that depends on them is never called valid.
_Avoid_: Inconsistency, paradox

## The check

**Reading**:
The plain-language restatement of what was actually checked, made from the translation alone and never from the source text, so that a wrong translation can be spotted.
_Avoid_: Paraphrase, interpretation

**Charitable reading**:
Of several possible readings, the one under which the argument works. The report says when it was chosen.

**Equivocation**:
An argument that only works because a word changes meaning partway. It is an error, and charity does not excuse it.

**Translation**:
The formal rendering of an argument, in which every formal statement points back to the sentence it came from. A translation can be wrong even when the check on it is right.
_Avoid_: Code, proof

**Uncertain translation**:
A translation whose reading does not match the sentence it came from. Its verdict is shown with a warning.

**Verdict**:
The outcome of formally checking one translated step. It never comes from a language model's opinion.
_Avoid_: Analysis, opinion

**Assessment**:
Claude's opinion of how well a non-deductive step supports its conclusion: strong, fair or weak, with the reasons. It is never a verdict and is never counted together with verdicts.
_Avoid_: Verdict, score, rating

**Valid**:
Said of a step whose conclusion cannot be false while its premises are true. It says nothing about whether the premises are true.
_Avoid_: True, correct, sound, proven

**Invalid**:
Said of a step for which a counterexample exists: a situation in which its premises are true and its conclusion is false.
_Avoid_: False, wrong, unproven

**Undecided**:
Said of a step for which neither a proof nor a counterexample was found.
_Avoid_: Invalid, unknown, failed

**Resting on a failed step**:
Said of a step that uses an earlier conclusion which did not turn out valid, or was assessed as weak. The step keeps its own verdict or assessment.
_Avoid_: Invalid

**Missing premise**:
A statement absent from the source text that would make a failing step valid. It is always marked as supplied by apodeix, unless the author says it elsewhere in the text, and comes with an opinion on whether readers will grant it.
_Avoid_: Fix, hidden assumption

**Missing argument**:
A missing premise that readers will not grant without an argument for it. The step then leaves out more than something obvious.
_Avoid_: Gap, leap

**Finding**:
What apodeix says about one step: its verdict or assessment, with the reasons.
_Avoid_: Result, comment

**Readable report**:
All findings in plain language, for people.
_Avoid_: Informal report, summary

**Formal report**:
All findings with the numbered source text, the formulas and the proofs, so that someone else or an AI can examine the check itself.
_Avoid_: Technical report, export
