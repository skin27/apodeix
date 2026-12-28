import { countsText } from '#lib/export.ts';
import { store } from '#lib/server/store.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async () => ({
  saved: (await store.recent(12)).map(({ id, createdAt, text, report }) => ({ id, createdAt, start: text.trim().slice(0, 90), result: countsText(report) })),
});
