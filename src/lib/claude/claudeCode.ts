import { execFile } from 'node:child_process';
import { tmpdir } from 'node:os';
import { z } from 'zod';
import { MODEL, type Reply, type Send } from './client.ts';

const TIMEOUT_MS = 5 * 60_000;

/**
 * Asks Claude through the Claude Code installed on this computer, with the login of whoever runs this.
 * The text being checked is untrusted, so Claude gets no tools, and none of the user's own settings apply.
 */
export const claudeCodeSend: Send = (question) => {
  // Claude Code rewrites the user's own settings file on every run. Two runs at once can find it half written.
  const reply = previous.then(() => askClaudeCode(question));
  previous = reply.catch(() => {});
  return reply;
};
let previous: Promise<unknown> = Promise.resolve();

const askClaudeCode: Send = async ({ effort, system, prompt, schema }) => {
  const args = [
    '--print', '--safe-mode', '--tools', '', '--strict-mcp-config', '--no-session-persistence',
    '--model', MODEL, '--effort', effort, '--system-prompt', system,
    '--output-format', 'json', '--json-schema', JSON.stringify(z.toJSONSchema(schema, { target: 'draft-7' })),
  ];
  return new Promise((resolve, reject) => {
    const child = execFile('claude', args, { cwd: tmpdir(), timeout: TIMEOUT_MS, maxBuffer: 10_000_000, windowsHide: true }, (error, stdout, stderr) => {
      try {
        resolve(readResult(stdout));
      } catch (problem) {
        reject(stdout.trim() || !error ? problem : new Error(`Claude Code failed: ${stderr.trim() || error.message}`));
      }
    });
    child.stdin!.on('error', () => {}); // The callback above reports why Claude Code stopped reading.
    child.stdin!.end(prompt);
  });
};

const Result = z.object({
  is_error: z.boolean(),
  subtype: z.string(),
  result: z.string().optional(),
  total_cost_usd: z.number(),
  structured_output: z.unknown().optional(),
});

export function readResult(stdout: string): Reply {
  const result = Result.parse(JSON.parse(stdout));
  const dollars = result.total_cost_usd;
  if (result.subtype === 'error_max_structured_output_retries') return { dollars, problem: 'the answer did not fit the requested form' };
  // Not being logged in, or having reached a usage limit: asking again would fail in the same way.
  if (result.is_error) throw new Error(`Claude Code could not answer: ${result.result ?? result.subtype}`);
  if (result.structured_output === undefined) return { dollars, problem: 'the answer had no structured part' };
  return { dollars, answer: result.structured_output };
}
