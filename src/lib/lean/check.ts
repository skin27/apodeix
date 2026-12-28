import type { LeanOutput, LeanRunner } from './runner.ts';
import { UnsafeLeanError } from './formula.ts';
import { renderDefinition, renderProof, type Claim, type Statement } from './statement.ts';

export type CheckResult = { accepted: true; source: string } | { accepted: false; reason: string };

/** The axioms of ordinary classical mathematics. Anything else means that the proof assumed something extra. */
const STANDARD_AXIOMS = new Set(['propext', 'Classical.choice', 'Quot.sound']);

const AUTOMATIC_PROOF = 'unfold Step\nintros\nfirst | grind | (simp_all; done) | (exfalso; grind)';

/** Finds out that Lean is missing before anyone pays for a translation. */
export async function assertLeanWorks(lean: LeanRunner): Promise<void> {
  const result = await checkStatement(lean, { vocabulary: [{ name: 'P', type: 'Prop', meaning: 'P' }], premises: ['P'], conclusion: 'P' });
  if (!result.accepted) throw new Error(`Lean does not work: ${result.reason}`);
}

/** Whether Lean understands the statement at all. Says nothing about whether it holds. */
export async function checkStatement(lean: LeanRunner, statement: Statement): Promise<CheckResult> {
  return guarded(async () => {
    const source = renderDefinition(statement, 'valid');
    return failure(await lean(source)) ?? { accepted: true, source };
  });
}

/** Whether Lean accepts this proof of this claim, without gaps or extra assumptions. */
export async function checkProof(lean: LeanRunner, statement: Statement, claim: Claim, proof: string): Promise<CheckResult> {
  return guarded(async () => {
    const source = renderProof(statement, claim, proof);
    const output = await lean(source);
    return failure(output) ?? axiomProblem(output) ?? { accepted: true, source };
  });
}

/** Tries Lean's own automation, which settles most simple valid steps without a language model. */
export async function proveAutomatically(
  lean: LeanRunner,
  statement: Statement,
  claim: Exclude<Claim, 'invalid'>,
): Promise<CheckResult> {
  return checkProof(lean, statement, claim, AUTOMATIC_PROOF);
}

async function guarded(check: () => Promise<CheckResult>): Promise<CheckResult> {
  try {
    return await check();
  } catch (error) {
    if (error instanceof UnsafeLeanError) return { accepted: false, reason: error.message };
    throw error;
  }
}

function failure({ exitCode, messages }: LeanOutput): CheckResult | undefined {
  const errors = messages.filter(({ severity }) => severity === 'error').map(({ data }) => data);
  if (errors.length > 0) return { accepted: false, reason: errors.join('\n') };
  if (exitCode !== 0) return { accepted: false, reason: `Lean stopped with exit code ${exitCode}` };
  return undefined;
}

function axiomProblem({ messages }: LeanOutput): CheckResult | undefined {
  const reports = messages.filter(({ data }) => data.startsWith("'verdict' "));
  if (reports.length !== 1) return { accepted: false, reason: 'Lean did not report what the proof depends on' };
  const report = reports[0]!.data.trim();
  if (report === "'verdict' does not depend on any axioms") return undefined;
  const listed = report.match(/^'verdict' depends on axioms: \[([^\]]*)\]$/)?.[1];
  const extra = listed?.split(',').map((axiom) => axiom.trim()).filter((axiom) => !STANDARD_AXIOMS.has(axiom));
  if (extra?.length === 0) return undefined;
  return { accepted: false, reason: `The proof is incomplete or assumes something extra: ${extra?.join(', ') ?? report}` };
}
