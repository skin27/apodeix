# Lean 4 as the hidden formal language

Arguments are translated into Lean 4, which readers never need to see, instead of into a language of our own. Lean can confirm both outcomes (a proof that a step is valid, or a counterexample showing that it is not), it can express modal and deontic logic without extensions, and philosophical arguments have already been formalised in it.

## Considered Options

- **A small language of our own**: its main benefit was readability, which stopped mattering once the reader sees plain language instead of code.
- **Z3**: faster, a much smaller install, and it finds counterexamples by itself. It is built around first-order logic and gives an answer rather than a proof that a small kernel has checked.
- **Isabelle/HOL**: the longest record in computational philosophy, with a built-in counterexample finder. Rejected as the older system; revisit it if too many steps end up undecided.
- **Prolog, Datalog, ASP**: failing to derive a conclusion does not show that it does not follow.
- **Rattle and AnTT**: aimed at verifying x86-64 Linux programs, and published as a research preview without maintenance.

## Consequences

Lean's core has no counterexample finder, so a language model has to propose counterexamples as well as proofs. A step for which neither is found is reported as undecided.
