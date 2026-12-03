import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, SHARE, TIMEOUT, URL, TITLE, DESCRIPTION, cardFailures, indexOf, lampDoc, none, receiptOf, runCalls, shareExport, shareReceiptOf, sharePng,
  useRun, wantCard, DOC,
} from './helpers.ts';

const run = useRun();

describe(`${AC[8]} a playable page export carries the same card and the same still for the same share block`, () => {
  it(`${AC[8]} the page export's index.html carries every card tag with its exact value, and its share.png has the web export's pixels and bytes`, () => {
    const dir = run.dir();
    const [web, page] = runCalls(run.bin(), run.dir(), [lampDoc()], [shareExport('web', DOC.lamp, join(dir, 'web'), SHARE), shareExport('page', DOC.lamp, join(dir, 'page'), SHARE)], 'the lamp to both exports');
    receiptOf('web', web, 'the web export');
    const pageShare = shareReceiptOf(receiptOf('page', page, 'the page export'), 'the page export');
    none(cardFailures(indexOf(join(dir, 'page'), 'the page export').subarray(0, 8192).toString('utf8'), wantCard({ url: URL, title: TITLE, description: DESCRIPTION }), [], 'the page export\'s first 8 KB'), 'the page\'s card');
    const a = sharePng(join(dir, 'web'), 'the web export');
    const b = sharePng(join(dir, 'page'), 'the page export');
    expect(b.pixels, 'the page\'s share.png has the web export\'s pixels').toBe(a.pixels);
    expect(b.sha256, 'the page\'s share.png has the web export\'s bytes').toBe(a.sha256);
    expect(pageShare.still, 'the page receipt\'s share.still is its share.png').toBe(b.sha256);
  }, TIMEOUT);
});
