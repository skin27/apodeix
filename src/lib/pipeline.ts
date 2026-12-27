import { NoAnswerError, type Claude } from './claude/client.ts';
import { analyse, compare, prove, readBack, repair, translate } from './claude/questions.ts';
import { checkProof, checkStatement, proveAutomatically } from './lean/check.ts';
import type { LeanRunner } from './lean/runner.ts';
import { logicOf, renderDefinition, type Statement } from './lean/statement.ts';
import { markFailedSupport, MAX_WORDS, validityScore, type Outcome, type Report, type Sentence, type SourceStep } from './report.ts';

const ATTEMPTS = 3;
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
  const analysis = await analyse(tools.claude, sentences.map((sentence) => sentence.text));
  const outcomes = new Map<SourceStep, Outcome>();
  const report = (): Report => {
    const steps = markFailedSupport(
      analysis.steps.map((step) => {
        const outcome = outcomes.get(step) ?? null;
        return { ...step, outcome, pending: step.kind === 'deductive' && !outcome };
      }),
    );
    const main = steps.find(({ id, pending }) => id === analysis.mainConclusionStep && !pending);
    return {
      sentences,
      steps,
      mainConclusion: main ? { stepId: main.id, supported: main.outcome?.verdict === 'valid' && !main.restsOnFailedStep } : null,
      score: validityScore(steps),
      costInDollars: tools.claude.costInDollars(),
    };
  };

  onProgress(report());
  await mapLimited(analysis.steps.filter(({ kind }) => kind === 'deductive'), STEPS_AT_ONCE, async (step) => {
    outcomes.set(step, await checkStep(tools, step));
    onProgress(report());
  });
  return report();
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

async function checkStep(tools: Tools, step: SourceStep): Promise<Outcome> {
  try {
    return await translateAndDecide(tools, step);
  } catch (error) {
    // One unanswered question should not throw away the rest of a report that has been paid for.
    if (error instanceof NoAnswerError) return notChecked(`This step was not checked. ${error.message}`);
    throw error;
  }
}

function notChecked(explanation: string): Outcome {
  return {
    verdict: 'undecided', explanation, statement: null, logic: null, reading: null,
    uncertainTranslation: null, missingPremise: null, fallacy: null, lean: null,
  };
}

async function translateAndDecide(tools: Tools, step: SourceStep): Promise<Outcome> {
  const statement = await translateStep(tools, step);
  if (typeof statement === 'string') return notChecked('This step could not be put into logic.');
  // From here on the statement is fixed. Reading it back does not depend on the verdict, so both run at once.
  const [checked, reading] = await Promise.all([decide(tools, step, statement), describeReading(tools, step, statement)]);
  return { ...checked, statement, logic: logicOf(statement), ...reading };
}

/** Returns the statement, or the last problem when none of the attempts was usable. */
async function translateStep({ claude, lean }: Tools, step: SourceStep): Promise<Statement | string> {
  const problems: string[] = [];
  while (problems.length < ATTEMPTS) {
    const statement = await translate(claude, step, problems);
    const result =
      statement.premises.length === step.premises.length
        ? await checkStatement(lean, statement)
        : { accepted: false as const, reason: `Expected ${step.premises.length} premises, got ${statement.premises.length}` };
    if (result.accepted) return statement;
    problems.push(`${JSON.stringify(statement)}\nProblem: ${result.reason}`);
  }
  return problems.at(-1)!;
}

async function describeReading({ claude }: Tools, step: SourceStep, statement: Statement) {
  const reading = await readBack(claude, statement);
  return {
    reading: `${reading.premises.join(' ')} Therefore: ${reading.conclusion}`,
    uncertainTranslation: await compare(claude, step, reading),
  };
}

type Decision = Pick<Outcome, 'verdict' | 'explanation' | 'missingPremise' | 'fallacy' | 'lean'>;

async function decide({ claude, lean }: Tools, step: SourceStep, statement: Statement): Promise<Decision> {
  const nothing = { missingPremise: null, fallacy: null };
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
      const { explanation, fallacy, missingPremise } = await repair(claude, step, statement, definition, proof);
      const confirmed = missingPremise !== null && (await repairs(lean, statement, missingPremise));
      return { verdict: 'invalid', explanation, fallacy, missingPremise: confirmed ? missingPremise.text : null, lean: result.source };
    }
  }
  return { ...nothing, verdict: 'undecided', explanation: 'Neither a proof nor a counterexample was found.', lean: null };
}

/**
 * A missing premise has to make the step valid together with the others. One that already gives the conclusion
 * by itself, or contradicts the other premises, would do that too without explaining anything.
 */
async function repairs(lean: LeanRunner, statement: Statement, missing: { formula: string; proof: string }): Promise<boolean> {
  const repaired = { ...statement, premises: [...statement.premises, missing.formula] };
  const [automatic, alone, contradiction] = await Promise.all([
    proveAutomatically(lean, repaired, 'valid'),
    proveAutomatically(lean, { ...statement, premises: [missing.formula] }, 'valid'),
    proveAutomatically(lean, repaired, 'contradictory'),
  ]);
  if (alone.accepted || contradiction.accepted) return false;
  return automatic.accepted || (await checkProof(lean, repaired, 'valid', missing.proof)).accepted;
}
