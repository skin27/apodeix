import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { articleText, postFromFeed, readPage } from '../src/lib/server/page.ts';

const FILLER = 'This sentence is only here to make the article long enough, so that it is recognised as the main text of the page. ';
const PAGE = `<!doctype html><html><head><title>On certainty</title><script>document.body.remove()</script></head><body>
  <nav><a href="/">Home</a> <a href="/shop">Shop</a></nav>
  <article>
    <h1>On certainty</h1>
    <p>I think.<sup><a href="#note-1">[1]</a></sup> Therefore,

    I <em>am</em>. ${FILLER.repeat(3)}</p>
    <h2>A reply<span class="mw-editsection">[<a href="/edit">edit</a>]</span></h2>
    <p>Is that so?<br>Caf\u00e9 owners agree on 10<sup>2</sup> things. ${FILLER.repeat(3)}</p>
    <figure><img src="x.png"><figcaption>A thinker</figcaption></figure>
    <blockquote><p>Doubt everything. ${FILLER.repeat(2)}</p></blockquote>
  </article>
  <footer>Copyright and cookies</footer>
</body></html>`;

describe('the text of a page', () => {
  const paragraphs = articleText(Buffer.from(PAGE), 'text/html; charset=utf-8', 'https://example.org/certainty').split('\n\n');

  it('keeps the paragraphs and drops everything around them', () => {
    expect(paragraphs.map((paragraph) => paragraph.replaceAll(FILLER.trim(), '').trim())).toEqual([
      'I think. Therefore, I am.',
      'A reply',
      'Is that so? Caf\u00e9 owners agree on 102 things.',
      'Doubt everything.',
    ]);
  });
});

describe('fetching a page', () => {
  let server: Server;
  let origin: string;

  beforeAll(async () => {
    server = createServer((request, response) => {
      const send = (status: number, type: string, body: string | Buffer) => response.writeHead(status, { 'content-type': type }).end(body);
      if (request.url === '/article') send(200, 'text/html; charset=iso-8859-1', Buffer.from(PAGE, 'latin1'));
      else if (request.url === '/moved') response.writeHead(302, { location: '/article' }).end();
      else if (request.url === '/plain') send(200, 'text/plain; charset=windows-1252', Buffer.from('It\u0092s so.\n\nReally.\n', 'latin1'));
      else if (request.url === '/book.pdf') send(200, 'application/pdf', '%PDF');
      else if (request.url === '/large') send(200, 'text/html', 'a'.repeat(5_000_001));
      else if (request.url === '/empty') send(200, 'text/html', '<title>App</title><div id="root"></div>');
      else send(403, 'text/html', 'No robots');
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => server.close());

  it.each(['/article', '/moved'])('reads %s in the encoding of the page', async (path) => {
    expect(await readPage(origin + path)).toContain('Caf\u00e9 owners');
  });

  it('takes plain text as it is', async () => {
    expect(await readPage(`${origin}/plain`)).toBe('It\u2019s so.\n\nReally.');
  });

  it.each([
    ['/private', '(403)'],
    ['/book.pdf', 'application/pdf'],
    ['/large', 'too large'],
    ['/empty', 'No article was found'],
  ])('says what is wrong with %s', async (path, message) => {
    await expect(readPage(origin + path)).rejects.toThrow(message);
  });

  it('says whether the browser of the reader may still show the page', async () => {
    await expect(readPage(`${origin}/private`)).rejects.toMatchObject({ openInBrowser: `${origin}/private` });
    await expect(readPage('not an address')).rejects.toMatchObject({ openInBrowser: null });
  });

  it.each(['file:///C:/secret.txt', 'http://', 'not an address'])('refuses %s', async (address) => {
    await expect(readPage(address)).rejects.toThrow('not a web address');
  });

  it('says when a site cannot be reached', async () => {
    await expect(readPage('http://127.0.0.1:1/')).rejects.toThrow('could not be reached');
  });
});

describe('a post in a Medium feed', () => {
  const item = (id: string, html: string) =>
    `<item><title><![CDATA[Post]]></title><link>https://a.medium.com/post-${id}?source=rss</link><guid isPermaLink="false">https://medium.com/p/${id}</guid><content:encoded><![CDATA[${html}]]></content:encoded></item>`;
  const feed = Buffer.from(
    `<?xml version="1.0"?><rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel>${item('aaaaaaaa1111', '<p>Another post.</p>')}${item('bbbbbbbb2222', '<h3>Title</h3><p>I <em>think</em>.</p><figure><figcaption>Photo</figcaption></figure><p>So I am.</p>')}${item('cccccccc3333', '<p>It begins.</p><p><a href="#">Continue reading on Medium</a></p>')}</channel></rss>`,
  );

  it('is found by its id', () => {
    expect(postFromFeed(feed, 'bbbbbbbb2222')).toBe('Title\n\nI think.\n\nSo I am.');
  });

  it.each(['dddddddd4444', 'cccccccc3333'])('is not used when missing or only partly there: %s', (id) => {
    expect(postFromFeed(feed, id)).toBeNull();
  });
});
