# The language model never gives the verdict

Claude translates the text, proposes proofs and counterexamples, and explains the outcome, but only Lean's acceptance of a proof or counterexample produces a verdict. Asking the model directly would be simpler and would always give an answer, but that answer would be an opinion dressed up as logic.

## Consequences

- A model can still cheat through the translation, for example by adding the conclusion as a premise. So the formal statement of a step is fixed before anyone tries to prove it, and every formal statement points back to its sentence.
- Lean cannot detect a wrong translation. The reader can, which is why each paragraph shows how it was read.
- "Undecided" is a legitimate outcome and is never replaced by the model's guess.
