import { describe, expect, it } from 'vitest';
import { formalReport, readableFinding, readableReport } from '../src/lib/export.ts';
import type { CheckedStep, Report } from '../src/lib/report.ts';

const failed: CheckedStep = {
  id: 'S1',
  kind: 'deductive',
  premises: [{ text: 'Acorns can grow.', sentence: 1, fromStep: null, level: 'possible in practice' }],
  conclusion: { text: 'Acorns will grow.', sentence: 2, level: 'actual' },
  pending: false,
  restsOnFailedStep: false,
  assessment: null,
  outcome: {
    verdict: 'invalid',
    explanation: 'It may never rain.',
    statement: { vocabulary: [{ name: 'Grows', type: 'Entity → Prop', meaning: 'x grows' }], premises: ['∀ x, Can (Grows x)'], conclusion: '∀ x, Grows x' },
    logic: 'necessity and possibility',
    reading: 'Everything can grow. Therefore: everything grows.',
    uncertainTranslation: null,
    missingPremise: 'What can grow does grow.',
    missingPremiseNote: { sentence: null, obvious: false, why: 'Many acorns are eaten.', formula: '∀ x, Can (Grows x) → Grows x' },
    fallacy: 'from what can happen to what will happen',
    lean: 'theorem verdict : ¬ Step := by grind\n',
  },
};
const weighed: CheckedStep = {
  id: 'S2',
  kind: 'induction',
  premises: [{ text: 'Acorns will grow.', sentence: null, fromStep: 'S1', level: 'actual' }],
  conclusion: { text: 'Chestnuts will grow.', sentence: 3, level: 'actual' },
  pending: false,
  restsOnFailedStep: true,
  assessment: { strength: 'fair', assumption: 'Trees are alike.', support: 'Both are nuts.', objection: 'Soil differs.', improvement: 'Compare soils.' },
  outcome: null,
};
const report: Report = {
  sentences: ['Acorns can grow.', 'So they will.', 'So will chestnuts.'].map((text) => ({ text, paragraph: 0 })),
  steps: [failed, weighed],
  mainConclusion: { stepId: 'S1' },
  costInDollars: 0.1,
};
const source = { createdAt: '2026-12-28T10:00:00.000Z', report };

describe('the readable report', () => {
  const text = readableReport(source);

  it('has the result, the main conclusion and every finding, without formulas', () => {
    expect(text).toContain('checked by Lean: 1 missing an argument; weighed by Claude: 1 fair');
    expect(text).toContain('But that needs an argument of its own.');
    for (const step of report.steps) expect(text).toContain(readableFinding(step, report.sentences));
    expect(text).not.toMatch(/∀|theorem/);
  });

  it('marks an opinion as an opinion', () => {
    expect(readableFinding(weighed, report.sentences)).toContain('This is an opinion');
    expect(readableFinding(failed, report.sentences)).not.toContain('This is an opinion');
  });
});

describe('the formal report', () => {
  const text = formalReport(source);

  it('has the numbered text, the formulas, their meaning and the proof', () => {
    expect(text).toContain('[2] So they will.');
    expect(text).toContain('`Grows : Entity → Prop` means: x grows');
    expect(text).toContain('Formula: `∀ x, Can (Grows x) → Grows x`');
    expect(text).toContain('```lean\ntheorem verdict : ¬ Step := by grind\n```');
  });

  it('gives the verdict and the opinion under different names', () => {
    expect(text).toContain('- Result: invalid');
    expect(text).toContain('- Result: fair (opinion)');
  });

  it('can be made from a report that was saved before levels and assessments existed', () => {
    const old = structuredClone(report) as unknown as { steps: Record<string, any>[] };
    for (const step of old.steps) {
      delete step.assessment;
      delete step.conclusion.level;
      for (const premise of step.premises) delete premise.level;
      if (step.outcome) delete step.outcome.missingPremiseNote;
    }
    const saved = { ...source, report: old as unknown as Report };
    for (const written of [formalReport(saved), readableReport(saved)]) expect(written).not.toContain('undefined');
  });
});
