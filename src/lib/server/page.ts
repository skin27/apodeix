import { Readability } from '@mozilla/readability';
import { JSDOM, VirtualConsole } from 'jsdom';

/** The page could not be used. The message is written for the reader. */
export class PageError extends Error {}

const MAX_BYTES = 5_000_000;
const TIMEOUT = 20_000;
const PASTE = 'Open it in your browser and paste the text instead.';

/** Fetches a web page and returns the text of its article, with an empty line between paragraphs. */
export async function readPage(address: string): Promise<string> {
  const url = parseAddress(address);
  const signal = AbortSignal.timeout(TIMEOUT);
  let response: Response;
  let body: Buffer;
  try {
    response = await fetch(url, { signal, headers: { 'user-agent': 'Mozilla/5.0 (compatible; article reader)', accept: 'text/html, text/plain' } });
    body = await readBody(response);
  } catch (error) {
    if (error instanceof PageError) throw error;
    if (signal.aborted) throw new PageError(`${url.host} took too long to answer. ${PASTE}`);
    throw new PageError(`${url.host} could not be reached. Is the address right?`);
  }
  if (!response.ok) throw new PageError(`${url.host} did not give the page (${response.status}). ${PASTE}`);

  const contentType = response.headers.get('content-type') ?? 'text/html';
  if (/^text\/plain\b/i.test(contentType)) return decode(body, contentType).trim();
  if (!/^(text\/html|application\/xhtml\+xml)\b/i.test(contentType)) {
    throw new PageError(`This address is not a web page but a file (${contentType.split(';')[0]}). ${PASTE}`);
  }
  const text = articleText(body, contentType, response.url);
  if (!text) throw new PageError(`No article was found on this page. ${PASTE}`);
  return text;
}

function parseAddress(address: string): URL {
  const trimmed = address.trim();
  const url = URL.parse(/^[a-z][a-z\d+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  if (!url || !/^https?:$/.test(url.protocol)) throw new PageError('This is not a web address.');
  return url;
}

async function readBody(response: Response): Promise<Buffer> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body ?? []) {
    size += chunk.byteLength;
    if (size > MAX_BYTES) throw new PageError(`This page is too large. ${PASTE}`);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function decode(body: Buffer, contentType: string): string {
  const charset = /charset="?([^";\s]+)/i.exec(contentType)?.[1] ?? 'utf-8';
  try {
    return new TextDecoder(charset).decode(body);
  } catch {
    return new TextDecoder().decode(body);
  }
}

const BLOCKS = 'address, article, aside, blockquote, dd, div, dl, dt, h1, h2, h3, h4, h5, h6, hr, li, main, ol, p, pre, section, ul';
/** Marks where a block starts or ends. Line breaks can't do that: in HTML they mean no more than a space. */
const BOUNDARY = '\u2029';

/** jsdom does not run the page's scripts or load anything it refers to, unless asked to. */
export function articleText(html: Buffer, contentType: string, url: string): string {
  const { document } = new JSDOM(html, { contentType, url, virtualConsole: new VirtualConsole() }).window;
  for (const link of document.querySelectorAll('sup a[href*="#"]')) link.closest('sup')?.remove(); // Footnote numbers.
  for (const link of document.querySelectorAll('.mw-editsection')) link.remove(); // The "[edit]" links of Wikipedia.

  const article = new Readability<Element>(document, { serializer: (node) => node as Element }).parse()?.content;
  if (!article) return '';
  for (const element of article.querySelectorAll('figure, table, annotation, script, style')) element.remove();
  for (const element of article.querySelectorAll('br')) element.replaceWith(' ');
  for (const element of article.querySelectorAll(BLOCKS)) {
    element.before(BOUNDARY);
    element.after(BOUNDARY);
  }
  return (article.textContent ?? '')
    .split(BOUNDARY)
    .map((paragraph) => paragraph.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n\n');
}
