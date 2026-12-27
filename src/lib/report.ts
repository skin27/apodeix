import type { Statement } from './lean/statement.ts';

/** Longer texts are refused instead of being cut off. */
export const MAX_WORDS = 3000;

export type StepKind = 'deductive' | 'analogy' | 'induction' | 'best explanation';

export interface SourceStep {
  id: string;
  kind: StepKind;
  /** `fromStep` names the earlier step whose conclusion is used here, `sentence` the numbered source sentence. */
  premises: { text: string; sentence: number | null; fromStep: string | null }[];
  conclusion: { text: string; sentence: number | null };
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
  fallacy: string | null;
  lean: string | null;
}

export interface CheckedStep extends SourceStep {
  /** True while a report is still being filled in and this step has not been settled. */
  pending: boolean;
  /** Null for a non-deductive step, which cannot be valid or invalid, and while pending. */
  outcome: Outcome | null;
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
  mainConclusion: { stepId: string; supported: boolean } | null;
  score: Score | null;
  costInDollars: number;
}

export interface Score {
  /** Between 0 and 1. */
  value: number;
  valid: number;
  decided: number;
  undecided: number;
}

/** Null when no deductive step was decided, because there is nothing to take a share of. */
export function validityScore(steps: Pick<CheckedStep, 'outcome'>[]): Score | null {
  const verdicts = steps.flatMap(({ outcome }) => (outcome ? [outcome.verdict] : []));
  const undecided = verdicts.filter((verdict) => verdict === 'undecided').length;
  const decided = verdicts.length - undecided;
  if (decided === 0) return null;
  const valid = verdicts.filter((verdict) => verdict === 'valid').length;
  return { value: valid / decided, valid, decided, undecided };
}

/** Marks every step that uses, directly or through other steps, a conclusion that did not turn out valid. */
export function markFailedSupport(steps: Omit<CheckedStep, 'restsOnFailedStep'>[]): CheckedStep[] {
  const byId = new Map(steps.map((step) => [step.id, step]));
  const restsOnFailed = (id: string, seen: Set<string>): boolean =>
    byId.get(id)!.premises.some(({ fromStep }) => {
      const source = fromStep === null ? undefined : byId.get(fromStep);
      if (!source || source.pending || seen.has(source.id)) return false;
      return source.outcome?.verdict !== 'valid' || restsOnFailed(source.id, new Set([...seen, source.id]));
    });
  return steps.map((step) => ({ ...step, restsOnFailedStep: restsOnFailed(step.id, new Set([step.id])) }));
}

/** What the server tells the page while it checks a text, one per line. */
export type CheckEvent = { type: 'progress'; report: Report } | { type: 'saved'; id: string } | { type: 'failed'; message: string };

/** How a step turned out, in the words the reader sees. */
export function labelOf({ kind, outcome, pending }: CheckedStep): string {
  if (pending) return 'Checking';
  if (!outcome) return { analogy: 'Analogy', induction: 'Induction', 'best explanation': 'Best explanation', deductive: 'Undecided' }[kind];
  if (outcome.missingPremise) return 'Missing premise';
  return { valid: 'Valid', invalid: 'Invalid', undecided: 'Undecided', 'contradictory premises': 'Contradictory premises' }[outcome.verdict];
}

/** The name of the colour that goes with it, as a class in app.css. */
export function toneOf({ outcome, pending }: CheckedStep): string {
  if (pending) return 'pending';
  if (!outcome) return 'unjudged';
  if (outcome.missingPremise) return 'missing';
  return outcome.verdict === 'contradictory premises' ? 'contradiction' : outcome.verdict;
}
