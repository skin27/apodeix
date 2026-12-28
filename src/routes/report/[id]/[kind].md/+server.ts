import { error } from '@sveltejs/kit';
import { formalReport, readableReport } from '#lib/export.ts';
import { store } from '#lib/server/store.ts';
import type { RequestHandler } from './$types';

const KINDS = new Map([
  ['readable', readableReport],
  ['formal', formalReport],
]);

export const GET: RequestHandler = async ({ params }) => {
  const write = KINDS.get(params.kind);
  const saved = write && (await store.load(params.id));
  if (!saved) error(404, 'This report is not on this computer.');
  return new Response(write(saved), { headers: { 'content-type': 'text/markdown; charset=utf-8' } });
};
