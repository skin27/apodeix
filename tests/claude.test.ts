import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { readResult } from '../src/lib/claude/claudeCode.ts';
import { BudgetError, createClaude, type Reply } from '../src/lib/claude/client.ts';

const question = { purpose: 'compare', effort: 'low', system: '', prompt: '', schema: z.object({ word: z.string() }) } as const;

function replies(...list: Reply[]) {
  let calls = 0;
  return { send: async () => list[calls++]!, calls: () => calls };
}

describe('asking Claude', () => {
  it('asks once more after an unusable answer, and counts the cost of both', async () => {
    const { send } = replies({ dollars: 0.1, answer: { wrong: 1 } }, { dollars: 0.2, answer: { word: 'yes' } });
    const claude = createClaude(send, 1);
    expect(await claude.ask(question)).toEqual({ word: 'yes' });
    expect(claude.costInDollars()).toBeCloseTo(0.3);
  });

  it('gives up after two unusable answers', async () => {
    const { send, calls } = replies({ dollars: 0, problem: 'cut off' }, { dollars: 0, problem: 'cut off' });
    await expect(createClaude(send, 1).ask(question)).rejects.toThrow('cut off');
    expect(calls()).toBe(2);
  });

  it('does not ask anything more once the limit is reached', async () => {
    const { send, calls } = replies({ dollars: 1, answer: { word: 'yes' } });
    const claude = createClaude(send, 1);
    await claude.ask(question);
    await expect(claude.ask(question)).rejects.toThrow(BudgetError);
    expect(calls()).toBe(1);
  });
});

describe('the output of Claude Code', () => {
  const output = (fields: object) => JSON.stringify({ is_error: false, subtype: 'success', total_cost_usd: 0.01, ...fields });

  it('returns the structured answer and its cost', () => {
    expect(readResult(output({ structured_output: { word: 'yes' } }))).toEqual({ dollars: 0.01, answer: { word: 'yes' } });
  });

  it('stops when Claude Code is not logged in, even though it calls that a success', () => {
    expect(() => readResult(output({ is_error: true, result: 'Not logged in' }))).toThrow('Not logged in');
  });

  it('allows another try when the answer had the wrong form', () => {
    expect(readResult(output({ is_error: true, subtype: 'error_max_structured_output_retries' }))).toHaveProperty('problem');
    expect(readResult(output({}))).toHaveProperty('problem');
  });
});
