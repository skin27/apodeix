import type { Statement } from './lean/statement.ts';

/** Longer texts are refused instead of being cut off. */
export const MAX_WORDS = 3000;

export type StepKind = 'deductive' | 'analogy' | 'induction' | 'best explanation';

/** How much a statement claims. Each level includes the ones after it: what is actual is also possible. */
export type Level = 'actual' | 'possible in practice' | 'possible in principle';

export interface SourceStep {
  id: string;
  kind: StepKind;
  /** `fromStep` names the earlier step whose conclusion is used here, `sentence` the numbered source sentence. */
  premises: { text: string; sentence: number | null; fromStep: string | null; level: Level }[];
  conclusion: { text: string; sentence: number | null; level: Level };
}

export type Verdict = 'valid' | 'invalid' | 'undecided' | 'contradictory premises';

/** What was checked, how it reads, and what Lean accepted. */
export interface Outcome {
  verdict: Verdict;
  explanation: string;
  statement: Statement | null;
  /** The kind of logic the statement uses, in words. */
  logic: string | null;
  reading: string | null;
  /** Why the reading does not match the source, or null when it does. */
  uncertainTranslation: string | null;
  missingPremise: string | null;
  /** Claude's opinion on the missing premise, with the sentence in which the text itself says it. */
  missingPremiseNote: { sentence: number | null; obvious: boolean; why: string; /** Absent in older reports. */ formula?: string } | null;
  fallacy: string | null;
  lean: string | null;
}

/** What Claude thinks of a non-deductive step. An opinion, never a verdict. */
export interface Assessment {
  strength: 'strong' | 'fair' | 'weak';
  assumption: string;
  support: string;
  objection: string;
  improvement: string;
}

export interface CheckedStep extends SourceStep {
  /** True while a report is still being filled in and this step has not been settled. */
  pending: boolean;
  /** Null for a non-deductive step, which cannot be valid or invalid, and while pending. */
  outcome: Outcome | null;
  /** Null for a deductive step, while pending, and when Claude gave no answer. */
  assessment: Assessment | null;
  restsOnFailedStep: boolean;
}

export interface Sentence {
  text: string;
  /** Counted from 0. */
  paragraph: number;
}

export interface Report {
  sentences: Sentence[];
  steps: CheckedStep[];
  mainConclusion: { stepId: string } | null;
  costInDollars: number;
}

type Checked = Pick<CheckedStep, 'id' | 'premises' | 'outcome' | 'assessment' | 'pending'>;

/** The steps whose conclusions a step uses, directly or through other steps. */
function sourcesOf<Step extends Checked>(step: Step, steps: Step[]): Step[] {
  const found = new Set([step]);
  for (const { premises } of found) {
    for (const { fromStep } of premises) {
      const source = steps.find(({ id }) => id === fromStep);
      if (source) found.add(source);
    }
  }
  found.delete(step);
  return [...found];
}

/** Not valid, or weighed as weak. A step that can only be weighed has not failed because of that. */
function hasFailed({ outcome, assessment, pending }: Checked): boolean {
  return !pending && (outcome ? outcome.verdict !== 'valid' : assessment?.strength === 'weak');
}

export function markFailedSupport(steps: Omit<CheckedStep, 'restsOnFailedStep'>[]): CheckedStep[] {
  return steps.map((step) => ({ ...step, restsOnFailedStep: sourcesOf(step, steps).some(hasFailed) }));
}

/** Whether a conclusion holds up all the way down, and if so, whether that is proven or partly a matter of weighing. */
export function supportOf(step: CheckedStep, steps: CheckedStep[]): 'proven' | 'weighed' | 'failed' {
  if (step.restsOnFailedStep || hasFailed(step)) return 'failed';
  return [step, ...sourcesOf(step, steps)].every(({ outcome }) => outcome) ? 'proven' : 'weighed';
}

/** What the server tells the page while it checks a text, one per line. */
export type CheckEvent = { type: 'progress'; report: Report } | { type: 'saved'; id: string } | { type: 'failed'; message: string };

/** Whether the missing premise is too much to be taken for granted. */
export function needsArgument({ missingPremiseNote }: Outcome): boolean {
  return missingPremiseNote?.obvious === false;
}

/** How a step turned out, in the words the reader sees. */
export function labelOf({ kind, outcome, assessment, pending }: CheckedStep): string {
  if (pending) return 'Checking';
  if (!outcome) {
    const name = { analogy: 'Analogy', induction: 'Induction', 'best explanation': 'Best explanation', deductive: 'Undecided' }[kind];
    return assessment ? `${name}: ${assessment.strength}` : name;
  }
  if (outcome.missingPremise) return needsArgument(outcome) ? 'Missing argument' : 'Missing premise';
  return { valid: 'Valid', invalid: 'Invalid', undecided: 'Undecided', 'contradictory premises': 'Contradictory premises' }[outcome.verdict];
}

/** The name of the colour that goes with it, as a class in app.css. */
export function toneOf({ outcome, pending }: CheckedStep): string {
  if (pending) return 'pending';
  if (!outcome) return 'unjudged';
  if (outcome.missingPremise && !needsArgument(outcome)) return 'missing';
  return outcome.verdict === 'contradictory premises' ? 'contradiction' : outcome.verdict;
}

export interface Count {
  label: string;
  count: number;
  tone: string;
  /** Lean gives verdicts, Claude gives opinions. They are never added up. */
  by: 'Lean' | 'Claude' | 'nobody';
}

const RESULTS = ['valid', 'missing a premise', 'missing an argument', 'invalid', 'with contradictory premises', 'undecided', 'strong', 'fair', 'weak', 'not weighed'] as const;

function resultOf({ outcome, assessment }: CheckedStep): (typeof RESULTS)[number] {
  if (!outcome) return assessment?.strength ?? 'not weighed';
  if (outcome.missingPremise) return needsArgument(outcome) ? 'missing an argument' : 'missing a premise';
  return outcome.verdict === 'contradictory premises' ? 'with contradictory premises' : outcome.verdict;
}

/** How many settled steps turned out which way, always in the same order. */
export function countsOf(steps: CheckedStep[]): Count[] {
  const groups = Object.groupBy(steps.filter(({ pending }) => !pending), resultOf);
  return RESULTS.flatMap((label) => {
    const [first, ...rest] = groups[label] ?? [];
    return first ? [{ label, count: rest.length + 1, tone: toneOf(first), by: first.outcome ? ('Lean' as const) : first.assessment ? ('Claude' as const) : ('nobody' as const) }] : [];
  });
}
