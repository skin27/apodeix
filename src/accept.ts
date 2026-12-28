/** Runs the example texts through the real Claude and Lean, and compares the reports with what the design expects. */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { apiSend } from './lib/claude/api.ts';
import { claudeCodeSend } from './lib/claude/claudeCode.ts';
import { createClaude } from './lib/claude/client.ts';
import { dockerRunner } from './lib/lean/runner.ts';
import { checkText, mapLimited } from './lib/pipeline.ts';
import { labelOf, type Outcome, type Report } from './lib/report.ts';

const main = ({ steps, mainConclusion }: Report): Outcome | null | undefined => steps.find(({ id }) => id === mainConclusion?.stepId)?.outcome;

const allValid = ({ steps }: Report): boolean => steps.length > 0 && steps.every(({ outcome }) => outcome?.verdict === 'valid');

const EXPECTED: Record<string, (report: Report) => boolean | undefined> = {
  socrates: allValid,
  penguins: (report) => allValid(report) && report.steps.some(({ premises }) => premises.some(({ text }) => /all birds/i.test(text))),
  rain: (report) => main(report)?.verdict === 'invalid' && !main(report)?.missingPremise,
  descartes: (report) => main(report)?.verdict === 'invalid' && /think/i.test(main(report)?.missingPremise ?? ''),
  sandwich: (report) => main(report)?.verdict === 'invalid' && /equivocation/i.test(main(report)?.fallacy ?? ''),
  ought: (report) => main(report)?.verdict === 'valid' && main(report)?.logic?.includes('obligation'),
  barber: (report) => report.steps.some(({ outcome }) => outcome?.verdict === 'contradictory premises'),
  chess: (report) => main(report)?.verdict === 'valid' && main(report)?.logic?.includes('possibility'),
  acorn: (report) => main(report)?.verdict === 'invalid' && /can/i.test(main(report)?.fallacy ?? ''),
  freud: ({ steps }) => steps.filter(({ assessment }) => assessment).length > steps.length / 2,
};

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { 'claude-code': { type: 'boolean', default: false }, rounds: { type: 'string', default: '1' } },
});
const names = positionals.length > 0 ? positionals : Object.keys(EXPECTED);
const runs = Array.from({ length: Number(values.rounds) }, (_, round) => names.map((name) => ({ name, round: round + 1 }))).flat();
await mkdir('reports', { recursive: true });

let total = 0;
const passed = await mapLimited(runs, 3, async ({ name, round }) => {
  const start = Date.now();
  const claude = createClaude(values['claude-code'] ? claudeCodeSend : apiSend(), 1);
  let result: string;
  let ok = false;
  try {
    const report = await checkText({ claude, lean: dockerRunner }, await readFile(`examples/${name}.txt`, 'utf8'));
    await writeFile(`reports/${name}-${round}.json`, JSON.stringify(report, null, 2));
    ok = Boolean(EXPECTED[name]!(report));
    result = report.steps
      .map((step) => ({ ...step, label: labelOf(step).toLowerCase() }))
      .map(({ id, label, outcome }) => `${id} ${[label, outcome?.fallacy, outcome?.missingPremise && `missing: ${outcome.missingPremise}`, outcome?.uncertainTranslation && 'uncertain'].filter(Boolean).join(', ')}`)
      .join(' | ');
  } catch (error) {
    result = String(error);
  }
  total += claude.costInDollars();
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name} ${round}  ${Math.round((Date.now() - start) / 1000)}s $${claude.costInDollars().toFixed(3)}  ${result}`);
  return ok;
});
console.log(`${passed.filter(Boolean).length} of ${passed.length} as expected, $${total.toFixed(2)}`);
process.exitCode = passed.every(Boolean) ? 0 : 1;
