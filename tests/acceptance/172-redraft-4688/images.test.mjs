import assert from 'node:assert/strict';
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, test } from 'node:test';
import {
  FIRST_FRAME_LIMIT_MS, PICTURES, PROBE, RUNS, TEST_MS, bench, bundleOf, exportWeb, judge, openChrome, picturesDoc, ready, scratch, serve, show, timed,
  untilSettled,
} from './helpers.mjs';

const work = scratch('pictures');
after(() => work.remove());

// deadline: one cold cargo build of deep-show, the piece's export, a tampered load and six loads in Chrome; an hour is a hang
test("#172.811cf803 a piece with a 2,048 px PNG and 64 thumbnails reaches ready with each image decoded once within the 3 s first-frame budget, and a bundle whose level doesn't match its hash doesn't start, naming it", { timeout: TEST_MS }, async (t) => {
  const evidence = join(work.dir, 'evidence');
  mkdirSync(evidence, { recursive: true });
  const out = join(work.dir, 'bundle');
  const { doc, sources } = picturesDoc(evidence);
  const receipt = exportWeb(evidence, doc, out);
  const rows = bundleOf(out).manifest.images ?? [];
  console.log(`the piece's levels: ${rows.length} rows for ${sources.length} pictures`);
  assert.ok(rows.length > 0, `FAIL: the bundle of ${sources.length} pictures drawn below their size carries no level`);
  const expected = Object.fromEntries(sources.map((s) => [rows.find((r) => r.source === s)?.level ?? s, 1]));
  assert.equal(Object.keys(expected).length, 1 + PICTURES.thumbs, 'each picture of the piece is a file of its own');
  const levels = (receipt.files ?? []).filter((f) => f.level);
  assert.ok(levels.length > 0, `FAIL: the receipt marks no file of the bundle as a level: ${JSON.stringify(receipt.files).slice(0, 1500)}`);
  const level = levels[0];

  const bad = join(work.dir, 'tampered');
  cpSync(out, bad, { recursive: true });
  const bytes = readFileSync(join(bad, level.path));
  bytes[bytes.length >> 1] ^= 0xff;
  writeFileSync(join(bad, level.path), bytes);
  const chrome = await openChrome();
  try {
    let server = await serve(bad);
    try {
      const page = await chrome.page(`${server.origin}/index.html`, PICTURES.size);
      const s = await untilSettled(page);
      await page.close();
      console.log(`the bundle with its level ${level.path} changed: ${JSON.stringify(s)}`);
      if (!/\/index\.html(#.*)?$/.test(s.href)) throw new Error(`BLOCKED: the page went to ${s.href} in the player's place, which it does when this Chrome offers no WebGPU adapter with what the bundle needs; this is not a pass`);
      assert.equal(s.ready, false, `FAIL: the player started on a bundle whose level ${level.path} doesn't match its hash`);
      assert.ok(s.notices.some((n) => n.includes(level.path)), `FAIL: the player that didn't start names no level ${level.path}; its notices: ${JSON.stringify(s.notices)}`);
    } finally {
      server.stop();
    }

    server = await serve(out);
    try {
      const runs = [];
      for (let k = 0; k <= RUNS; k++) {
        const run = await timed(async () => {
          const page = await chrome.page(`${server.origin}/index.html`, PICTURES.size);
          try {
            await ready(page, `the piece of pictures, load ${k}`);
            const p = await page.evaluate(PROBE);
            assert.deepEqual(p.decoded, expected, `FAIL: load ${k}: the pictures weren't each decoded once by ready: ${JSON.stringify(p.decoded)}`);
            assert.ok(Number.isFinite(p.ready_ms), `FAIL: load ${k}: the page saw no ready event (${p.ready_ms})`);
            return { reading: p.ready_ms, note: `first frame at ${p.first_frame_ms} ms, ${Object.keys(p.decoded).length} files decoded once each, backend ${p.backend}` };
          } finally {
            await page.close();
          }
        })();
        show('the piece of pictures, ready', k, run);
        if (k > 0) runs.push(run);
      }
      judge(t, 'the piece of pictures ready in Chrome, within the 3 s first-frame budget', FIRST_FRAME_LIMIT_MS, runs, bench.fingerprint());
    } finally {
      server.stop();
    }
  } finally {
    await chrome.close();
  }
});
