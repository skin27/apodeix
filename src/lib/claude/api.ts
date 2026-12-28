import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { MODEL, type Send } from './client.ts';

const DOLLARS_PER_INPUT_TOKEN = 4 / 1_000_000;
const DOLLARS_PER_OUTPUT_TOKEN = 20 / 1_000_000;

/** Asks Claude through the API, paid for by the API account of whoever runs this. */
export function apiSend(): Send {
  const client = new Anthropic();
  return async ({ purpose, effort, system, prompt, schema }) => {
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16_000,
      system,
      messages: [{ role: 'user', content: prompt }],
      output_config: { effort, format: betaZodOutputFormat(schema) },
      // If a safety filter declines a harmless text, another Claude model answers instead.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
    });
    const dollars = response.usage.input_tokens * DOLLARS_PER_INPUT_TOKEN + response.usage.output_tokens * DOLLARS_PER_OUTPUT_TOKEN;
    if (response.stop_reason === 'refusal') throw new Error(`Claude declined to ${purpose} this text`);
    const text = response.content.findLast((block) => block.type === 'text')?.text;
    if (response.stop_reason !== 'end_turn' || text === undefined) return { dollars, problem: `stopped because of ${response.stop_reason}` };
    try {
      return { dollars, answer: JSON.parse(text) };
    } catch {
      return { dollars, problem: 'the answer was not valid JSON' };
    }
  };
}
