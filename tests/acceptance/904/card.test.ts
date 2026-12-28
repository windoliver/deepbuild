import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, CARD, IMAGE, PLANTED, SHARE, TIMEOUT, canonicalStill, cardFailures, exportShare, failsNaming, indexOf, lampDoc, none, receiptFailures,
  receiptOf, shareReceiptOf, sharePng, useRun, wantCard, URL, TITLE, DESCRIPTION, IMAGE_TAGS,
} from './helpers.ts';

const run = useRun();
const KEYS = Object.keys(wantCard({ url: URL, title: TITLE, description: DESCRIPTION }));

describe(`${AC[1]} a web player export with url set carries the whole card in its first 8 KB and the canonical still as share.png`, () => {
  it(`${AC[1]} the first 8 KB of index.html hold every tag with its exact value, og:image is the url plus share.png, and share.png is the canonical still at 0 s at 1200 × 630`, () => {
    const dir = run.dir();
    const evidence = run.dir();
    const doc = lampDoc();
    const { reply, out } = exportShare(run.bin(), evidence, doc, 'web', SHARE, join(dir, 'web'), 'the lamp shared with a url');
    const share = shareReceiptOf(receiptOf('web', reply, 'the lamp shared with a url'), 'the lamp shared with a url');
    const index = indexOf(out, 'the lamp shared with a url');
    console.log(`index.html: ${index.length} bytes; its first 8 KB:\n${index.subarray(0, 8192).toString('utf8')}`);
    none(cardFailures(index.subarray(0, 8192).toString('utf8'), wantCard({ url: URL, title: TITLE, description: DESCRIPTION }), [], 'the first 8 KB of index.html'), 'the card');
    const still = sharePng(out, 'the lamp shared with a url');
    expect([still.width, still.height], 'share.png is 1200 × 630').toEqual([...CARD]);
    const canonical = canonicalStill(run.bin(), evidence, doc, { t: '0s' }, join(dir, 'still'), 'the canonical still at 0 s');
    expect(still.pixels, `share.png's pixels (BLAKE3 of BGRA8) equal the canonical still at 0 s at 1200 × 630, ${canonical}; og:image ${IMAGE}`).toBe(canonical);
    none(receiptFailures(share, out, KEYS, 'receipt.share'), 'the receipt\'s share block names the still, the index page\'s size and the tags');
  }, TIMEOUT);

  it(`${AC[1]} a planted writer that writes a relative image address fails the card check, naming og:image`, () => {
    const { reply, out } = exportShare(run.bin(), run.dir(), lampDoc(), 'web', SHARE, join(run.dir(), 'web'), `the lamp (planted ${PLANTED.relativeImage})`, PLANTED.relativeImage);
    receiptOf('web', reply, `the lamp (planted ${PLANTED.relativeImage})`);
    const failures = cardFailures(indexOf(out, 'the planted page').subarray(0, 8192).toString('utf8'), wantCard({ url: URL, title: TITLE, description: DESCRIPTION }), [], 'the planted page');
    failsNaming(failures, 'og:image', `planted ${PLANTED.relativeImage}`);
  }, TIMEOUT);
});

describe(`${AC[7]} with no url the page carries the title and description, no image tag, and the receipt warns share_no_url`, () => {
  it(`${AC[7]} the share block without url: title and description in the head, none of og:image, its size or og:url, and receipt.share.warnings holds share_no_url`, () => {
    const what = 'the lamp shared without a url';
    const { url: _, ...noUrl } = SHARE;
    const { reply, out } = exportShare(run.bin(), run.dir(), lampDoc(), 'web', noUrl, join(run.dir(), 'web'), what);
    const share = shareReceiptOf(receiptOf('web', reply, what), what);
    none(cardFailures(indexOf(out, what).toString('utf8'), wantCard({ title: TITLE, description: DESCRIPTION }), IMAGE_TAGS, what), 'the card without a url');
    expect(share.warnings, `${what}: receipt.share.warnings`).toContain('share_no_url');
  }, TIMEOUT);
});
