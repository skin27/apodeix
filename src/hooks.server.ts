import { error } from '@sveltejs/kit';
import type { Handle } from '@sveltejs/kit/hooks';

/** Another website can point its own name at this computer. Answering only to local names keeps it out. */
export const handle: Handle = ({ event, resolve }) => {
  const host = event.request.headers.get('host')?.replace(/:\d+$/, '');
  if (host !== 'localhost' && host !== '127.0.0.1') error(403, 'Open apodeix through http://localhost.');
  return resolve(event);
};
