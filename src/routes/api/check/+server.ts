import { json } from '@sveltejs/kit';
import { z } from 'zod';
import { apiSend } from '#lib/claude/api.ts';
import { claudeCodeSend } from '#lib/claude/claudeCode.ts';
import { createClaude } from '#lib/claude/client.ts';
import { assertLeanWorks } from '#lib/lean/check.ts';
import { dockerRunner } from '#lib/lean/runner.ts';
import { checkText } from '#lib/pipeline.ts';
import type { CheckEvent } from '#lib/report.ts';
import { store } from '#lib/server/store.ts';
import type { RequestHandler } from './$types';

const Body = z.object({ text: z.string(), maxDollars: z.number().positive().max(100), again: z.boolean() });

/** Answers with one JSON event per line, so that the report can fill in while the check is running. */
export const POST: RequestHandler = async ({ request }) => {
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return json({ message: 'The text or the cost limit is missing.' }, { status: 400 });
  const { text, maxDollars, again } = body.data;
  // Leaving the page or pressing Stop ends the stream. Nothing more should be paid for after that.
  const stopped = new AbortController();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const encoder = new TextEncoder();
      const send = (event: CheckEvent) => {
        if (!stopped.signal.aborted) controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      };
      try {
        const known = again ? null : await store.latestFor(text);
        if (known) {
          send({ type: 'saved', id: known });
        } else {
          const start = Date.now();
          await assertLeanWorks(dockerRunner);
          const route = process.env.APODEIX_CLAUDE === 'claude-code' ? claudeCodeSend : apiSend();
          const claude = createClaude(route, maxDollars, stopped.signal);
          const report = await checkText({ claude, lean: dockerRunner }, text, (partial) => send({ type: 'progress', report: partial }));
          send({ type: 'saved', id: await store.save(text, Math.round((Date.now() - start) / 1000), report) });
        }
      } catch (error) {
        if (!stopped.signal.aborted) {
          console.error(error);
          send({ type: 'failed', message: error instanceof Error ? error.message : String(error) });
        }
      }
      if (!stopped.signal.aborted) controller.close();
    },
    cancel() {
      stopped.abort();
    },
  });
  return new Response(stream, { headers: { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store' } });
};
