import { describe, expect, it } from 'vitest';
import { checkProof, checkStatement, proveAutomatically } from '../src/lib/lean/check.ts';
import { localRunner } from '../src/lib/lean/runner.ts';
import type { Statement } from '../src/lib/lean/statement.ts';

// These run the real Lean on code written in this file, so they need no sandbox.
const lean = localRunner;
const prop = (name: string) => ({ name, type: 'Prop', meaning: name });
const predicate = (name: string) => ({ name, type: 'Entity → Prop', meaning: name });
const entity = (name: string) => ({ name, type: 'Entity', meaning: name });

const socrates: Statement = {
  vocabulary: [predicate('Human'), predicate('Mortal'), entity('socrates')],
  premises: ['∀ x, Human x → Mortal x', 'Human socrates'],
  conclusion: 'Mortal socrates',
};
const rain: Statement = {
  vocabulary: [prop('Rains'), prop('Wet')],
  premises: ['Rains → Wet', 'Wet'],
  conclusion: 'Rains',
};

describe('verdicts', { concurrent: true, timeout: 30_000 }, () => {
  it('finds the Socrates step valid without help', async ({ expect }) => {
    expect(await proveAutomatically(lean, socrates, 'valid')).toMatchObject({ accepted: true });
  });

  it('accepts a counterexample to the rain step', async ({ expect }) => {
    const proof = 'intro h\nexact h Unit False True (fun _ => trivial) trivial';
    expect(await checkProof(lean, rain, 'invalid', proof)).toMatchObject({ accepted: true });
  });

  it('accepts the example counterexample that Claude is shown', async ({ expect }) => {
    const likes = { name: 'Likes', type: 'Entity → Entity → Prop', meaning: 'x likes y' };
    const statement = { vocabulary: [likes], premises: ['∀ x, ∃ y, Likes x y'], conclusion: '∃ y, ∀ x, Likes x y' };
    const proof = 'intro h\nobtain ⟨y, hy⟩ := h Bool (fun x y => x = y) (fun x => ⟨x, rfl⟩)\nexact absurd ((hy true).trans (hy false).symm) (by decide)';
    expect(await checkProof(lean, statement, 'invalid', proof)).toMatchObject({ accepted: true });
  });

  it('does not find the rain step valid', async ({ expect }) => {
    expect(await proveAutomatically(lean, rain, 'valid')).toMatchObject({ accepted: false });
  });

  it('rejects a counterexample to a valid step', async ({ expect }) => {
    const proof = 'intro h\nexact h Unit (fun _ => True) (fun _ => False) () (fun _ _ => trivial) trivial';
    expect(await checkProof(lean, socrates, 'invalid', proof)).toMatchObject({ accepted: false });
  });

  it('finds premises that contradict each other', async ({ expect }) => {
    const statement = { vocabulary: [prop('Rains')], premises: ['Rains', '¬ Rains'], conclusion: 'Rains' };
    expect(await proveAutomatically(lean, statement, 'contradictory')).toMatchObject({ accepted: true });
  });

  it('does not call ordinary premises contradictory', async ({ expect }) => {
    expect(await proveAutomatically(lean, socrates, 'contradictory')).toMatchObject({ accepted: false });
  });

  const obligation: Statement = {
    vocabulary: [{ name: 'Helps', type: 'Entity → Prop', meaning: 'x helps' }, entity('you')],
    premises: ['Ought (Helps you)', '∀ x, Ought (Helps x) → ◇ (Helps x)'],
    conclusion: '◇ (Helps you)',
  };

  it('uses "ought implies can" when the text says it', async ({ expect }) => {
    expect(await proveAutomatically(lean, obligation, 'valid')).toMatchObject({ accepted: true });
    expect(await proveAutomatically(lean, obligation, 'contradictory')).toMatchObject({ accepted: false });
  });

  it('does not take "ought implies can" for granted', async ({ expect }) => {
    const unsaid = { ...obligation, premises: obligation.premises.slice(0, 1) };
    const twoWorlds = [
      'intro h',
      'obtain ⟨w, hw, hh⟩ := h Unit Bool true (fun a b => a = b) (fun _ => rfl) (fun _ _ e => e.symm) (fun _ _ _ e f => e.trans f)',
      '  (fun _ b => b = false) (fun _ => ⟨false, rfl⟩) (fun _ w => w = false) () (fun _ e => e)',
      'exact absurd (hw.trans hh) (by decide)',
    ].join('\n');
    expect(await checkProof(lean, unsaid, 'invalid', twoWorlds)).toMatchObject({ accepted: true });
  });

  it('keeps apart what is true, necessary and possible', async ({ expect }) => {
    const about = (premise: string, conclusion: string) => ({ vocabulary: [prop('Rains')], premises: [premise], conclusion });
    expect(await proveAutomatically(lean, about('□ Rains', 'Rains'), 'valid')).toMatchObject({ accepted: true });
    expect(await proveAutomatically(lean, about('◇ □ Rains', 'Rains'), 'valid')).toMatchObject({ accepted: true });
    expect(await proveAutomatically(lean, about('Rains', '□ Rains'), 'valid')).toMatchObject({ accepted: false });
    expect(await proveAutomatically(lean, about('Ought Rains', 'Rains'), 'valid')).toMatchObject({ accepted: false });
  });

  it('lets what is actual be possible, but never the other way round', async ({ expect }) => {
    const follows = async (premise: string, conclusion: string) =>
      (await proveAutomatically(lean, { vocabulary: [prop('Rains')], premises: [premise], conclusion }, 'valid')).accepted;
    const all = await Promise.all([
      follows('Rains', 'Can Rains'), follows('Can Rains', '◇ Rains'), follows('Rains', '◇ Rains'), follows('□ Rains', '¬ Can (¬ Rains)'),
      follows('◇ Rains', 'Can Rains'), follows('Can Rains', 'Rains'), follows('◇ Rains', 'Rains'),
    ]);
    expect(all).toEqual([true, true, true, true, false, false, false]);
  });

  it('proves that what can happen need not happen', async ({ expect }) => {
    const seed: Statement = { vocabulary: [prop('Grows')], premises: ['Can Grows'], conclusion: 'Grows' };
    const twoWorlds = [
      'intro h',
      'exact absurd (h Unit Bool true (fun _ _ => True) (fun _ => trivial) (fun _ _ _ => trivial) (fun _ _ _ _ _ => trivial)',
      '  (fun _ _ => True) (fun _ => trivial) (fun _ _ _ => trivial) (fun w => w = false) ⟨false, trivial, rfl⟩) (by decide)',
    ].join('\n');
    expect(await checkProof(lean, seed, 'invalid', twoWorlds)).toMatchObject({ accepted: true });
  });

  it('tells a readable statement from an unreadable one', async ({ expect }) => {
    expect(await checkStatement(lean, rain)).toMatchObject({ accepted: true });
    expect(await checkStatement(lean, { ...rain, conclusion: 'Rains Wet' })).toMatchObject({ accepted: false });
  });
});

describe('cheating', () => {
  const neverRuns = async () => {
    throw new Error('Lean should not have been started');
  };

  it.each([
    'sorry',
    'exact h.elim\n\naxiom cheat : False',
    'run_tac IO.println 1',
    'trivial\n#eval 1',
    'exact (by_elab pure default)',
    'first | native_decide',
    'have s := include_str "/etc/passwd"',
    'set_option autoImplicit true in trivial',
  ])('refuses the proof %j before Lean sees it', async (proof) => {
    expect(await checkProof(neverRuns, rain, 'valid', proof)).toMatchObject({ accepted: false });
  });

  it.each(['True', 'False → Rains', 'Rains) → (Wet', 'Rains -- comment', 'Rains := by sorry', 'Classical.choice', 'Unknown', 'Ought', '∀ sorry, Rains', '∀ x : Nat, Rains', '(Rains', '{Rains}'])(
    'refuses the formula %j before Lean sees it',
    async (conclusion) => {
      expect(await checkStatement(neverRuns, { ...rain, conclusion })).toMatchObject({ accepted: false });
    },
  );

  it.each([
    ['x : Nat) (y', 'Prop'],
    ['X', 'Nat'],
    ['X', 'Prop) (h : Prop'],
  ])('refuses the vocabulary %j : %j', async (name, type) => {
    const statement = { ...rain, vocabulary: [...rain.vocabulary, { name, type, meaning: '' }] };
    expect(await checkStatement(neverRuns, statement)).toMatchObject({ accepted: false });
  });

  it('rejects a proof that depends on something extra, or that Lean says nothing about', async () => {
    const report = { severity: 'information' as const, data: "'verdict' depends on axioms: [propext, sorryAx]" };
    const incomplete = async () => ({ exitCode: 0, messages: [report] });
    const silent = async () => ({ exitCode: 0, messages: [] });
    expect(await checkProof(incomplete, rain, 'valid', 'trivial')).toMatchObject({ accepted: false });
    expect(await checkProof(silent, rain, 'valid', 'trivial')).toMatchObject({ accepted: false });
  });
});
