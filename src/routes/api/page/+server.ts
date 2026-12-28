import { json } from '@sveltejs/kit';
import { z } from 'zod';
import { articleText, PageError, readPage } from '#lib/server/page.ts';
import type { RequestHandler } from './$types';

const Body = z.union([z.object({ address: z.string().min(1).max(2000) }), z.object({ html: z.string().min(1) })]);

/**
 * Answers with the text of a web page, for the reader to look at before it is checked. The page is given as an
 * address, or as the HTML that the reader copied from their own browser.
 */
export const POST: RequestHandler = async ({ request }) => {
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return json({ message: 'The web address is missing.' }, { status: 400 });
  if ('html' in body.data) return json({ text: articleText(body.data.html, 'text/html') });
  try {
    return json({ text: await readPage(body.data.address) });
  } catch (error) {
    if (error instanceof PageError) return json({ message: error.message, openInBrowser: error.openInBrowser }, { status: 422 });
    throw error;
  }
};
