import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { apiSend } from './lib/claude/api.ts';
import { claudeCodeSend } from './lib/claude/claudeCode.ts';
import { createClaude } from './lib/claude/client.ts';
import { assertLeanWorks } from './lib/lean/check.ts';
import { dockerRunner, localRunner } from './lib/lean/runner.ts';
import { checkText } from './lib/pipeline.ts';
import type { Report } from './lib/report.ts';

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

function format({ steps, score, mainConclusion, costInDollars }: Report): string {
  const lines = [
    score
      ? `Validity score: ${Math.round(score.value * 100)}% (${score.valid} of ${score.decided} decided steps valid, ${score.undecided} undecided)`
      : 'Validity score: none, because no deductive step was decided',
  ];
  if (mainConclusion) lines.push(`Main conclusion (${mainConclusion.stepId}): ${mainConclusion.supported ? 'supported' : 'not supported'} all the way down`);
  for (const { id, kind, premises, conclusion, outcome, restsOnFailedStep } of steps) {
    lines.push('', `${id}  ${outcome ? outcome.verdict.toUpperCase() : `NOT DEDUCTIVE (${kind})`}${restsOnFailedStep ? ', rests on a failed step' : ''}`);
    for (const premise of premises) lines.push(`  Assumes: ${premise.text}${premise.fromStep ? ` (from ${premise.fromStep})` : ''}`);
    lines.push(`  Concludes: ${conclusion.text}`);
    if (!outcome) continue;
    if (outcome.reading) lines.push(`  I read this as: ${outcome.reading}`);
    if (outcome.uncertainTranslation) lines.push(`  Translation uncertain: ${outcome.uncertainTranslation}`);
    lines.push(`  Why: ${outcome.explanation}`);
    if (outcome.logic) lines.push(`  Logic used: ${outcome.logic}`);
    if (outcome.fallacy) lines.push(`  Known mistake: ${outcome.fallacy}`);
    if (outcome.missingPremise) lines.push(`  Would follow if you also assume (added by apodeix): ${outcome.missingPremise}`);
  }
  return [...lines, '', `Cost: $${costInDollars.toFixed(3)}`].join('\n');
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
