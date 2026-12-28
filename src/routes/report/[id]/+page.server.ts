import { error } from '@sveltejs/kit';
import { store } from '#lib/server/store.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params }) => {
  const saved = await store.load(params.id);
  if (!saved) error(404, 'This report is not on this computer.');
  return { saved };
};
