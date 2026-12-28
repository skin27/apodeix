import { z } from 'zod';

export interface Question<Schema extends z.ZodType> {
  purpose: 'analyse' | 'weigh' | 'translate' | 'read back' | 'compare' | 'prove' | 'repair';
  effort: 'low' | 'medium' | 'high';
  system: string;
  prompt: string;
  schema: Schema;
}

export interface Claude {
  ask<Schema extends z.ZodType>(question: Question<Schema>): Promise<z.infer<Schema>>;
  costInDollars(): number;
}

/** One request to Claude, over whichever route. Throws when asking again would not help. */
export type Send = (question: Question<z.ZodType>) => Promise<Reply>;
export type Reply = { dollars: number } & ({ answer: unknown } | { problem: string });

/** Claude could not answer one question. What was found before is still good. */
export class NoAnswerError extends Error {}
export class BudgetError extends NoAnswerError {}

export const MODEL = 'claude-opus-5-6';
const TRIES = 2;

/**
 * Keeps track of the cost and asks once more when an answer is unusable.
 * The limit is checked before each call, so calls that are already running can take the total slightly over it.
 */
export function createClaude(send: Send, maxDollars: number, signal?: AbortSignal): Claude {
  let spent = 0;
  return {
    costInDollars: () => spent,
    async ask(question) {
      let problem = '';
      for (let attempt = 0; attempt < TRIES; attempt++) {
        signal?.throwIfAborted();
        if (spent >= maxDollars) throw new BudgetError(`The cost limit of $${maxDollars.toFixed(2)} was reached.`);
        const reply = await send(question);
        spent += reply.dollars;
        if ('problem' in reply) {
          problem = reply.problem;
          continue;
        }
        const parsed = question.schema.safeParse(reply.answer);
        if (parsed.success) return parsed.data as z.infer<typeof question.schema>;
        problem = z.prettifyError(parsed.error);
      }
      throw new NoAnswerError(`Claude gave no usable answer when asked to ${question.purpose}: ${problem}`);
    },
  };
}
