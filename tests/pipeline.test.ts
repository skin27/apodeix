import { describe, expect, it } from 'vitest';
import { BudgetError, type Claude, type Question } from '../src/lib/claude/client.ts';
import { countsText } from '../src/lib/export.ts';
import { localRunner } from '../src/lib/lean/runner.ts';
import { checkText, InputError, mapLimited, splitSentences } from '../src/lib/pipeline.ts';
import { countsOf, labelOf, markFailedSupport, supportOf, type Assessment, type Outcome, type Verdict } from '../src/lib/report.ts';

type Purpose = Question<never>['purpose'];

/** Gives prepared answers, in order, and remembers what was asked. The last answer for a purpose is repeated. */
function scriptedClaude(answers: Partial<Record<Purpose, unknown[]>>) {
  const asked: { purpose: Purpose; prompt: string }[] = [];
  const claude: Claude = {
    costInDollars: () => 0,
    async ask({ purpose, prompt, schema }) {
      const given = answers[purpose];
      if (!given) throw new Error(`Unexpected question: ${purpose}`);
      const index = asked.filter((question) => question.purpose === purpose).length;
      asked.push({ purpose, prompt });
      return schema.parse(given[Math.min(index, given.length - 1)]) as never;
    },
  };
  return { claude, asked };
}

const step = (premises: string[], conclusion: string, extra = {}) => ({
  id: 'S1',
  kind: 'deductive',
  premises: premises.map((text) => ({ text, sentence: 1, fromStep: null, level: 'actual' })),
  conclusion: { text: conclusion, sentence: 1, level: 'actual' },
  ...extra,
});
const one = (only: ReturnType<typeof step>) => [{ steps: [only], mainConclusionStep: 'S1' }];
const reading = { 'read back': [{ premises: ['As read.'], conclusion: 'As read.' }], compare: [{ difference: null }] };

const assessment = { assumption: 'The past is a guide.', support: 'Many cases.', objection: 'Stars die.', improvement: 'Say why.', strength: 'strong' };
const note = { sentence: null, obvious: true, why: 'Thinking needs a thinker.' };

const rain = {
  vocabulary: [{ name: 'Rains', type: 'Prop', meaning: 'it rains' }, { name: 'Wet', type: 'Prop', meaning: 'the street is wet' }],
  premises: ['Rains → Wet', 'Wet'],
  conclusion: 'Rains',
};
const rainStep = step(['If it rains, the street is wet.', 'The street is wet.'], 'It rained.');
const rainCounterexample = { claim: 'invalid', proof: 'intro h\nexact h Unit False True (fun _ => trivial) trivial' };

const descartes = {
  vocabulary: [
    { name: 'Thinks', type: 'Entity → Prop', meaning: 'x thinks' },
    { name: 'Real', type: 'Entity → Prop', meaning: 'x exists' },
    { name: 'me', type: 'Entity', meaning: 'the speaker' },
  ],
  premises: ['Thinks me'],
  conclusion: 'Real me',
};
const descartesAnswers = (...missing: { text: string; formula: string; proof: string; sentence?: number; obvious?: boolean }[]) => ({
  ...reading,
  analyse: one(step(['I think.'], 'I exist.')),
  translate: [descartes],
  prove: [{ claim: 'invalid', proof: 'intro h\nexact h Unit (fun _ => True) (fun _ => False) () trivial' }],
  repair: missing.map((premise) => ({ explanation: 'Nothing says that thinkers exist.', fallacy: null, missingPremise: { ...note, ...premise } })),
});

describe('checking a text with the real Lean', { concurrent: true, timeout: 60_000 }, () => {
  it('settles a simple valid step without asking Claude for a proof', async ({ expect }) => {
    const { claude, asked } = scriptedClaude({
      ...reading,
      analyse: one(step(['All humans are mortal.', 'Socrates is human.'], 'Socrates is mortal.')),
      translate: [{
        vocabulary: [
          { name: 'Human', type: 'Entity → Prop', meaning: 'x is human' },
          { name: 'Mortal', type: 'Entity → Prop', meaning: 'x is mortal' },
          { name: 'socrates', type: 'Entity', meaning: 'Socrates' },
        ],
        premises: ['∀ x, Human x → Mortal x', 'Human socrates'],
        conclusion: 'Mortal socrates',
      }],
    });
    const report = await checkText({ claude, lean: localRunner }, 'All humans are mortal. Socrates is human. So he is mortal.');
    expect(report.steps[0]!.outcome).toMatchObject({ verdict: 'valid', uncertainTranslation: null });
    expect(report.mainConclusion).toEqual({ stepId: 'S1' });
    expect(supportOf(report.steps[0]!, report.steps)).toBe('proven');
    expect(asked.some(({ purpose }) => purpose === 'prove')).toBe(false);
  });

  it('calls the rain step invalid, and tells Claude why an earlier attempt failed', async ({ expect }) => {
    const { claude, asked } = scriptedClaude({
      ...reading,
      analyse: one(rainStep),
      translate: [rain],
      prove: [{ claim: 'valid', proof: 'sorry' }, rainCounterexample],
      repair: [{ explanation: 'Someone may have hosed the street.', fallacy: 'affirming the consequent', missingPremise: null }],
    });
    const report = await checkText({ claude, lean: localRunner }, 'Rain.');
    expect(report.steps[0]!.outcome).toMatchObject({ verdict: 'invalid', fallacy: 'affirming the consequent', missingPremise: null });
    expect(asked.filter(({ purpose }) => purpose === 'prove')[1]!.prompt).toContain('Not allowed in a proof: sorry');
  });

  it('never turns the opinion of Claude into a verdict', async ({ expect }) => {
    const { claude, asked } = scriptedClaude({
      ...reading,
      analyse: one(rainStep),
      translate: [rain],
      prove: [{ claim: 'valid', proof: 'intros\nassumption' }],
    });
    const report = await checkText({ claude, lean: localRunner }, 'Rain.');
    expect(report.steps[0]!.outcome).toMatchObject({ verdict: 'undecided' });
    expect(asked.filter(({ purpose }) => purpose === 'prove')).toHaveLength(3);
  });

  it('shows a missing premise that Lean confirms', async ({ expect }) => {
    const missing = { text: 'Whatever thinks exists.', formula: '∀ x, Thinks x → Real x', proof: 'grind', sentence: 2 };
    const { claude } = scriptedClaude(descartesAnswers(missing));
    const report = await checkText({ claude, lean: localRunner }, 'I think, therefore I am. Only what exists can think.');
    expect(report.steps[0]!.outcome).toMatchObject({ verdict: 'invalid', missingPremise: 'Whatever thinks exists.', missingPremiseNote: { ...note, sentence: 2 } });
    expect(labelOf(report.steps[0]!)).toBe('Missing premise');
  });

  it('tells a premise that readers will grant from one that needs an argument', async ({ expect }) => {
    const missing = { text: 'Whatever thinks exists.', formula: '∀ x, Thinks x → Real x', proof: 'grind', obvious: false };
    const { claude } = scriptedClaude(descartesAnswers(missing));
    const report = await checkText({ claude, lean: localRunner }, 'I think, therefore I am.');
    expect(labelOf(report.steps[0]!)).toBe('Missing argument');
  });

  it('gives Claude a second chance to find a missing premise that works', async ({ expect }) => {
    const { claude, asked } = scriptedClaude(
      descartesAnswers(
        { text: 'I exist.', formula: 'Real me', proof: 'grind', sentence: 9 },
        { text: 'Whatever thinks exists.', formula: '∀ x, Thinks x → Real x', proof: 'grind', sentence: 9 },
      ),
    );
    const report = await checkText({ claude, lean: localRunner }, 'I think, therefore I am.');
    expect(report.steps[0]!.outcome).toMatchObject({ missingPremise: 'Whatever thinks exists.', missingPremiseNote: { sentence: null } });
    expect(asked.filter(({ purpose }) => purpose === 'repair')[1]!.prompt).toContain('all by itself');
  });

  it('does not accept a translation that loses "can" from the conclusion', async ({ expect }) => {
    const possible = step(['It rains.'], 'It can rain.', { conclusion: { text: 'It can rain.', sentence: 1, level: 'possible in practice' } });
    const lost = { vocabulary: [...rain.vocabulary, { name: 'CanRain', type: 'Prop', meaning: 'it can rain' }], premises: ['Rains'], conclusion: 'CanRain' };
    const { claude, asked } = scriptedClaude({ ...reading, analyse: one(possible), translate: [lost, { ...rain, premises: ['Rains'], conclusion: 'Can Rains' }] });
    const report = await checkText({ claude, lean: localRunner }, 'Rain.');
    expect(report.steps[0]!.outcome).toMatchObject({ verdict: 'valid' });
    expect(asked.filter(({ purpose }) => purpose === 'translate')[1]!.prompt).toContain('only claims that something is possible in practice');
  });

  it.for([
    ['restates the conclusion', 'Real me'],
    ['contradicts the premises', '¬ Thinks me'],
    ['does not help', 'Thinks me'],
  ] as const)('drops a missing premise that %s', async ([, formula], { expect }) => {
    const { claude } = scriptedClaude(descartesAnswers({ text: 'Something.', formula, proof: 'grind' }));
    const report = await checkText({ claude, lean: localRunner }, 'I think, therefore I am.');
    expect(report.steps[0]!.outcome).toMatchObject({ verdict: 'invalid', missingPremise: null });
  });

  it('withholds "valid" when the premises contradict each other', async ({ expect }) => {
    const { claude } = scriptedClaude({
      ...reading,
      analyse: one(step(['It rains.', 'It does not rain.'], 'It rains.')),
      translate: [{ ...rain, premises: ['Rains', '¬ Rains'], conclusion: 'Rains' }],
    });
    const report = await checkText({ claude, lean: localRunner }, 'Rain.');
    expect(report.steps[0]!.outcome).toMatchObject({ verdict: 'contradictory premises' });
  });

  it('accepts a harder contradiction that Claude finds and Lean confirms', async ({ expect }) => {
    const { claude } = scriptedClaude({
      ...reading,
      analyse: one(step(['The barber shaves exactly those who do not shave themselves.'], 'The barber is tall.')),
      translate: [{
        vocabulary: [
          { name: 'Shaves', type: 'Entity → Entity → Prop', meaning: 'x shaves y' },
          { name: 'Tall', type: 'Entity → Prop', meaning: 'x is tall' },
          { name: 'barber', type: 'Entity', meaning: 'the barber' },
        ],
        premises: ['∀ x, Shaves barber x ↔ ¬ Shaves x x'],
        conclusion: 'Tall barber',
      }],
      prove: [{ claim: 'contradictory', proof: 'intro _ _ Shaves _ barber h\nhave := h barber\ngrind' }],
    });
    const report = await checkText({ claude, lean: localRunner }, 'The barber.');
    expect(report.steps[0]!.outcome).toMatchObject({ verdict: 'contradictory premises', logic: 'predicate logic' });
  });

  it('asks again for a translation that drops a premise, and gives up after three', async ({ expect }) => {
    const { claude, asked } = scriptedClaude({ analyse: one(rainStep), translate: [{ ...rain, premises: ['Wet'] }] });
    const report = await checkText({ claude, lean: localRunner }, 'Rain.');
    expect(report.steps[0]!.outcome).toMatchObject({ verdict: 'undecided', statement: null });
    expect(asked.filter(({ purpose }) => purpose === 'translate')).toHaveLength(3);
  });
});

describe('without Lean', () => {
  const lean = async () => {
    throw new Error('Lean should not have been started');
  };

  it('weighs a non-deductive step without giving a verdict', async () => {
    const { claude } = scriptedClaude({ weigh: [{ assessments: [{ id: 'S1', ...assessment }] }], analyse: one(step(['The sun rose every day.'], 'It rises tomorrow.', { kind: 'induction' })) });
    const report = await checkText({ claude, lean }, 'The sun.');
    expect(report.steps[0]).toMatchObject({ outcome: null, assessment, pending: false });
    expect(supportOf(report.steps[0]!, report.steps)).toBe('weighed');
  });

  it('refuses empty and oversized texts before asking Claude', async () => {
    const { claude } = scriptedClaude({});
    await expect(checkText({ claude, lean }, '  ')).rejects.toThrow(InputError);
    await expect(checkText({ claude, lean }, 'word '.repeat(3001))).rejects.toThrow('3001 words');
  });

  it('works on a few steps at a time and keeps their order', async () => {
    let running = 0;
    let most = 0;
    const results = await mapLimited([30, 5, 20, 1, 10], 2, async (delay) => {
      most = Math.max(most, ++running);
      await new Promise((resolve) => setTimeout(resolve, delay));
      running--;
      return delay;
    });
    expect(results).toEqual([30, 5, 20, 1, 10]);
    expect(most).toBe(2);
  });

  it('keeps the rest of the report when the cost limit is reached, and shows progress', async () => {
    const steps = [step(['A.'], 'B.'), step(['The sun rose every day.'], 'It rises tomorrow.', { id: 'S2', kind: 'induction' })];
    const { claude } = scriptedClaude({ analyse: [{ steps, mainConclusionStep: 'S1' }] });
    const limited: Claude = {
      ...claude,
      ask: (question) => (question.purpose === 'analyse' ? claude.ask(question) : Promise.reject(new BudgetError('The cost limit of $1.00 was reached.'))),
    };
    const progress: boolean[][] = [];
    const report = await checkText({ claude: limited, lean }, 'Text.', (partial) => progress.push(partial.steps.map(({ pending }) => pending)));
    expect(progress[0]).toEqual([true, true]);
    expect(progress.at(-1)).toEqual([false, false]);
    expect(report.steps[1]).toMatchObject({ outcome: null, assessment: null });
    expect(report.steps[0]!.outcome).toMatchObject({ verdict: 'undecided', explanation: expect.stringContaining('cost limit') });
    expect(report.steps).toHaveLength(2);
  });

  it('splits a text into sentences', () => {
    expect(splitSentences('I think. Therefore,\nI am!\r\n \r\nIs that so?\n')).toEqual([
      { text: 'I think.', paragraph: 0 },
      { text: 'Therefore, I am!', paragraph: 0 },
      { text: 'Is that so?', paragraph: 1 },
    ]);
  });
});

describe('counts and support', () => {
  const isStrength = (result: Verdict | Assessment['strength']) => result === 'strong' || result === 'fair' || result === 'weak';
  const checked = (id: string, result: Verdict | Assessment['strength'], ...uses: string[]) => ({
    id,
    kind: isStrength(result) ? ('analogy' as const) : ('deductive' as const),
    premises: uses.map((fromStep) => ({ text: '', sentence: null, fromStep, level: 'actual' as const })),
    conclusion: { text: '', sentence: null, level: 'actual' as const },
    outcome: isStrength(result) ? null : ({ verdict: result } as Outcome),
    assessment: isStrength(result) ? ({ strength: result } as Assessment) : null,
    pending: false,
  });

  it('counts the results in a fixed order, and keeps verdicts apart from opinions', () => {
    const steps = markFailedSupport([checked('S1', 'weak'), checked('S2', 'invalid'), checked('S3', 'valid'), checked('S4', 'valid'), checked('S5', 'strong'), { ...checked('S6', 'valid'), pending: true }]);
    expect(countsOf(steps).map(({ by, count, label }) => `${by}: ${count} ${label}`)).toEqual(['Lean: 2 valid', 'Lean: 1 invalid', 'Claude: 1 strong', 'Claude: 1 weak']);
    expect(countsText({ steps })).toBe('checked by Lean: 2 valid, 1 invalid; weighed by Claude: 1 strong, 1 weak');
    expect(countsText({ steps: [] })).toBe('no argument found');
  });

  it('marks steps that rest on a failed step, also indirectly', () => {
    const steps = [checked('S1', 'invalid'), checked('S2', 'valid', 'S1'), checked('S3', 'valid', 'S2'), checked('S4', 'valid'), checked('S5', 'valid', 'S4')];
    expect(markFailedSupport(steps).map(({ restsOnFailedStep }) => restsOnFailedStep)).toEqual([false, true, true, false, false]);
  });

  it('does not blame a step for resting on one that can only be weighed, unless that one is weak', () => {
    const steps = markFailedSupport([checked('S1', 'fair'), checked('S2', 'valid', 'S1'), checked('S3', 'weak'), checked('S4', 'valid', 'S3'), checked('S5', 'valid')]);
    expect(steps.map(({ restsOnFailedStep }) => restsOnFailedStep)).toEqual([false, false, false, true, false]);
    expect(steps.map((step) => supportOf(step, steps))).toEqual(['weighed', 'weighed', 'failed', 'failed', 'proven']);
  });

  it('survives steps that refer to each other or to nothing', () => {
    const steps = [checked('S1', 'valid', 'S2'), checked('S2', 'valid', 'S1'), checked('S3', 'valid', 'S9')];
    expect(markFailedSupport(steps).map(({ restsOnFailedStep }) => restsOnFailedStep)).toEqual([false, false, false]);
  });
});
