import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, IMAGE, SHARE, Server, TIMEOUT, URL, TITLE, DESCRIPTION, cardFailures, crawl, exportShare, indexOf, lampDoc, none, receiptOf, sharePng, useRun,
  wantCard,
} from './helpers.ts';

const run = useRun();

describe(`${AC[2]} a stand-in crawler reading only the first 16 KB of the served index page finds the card and fetches its image`, () => {
  it(`${AC[2]} served at the url, the crawler finds every card tag in 16 KB, gets og:image as image/png with share.png's bytes, and index.html is at most 32 KB`, async () => {
    const { reply, out } = exportShare(run.bin(), run.dir(), lampDoc(), 'web', SHARE, join(run.dir(), 'web'), 'the lamp shared with a url');
    receiptOf('web', reply, 'the lamp shared with a url');
    const index = indexOf(out, 'the lamp shared with a url');
    const still = sharePng(out, 'the lamp shared with a url');
    const server = new Server();
    try {
      const origin = await server.start(out);
      const c = await crawl(`${origin}/index.html`, URL, `${origin}/`, 16 * 1024);
      console.log(`the crawler's log:\n  ${c.log.join('\n  ')}\nthe server's log:\n  ${server.served().map((s) => `${s.status} ${s.path} ${s.sha}`).join('\n  ')}`);
      expect(c.read, 'the crawler read at most 16 KB').toBeLessThanOrEqual(16 * 1024);
      none(cardFailures(c.head, wantCard({ url: URL, title: TITLE, description: DESCRIPTION }), [], 'the 16 KB the crawler read'), 'the crawler finds the card');
      expect(c.card['og:image'], 'the crawler\'s og:image').toBe(IMAGE);
      expect(c.image, `the crawler fetched og:image: ${c.log.join(' | ')}`).not.toBeNull();
      expect(c.image!.status, 'og:image answers 200').toBe(200);
      expect(c.image!.type, 'og:image is served as image/png').toBe('image/png');
      expect(c.image!.sha256, 'og:image is share.png').toBe(still.sha256);
    } finally {
      await server.stop();
    }
    expect(index.length, 'index.html is at most 32 KB').toBeLessThanOrEqual(32 * 1024);
  }, TIMEOUT);
});
