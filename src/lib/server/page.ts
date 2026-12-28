import { Readability } from '@mozilla/readability';
import { JSDOM, VirtualConsole } from 'jsdom';

/** The page could not be used. The message is written for the reader. */
export class PageError extends Error {
  /** Set when the reader's own browser may still be able to show the page, so that it can be pasted. */
  readonly openInBrowser: string | null;

  constructor(message: string, openInBrowser: URL | null = null) {
    super(message);
    this.openInBrowser = openInBrowser?.href ?? null;
  }
}

const MAX_BYTES = 5_000_000;
const TIMEOUT = 20_000;

/** Fetches a web page and returns the text of its article, with an empty line between paragraphs. */
export async function readPage(address: string): Promise<string> {
  const url = parseAddress(address);
  const { response, body } = await get(url, 'text/html, text/plain');
  if (!response.ok) {
    const text = await readMediumFeed(url);
    if (text) return text;
    const refused = [401, 403, 429, 451].includes(response.status);
    throw new PageError(refused ? `${url.host} does not let programs read this page (${response.status}).` : `${url.host} did not give the page (${response.status}).`, url);
  }

  const contentType = response.headers.get('content-type') ?? 'text/html';
  if (/^text\/plain\b/i.test(contentType)) return decode(body, contentType).trim();
  if (!/^(text\/html|application\/xhtml\+xml)\b/i.test(contentType)) {
    throw new PageError(`This address is not a web page but a file (${contentType.split(';')[0]}).`, url);
  }
  const text = articleText(body, contentType, response.url);
  if (!text) throw new PageError('No article was found on this page.', url);
  return text;
}

function parseAddress(address: string): URL {
  const trimmed = address.trim();
  const url = URL.parse(/^[a-z][a-z\d+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  if (!url || !/^https?:$/.test(url.protocol)) throw new PageError('This is not a web address.');
  return url;
}

async function get(url: URL, accept: string): Promise<{ response: Response; body: Buffer }> {
  const signal = AbortSignal.timeout(TIMEOUT);
  try {
    const response = await fetch(url, { signal, headers: { 'user-agent': 'Mozilla/5.0 (compatible; article reader)', accept } });
    return { response, body: await readBody(response, url) };
  } catch (error) {
    if (error instanceof PageError) throw error;
    if (signal.aborted) throw new PageError(`${url.host} took too long to answer.`, url);
    throw new PageError(`${url.host} could not be reached. Is the address right?`);
  }
}

async function readBody(response: Response, url: URL): Promise<Buffer> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body ?? []) {
    size += chunk.byteLength;
    if (size > MAX_BYTES) throw new PageError('This page is too large.', url);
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

/** Medium refuses programs on its pages, but offers them a feed with the last ten posts of each author. */
async function readMediumFeed(url: URL): Promise<string | null> {
  const post = /-([0-9a-f]{8,12})\/?$/.exec(url.pathname)?.[1];
  if (!post || !/(^|\.)medium\.com$/.test(url.hostname)) return null;
  const author = url.pathname.split('/')[1];
  const isAuthorSite = url.hostname !== 'medium.com' && url.hostname !== 'www.medium.com';
  try {
    const { response, body } = await get(new URL(isAuthorSite ? '/feed' : `/feed/${author}`, url), 'application/rss+xml, text/xml');
    return response.ok ? postFromFeed(body, post) : null;
  } catch (error) {
    if (error instanceof PageError) return null;
    throw error;
  }
}

/** Null when the post is not in the feed, or when the feed only has the beginning of it. */
export function postFromFeed(feed: Buffer, post: string): string | null {
  const { document } = new JSDOM(feed, { contentType: 'text/xml' }).window;
  const item = [...document.querySelectorAll('item')].find((item) => item.querySelector('guid, link')?.textContent?.includes(post));
  const html = item?.getElementsByTagName('content:encoded')[0]?.textContent;
  if (!html || /Continue reading on/i.test(html)) return null;
  return textOf(new JSDOM(html).window.document.body) || null;
}

const BLOCKS = 'address, article, aside, blockquote, dd, div, dl, dt, h1, h2, h3, h4, h5, h6, hr, li, main, ol, p, pre, section, ul';
/** Marks where a block starts or ends. Line breaks can't do that: in HTML they mean no more than a space. */
const BOUNDARY = '\u2029';

/** jsdom does not run the page's scripts or load anything it refers to, unless asked to. */
export function articleText(html: Buffer | string, contentType: string, url?: string): string {
  const { document } = new JSDOM(html, { contentType, url, virtualConsole: new VirtualConsole() }).window;
  for (const link of document.querySelectorAll('sup a[href*="#"]')) link.closest('sup')?.remove(); // Footnote numbers.
  for (const link of document.querySelectorAll('.mw-editsection')) link.remove(); // The "[edit]" links of Wikipedia.

  const article = new Readability<Element>(document, { serializer: (node) => node as Element }).parse()?.content;
  return article ? textOf(article) : '';
}

function textOf(article: Element): string {
  for (const element of article.querySelectorAll('figure, table, annotation, script, style')) element.remove();
  for (const element of article.querySelectorAll('br')) element.replaceWith(' ');
  for (const element of article.querySelectorAll(BLOCKS)) {
    element.before(BOUNDARY);
    element.after(BOUNDARY);
  }
  return (article.textContent ?? '')
    .split(BOUNDARY)
    .map((paragraph) => paragraph.replace(/\s+/g, ' ').trim())
    .filter((paragraph) => /[\p{L}\p{N}]/u.test(paragraph)) // Drops separators such as a lone dot.
    .join('\n\n');
}
