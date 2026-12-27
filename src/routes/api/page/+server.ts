import { json } from '@sveltejs/kit';
import { z } from 'zod';
import { PageError, readPage } from '#lib/server/page.ts';
import type { RequestHandler } from './$types';

const Body = z.object({ address: z.string().min(1).max(2000) });

/** Answers with the text of a web page, for the reader to look at before it is checked. */
export const POST: RequestHandler = async ({ request }) => {
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return json({ message: 'The web address is missing.' }, { status: 400 });
  try {
    return json({ text: await readPage(body.data.address) });
  } catch (error) {
    if (error instanceof PageError) return json({ message: error.message }, { status: 422 });
    throw error;
  }
};
