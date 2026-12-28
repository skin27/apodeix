import { NoAnswerError, type Claude } from './claude/client.ts';
import { analyse, compare, prove, readBack, repair, translate, weigh } from './claude/questions.ts';
import { checkProof, checkStatement, proveAutomatically } from './lean/check.ts';
import type { LeanRunner } from './lean/runner.ts';
import { concludesPossibility, logicOf, renderDefinition, type Statement } from './lean/statement.ts';
import { markFailedSupport, MAX_WORDS, type Assessment, type Outcome, type Report, type Sentence, type SourceStep } from './report.ts';

const ATTEMPTS = 3;
const REPAIR_ATTEMPTS = 2;
/** Each step runs several Claude and Lean processes, so a long text must not start all its steps at once. */
const STEPS_AT_ONCE = 3;

export class InputError extends Error {}

export interface Tools {
  claude: Claude;
  lean: LeanRunner;
}

/** Calls `onProgress` with an unfinished report as soon as the steps are known, and again after each of them. */
export async function checkText(tools: Tools, text: string, onProgress: (report: Report) => void = () => {}): Promise<Report> {
  const words = text.split(/\s+/).filter(Boolean).length;
  if (words === 0) throw new InputError('There is no text to check.');
  if (words > MAX_WORDS) throw new InputError(`This text has ${words} words. The limit is ${MAX_WORDS}, so please check one part at a time.`);

  const sentences = splitSentences(text);
  const source = sentences.map((sentence) => sentence.text);
  const analysis = await analyse(tools.claude, source);
  const deductive = analysis.steps.filter(({ kind }) => kind === 'deductive');
  const others = analysis.steps.filter(({ kind }) => kind !== 'deductive');
  const outcomes = new Map<SourceStep, Outcome>();
  let assessments: Map<string, Assessment> | null = null;
  const report = (): Report => {
    const steps = markFailedSupport(
      analysis.steps.map((step) => {
        const outcome = outcomes.get(step) ?? null;
        const isOther = step.kind !== 'deductive';
        const assessment = (isOther && assessments?.get(step.id)) || null;
        return { ...step, outcome, assessment, pending: isOther ? !assessments : !outcome };
      }),
    );
    const main = steps.find(({ id, pending }) => id === analysis.mainConclusionStep && !pending);
    return {
      sentences,
      steps,
      mainConclusion: main ? { stepId: main.id } : null,
      costInDollars: tools.claude.costInDollars(),
    };
  };

  onProgress(report());
  const weighing = async () => {
    if (others.length === 0) return;
    assessments = await weighSteps(tools.claude, source, others);
    onProgress(report());
  };
  await Promise.all([
    weighing(),
    mapLimited(deductive, STEPS_AT_ONCE, async (step) => {
      outcomes.set(step, await checkStep(tools, source, step));
      onProgress(report());
    }),
  ]);
  return report();
}

async function weighSteps(claude: Claude, source: string[], steps: SourceStep[]): Promise<Map<string, Assessment>> {
  try {
    const { assessments } = await weigh(claude, source, steps);
    return new Map(assessments.map(({ id, ...assessment }) => [id, assessment]));
  } catch (error) {
    if (error instanceof NoAnswerError) return new Map();
    throw error;
  }
}

/** Like Promise.all over a map, in the same order, but with at most `limit` running at any moment. */
export async function mapLimited<Item, Result>(items: Item[], limit: number, work: (item: Item) => Promise<Result>): Promise<Result[]> {
  const results: Result[] = [];
  const queue = items.entries();
  const worker = async () => {
    for (const [index, item] of queue) results[index] = await work(item);
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

/** An empty line starts a new paragraph. Line breaks within a paragraph are only layout. */
export function splitSentences(text: string): Sentence[] {
  const segmenter = new Intl.Segmenter('en', { granularity: 'sentence' });
  return text
    .split(/\r?\n[^\S\n]*\r?\n/)
    .map((paragraph) => paragraph.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .flatMap((paragraph, index) => Array.from(segmenter.segment(paragraph), ({ segment }) => ({ text: segment.trim(), paragraph: index })));
}

async function checkStep(tools: Tools, source: string[], step: SourceStep): Promise<Outcome> {
  try {
    return await translateAndDecide(tools, source, step);
  } catch (error) {
    // One unanswered question should not throw away the rest of a report that has been paid for.
    if (error instanceof NoAnswerError) return notChecked(`This step was not checked. ${error.message}`);
    throw error;
  }
}

function notChecked(explanation: string): Outcome {
  return {
    verdict: 'undecided', explanation, statement: null, logic: null, reading: null,
    uncertainTranslation: null, missingPremise: null, missingPremiseNote: null, fallacy: null, lean: null,
  };
}

async function translateAndDecide(tools: Tools, source: string[], step: SourceStep): Promise<Outcome> {
  const statement = await translateStep(tools, step);
  if (typeof statement === 'string') return notChecked('This step could not be put into logic.');
  // From here on the statement is fixed. Reading it back does not depend on the verdict, so both run at once.
  const [decision, reading] = await Promise.all([decide(tools, source, step, statement), readBack(tools.claude, statement)]);
  return {
    ...decision,
    statement,
    logic: logicOf(statement),
    reading: `${reading.premises.join(' ')} Therefore: ${reading.conclusion}`,
    uncertainTranslation: await compare(tools.claude, step, reading, decision.verdict),
  };
}

/** Returns the statement, or the last problem when none of the attempts was usable. */
async function translateStep({ claude, lean }: Tools, step: SourceStep): Promise<Statement | string> {
  const problems: string[] = [];
  while (problems.length < ATTEMPTS) {
    const statement = await translate(claude, step, problems);
    const problem = await problemWith(lean, step, statement);
    if (!problem) return statement;
    problems.push(`${JSON.stringify(statement)}\nProblem: ${problem}`);
  }
  return problems.at(-1)!;
}

async function problemWith(lean: LeanRunner, step: SourceStep, statement: Statement): Promise<string | null> {
  if (statement.premises.length !== step.premises.length) return `Expected ${step.premises.length} premises, got ${statement.premises.length}`;
  const result = await checkStatement(lean, statement);
  if (!result.accepted) return result.reason;
  // Hidden inside a predicate, "can" would be lost, and the step would be blamed for not showing that something happens.
  if (step.conclusion.level !== 'actual' && !concludesPossibility(statement)) return `The conclusion only claims that something is ${step.conclusion.level}, but its formula does not say so`;
  return null;
}

type Decision = Pick<Outcome, 'verdict' | 'explanation' | 'missingPremise' | 'missingPremiseNote' | 'fallacy' | 'lean'>;

async function decide({ claude, lean }: Tools, source: string[], step: SourceStep, statement: Statement): Promise<Decision> {
  const nothing = { missingPremise: null, missingPremiseNote: null, fallacy: null };
  const [contradiction, automatic] = await Promise.all([
    proveAutomatically(lean, statement, 'contradictory'),
    proveAutomatically(lean, statement, 'valid'),
  ]);
  const contradictory = {
    ...nothing,
    verdict: 'contradictory premises' as const,
    explanation: 'The premises cannot all be true together, so anything would follow from them.',
  };
  if (contradiction.accepted) return { ...contradictory, lean: contradiction.source };
  const valid = { ...nothing, verdict: 'valid' as const, explanation: 'If the premises are true, the conclusion has to be true as well.' };
  if (automatic.accepted) return { ...valid, lean: automatic.source };

  const definition = renderDefinition(statement, 'valid');
  const failures: string[] = [];
  while (failures.length < ATTEMPTS) {
    const { claim, proof } = await prove(claude, definition, failures);
    const result = await checkProof(lean, statement, claim, proof);
    if (!result.accepted) {
      failures.push(`Claim: ${claim}\n${proof}\nLean said: ${result.reason}`);
    } else if (claim !== 'invalid') {
      return { ...(claim === 'valid' ? valid : contradictory), lean: result.source };
    } else {
      return { verdict: 'invalid', lean: result.source, ...(await explainFailure({ claude, lean }, source, step, statement, definition, proof)) };
    }
  }
  return { ...nothing, verdict: 'undecided', explanation: 'Neither a proof nor a counterexample was found.', lean: null };
}

async function explainFailure(
  { claude, lean }: Tools, source: string[], step: SourceStep, statement: Statement, definition: string, counterexample: string,
): Promise<Pick<Outcome, 'explanation' | 'fallacy' | 'missingPremise' | 'missingPremiseNote'>> {
  const failures: string[] = [];
  for (;;) {
    const { explanation, fallacy, missingPremise } = await repair(claude, source, step, statement, definition, counterexample, failures);
    const problem = missingPremise && (await problemWithRepair(lean, statement, missingPremise));
    if (missingPremise && !problem) {
      const { text, sentence, obvious, why, formula } = missingPremise;
      return { explanation, fallacy, missingPremise: text, missingPremiseNote: { sentence: source[(sentence ?? 0) - 1] ? sentence : null, obvious, why, formula } };
    }
    if (problem) failures.push(`${missingPremise.formula}\nwith the proof\n${missingPremise.proof}\nProblem: ${problem}`);
    if (!problem || failures.length === REPAIR_ATTEMPTS) return { explanation, fallacy, missingPremise: null, missingPremiseNote: null };
  }
}

/**
 * A missing premise has to make the step valid together with the others. One that already gives the conclusion
 * by itself, or contradicts the other premises, would do that too without explaining anything.
 */
async function problemWithRepair(lean: LeanRunner, statement: Statement, missing: { formula: string; proof: string }): Promise<string | null> {
  const repaired = { ...statement, premises: [...statement.premises, missing.formula] };
  const [automatic, alone, contradiction] = await Promise.all([
    proveAutomatically(lean, repaired, 'valid'),
    proveAutomatically(lean, { ...statement, premises: [missing.formula] }, 'valid'),
    proveAutomatically(lean, repaired, 'contradictory'),
  ]);
  if (alone.accepted) return 'It gives the conclusion all by itself, without the stated premises';
  if (contradiction.accepted) return 'It contradicts the stated premises';
  if (automatic.accepted) return null;
  const result = await checkProof(lean, repaired, 'valid', missing.proof);
  return result.accepted ? null : `Lean said: ${result.reason}`;
}
