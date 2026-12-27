import type { CheckEvent, Report } from './report.ts';

/** One check of a text that the server is working on, as far as it has come. */
export class RunningCheck {
  running = $state(false);
  report = $state<Report | null>(null);
  problem = $state<string | null>(null);
  #abort: AbortController | null = null;

  /** Resolves to the id of the saved report, or to null when the check failed or was stopped. */
  async start(text: string, maxDollars: number, again: boolean): Promise<string | null> {
    const abort = new AbortController();
    this.#abort = abort;
    this.running = true;
    this.report = null;
    this.problem = null;
    try {
      const response = await fetch('/api/check', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text, maxDollars, again }),
        signal: abort.signal,
      });
      if (!response.ok || !response.body) throw new Error(`The check could not start (${response.status}).`);
      for await (const event of events(response.body)) {
        if (event.type === 'saved') return event.id;
        if (event.type === 'failed') throw new Error(event.message);
        this.report = event.report;
      }
      throw new Error('The check ended too early.');
    } catch (error) {
      if (!abort.signal.aborted) this.problem = error instanceof Error ? error.message : String(error);
      this.report = null;
      return null;
    } finally {
      this.running = false;
    }
  }

  stop(): void {
    this.#abort?.abort();
  }
}

async function* events(body: ReadableStream<Uint8Array<ArrayBuffer>>): AsyncGenerator<CheckEvent> {
  const reader = body.pipeThrough(new TextDecoderStream()).getReader();
  let rest = '';
  for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
    const lines = (rest + chunk.value).split('\n');
    rest = lines.pop()!;
    for (const line of lines) yield JSON.parse(line);
  }
}
