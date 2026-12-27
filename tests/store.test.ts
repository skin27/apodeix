import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Report } from '../src/lib/report.ts';
import { createStore } from '../src/lib/server/store.ts';

const report: Report = { sentences: [], steps: [], mainConclusion: null, score: null, costInDollars: 0.1 };
let folder: string;
let store: ReturnType<typeof createStore>;

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'apodeix-'));
  store = createStore(join(folder, 'saved'));
  vi.useFakeTimers({ toFake: ['Date'] });
});
afterEach(async () => {
  vi.useRealTimers();
  await rm(folder, { recursive: true });
});

it('has nothing before the first report', async () => {
  expect(await store.recent(5)).toEqual([]);
  expect(await store.latestFor('I think.')).toBeNull();
});

it('finds the newest report of the same text, whatever its line endings', async () => {
  vi.setSystemTime(1000);
  await store.save('I think.\nI am.', 3, report);
  vi.setSystemTime(2000);
  const newest = await store.save('I think.\nI am.', 4, report);
  await store.save('Something else.', 5, report);
  expect(await store.latestFor('I think.\r\nI am.\n')).toBe(newest);
  expect(await store.load(newest)).toMatchObject({ text: 'I think.\nI am.', seconds: 4, report });
  expect(await store.recent(2)).toHaveLength(2);
  expect((await readdir(join(folder, 'saved'))).every((file) => file.endsWith('.json'))).toBe(true);
});

it('only opens its own files', async () => {
  expect(await store.load('../../package')).toBeNull();
  expect(await store.load('1-0000000000000000')).toBeNull();
});
