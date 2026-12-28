import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { apiSend } from './lib/claude/api.ts';
import { claudeCodeSend } from './lib/claude/claudeCode.ts';
import { createClaude } from './lib/claude/client.ts';
import { assertLeanWorks } from './lib/lean/check.ts';
import { dockerRunner, localRunner } from './lib/lean/runner.ts';
import { checkText } from './lib/pipeline.ts';
import { countsText } from './lib/export.ts';
import { labelOf, supportOf, type Report } from './lib/report.ts';

const USAGE = `Usage: npm run check -- <text file> [options]

  --max-cost <dollars>   Stop asking Claude once this much is spent (default 1)
  --claude-code          Ask Claude through your own Claude Code login instead of the API
  --json                 Print the whole report, including the Lean code
  --unsandboxed-lean     Use the Lean on this computer instead of the Docker sandbox.
                         Only for texts you trust: checking a Lean file can run code.`;

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      'max-cost': { type: 'string', default: '1' },
      'claude-code': { type: 'boolean', default: false },
      json: { type: 'boolean', default: false },
      'unsandboxed-lean': { type: 'boolean', default: false },
    },
  });
  const maxCost = Number(values['max-cost']);
  if (positionals.length !== 1 || !(maxCost > 0)) throw new Error(USAGE);

  const text = await readFile(positionals[0]!, 'utf8');
  const lean = values['unsandboxed-lean'] ? localRunner : dockerRunner;
  await assertLeanWorks(lean);

  const claude = createClaude(values['claude-code'] ? claudeCodeSend : apiSend(), maxCost);
  const report = await checkText({ lean, claude }, text);
  console.log(values.json ? JSON.stringify(report, null, 2) : format(report));
}

function format({ steps, mainConclusion, costInDollars }: Report): string {
  const lines = [`Result: ${countsText({ steps })}`];
  if (mainConclusion) {
    const main = steps.find(({ id }) => id === mainConclusion.stepId)!;
    const support = { proven: 'follows all the way down', weighed: 'rests partly on steps that can only be weighed', failed: 'not shown to follow' };
    lines.push(`Main conclusion (${main.id}): ${support[supportOf(main, steps)]}`);
  }
  for (const step of steps) {
    const { id, premises, conclusion, outcome, assessment, restsOnFailedStep } = step;
    lines.push('', `${id}  ${labelOf(step).toUpperCase()}${restsOnFailedStep ? ', rests on a failed step' : ''}`);
    for (const premise of premises) lines.push(`  Assumes: ${premise.text}${premise.fromStep ? ` (from ${premise.fromStep})` : ''}`);
    lines.push(`  Concludes (${conclusion.level}): ${conclusion.text}`);
    if (assessment) {
      lines.push(`  Takes for granted: ${assessment.assumption}`, `  For it: ${assessment.support}`, `  Against it: ${assessment.objection}`);
      lines.push(`  Would make it stronger: ${assessment.improvement}`, '  (Weighed by Claude, not proven)');
    }
    if (!outcome) continue;
    if (outcome.reading) lines.push(`  I read this as: ${outcome.reading}`);
    if (outcome.uncertainTranslation) lines.push(`  Translation uncertain: ${outcome.uncertainTranslation}`);
    lines.push(`  Why: ${outcome.explanation}`);
    if (outcome.logic) lines.push(`  Logic used: ${outcome.logic}`);
    if (outcome.fallacy) lines.push(`  Known mistake: ${outcome.fallacy}`);
    if (outcome.missingPremise) lines.push(`  Would follow if you also assume (added by apodeix): ${outcome.missingPremise}`);
    if (outcome.missingPremiseNote) lines.push(`  ${outcome.missingPremiseNote.obvious ? 'Easy to accept' : 'Needs an argument'}: ${outcome.missingPremiseNote.why}`);
  }
  return [...lines, '', `Cost: $${costInDollars.toFixed(3)}`].join('\n');
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
