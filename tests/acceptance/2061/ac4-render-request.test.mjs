import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { brief, buildBinaries, FILE_MS, FIXTURES, fixtureDoc, tempDir } from './helper.mjs';

function rasterAnswer(bin, request) {
  const run = spawnSync(bin, ['raster'], { input: `${JSON.stringify(request)}\n`, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (run.error || run.status !== 0) throw Error(`BLOCKED: deep-canvas-render raster did not answer: ${run.error?.message ?? `exit ${run.status}`} ${run.stderr.slice(-1000)}`);
  return JSON.parse(run.stdout.split('\n').find(Boolean));
}

const codesOf = (answer) => [answer.code, ...(answer.issues ?? []).map((i) => i.code)].filter(Boolean);

test('#2061 AC4 a table column and an image asset in a deep-canvas-render request, each named by 64 bytes that are no hash and reach an existing file outside the store, each read asset_missing', { timeout: FILE_MS }, () => {
  const [bin] = buildBinaries(['deep-canvas-render']);
  const dir = tempDir('ac4');
  const evidence = join(dir, 'evidence');
  const store = join(dir, 'store');
  mkdirSync(evidence);
  mkdirSync(store);
  const table = fixtureDoc('ac4-outside-table');
  const tableName = table.assets.counts.sha256;
  copyFileSync(join(FIXTURES, 'outside.csv'), resolve(evidence, tableName.slice(0, 2), tableName.slice(2)));
  const image = fixtureDoc('ac4-outside-image');
  copyFileSync(join(FIXTURES, 'outside.png'), resolve(store, image.items.pic.params.asset));
  const look = fixtureDoc('look');
  const failures = [];
  for (const [what, item, request] of [
    ['the table column', 'items/bars/', { doc: table, evidence, out: join(dir, 'table.png'), view: { zoom: 1 }, look }],
    ['the image asset', 'items/pic/', { doc: image, store, out: join(dir, 'image.png'), view: { zoom: 1 }, look }],
  ]) {
    const answer = rasterAnswer(bin, request);
    const codes = codesOf(answer);
    if (!(codes.includes('asset_missing') && !codes.includes('asset_mismatch') && JSON.stringify(answer).includes(item))) failures.push(`${what} reads ${codes.join(', ') || 'nothing'}, not asset_missing naming ${item}: ${brief(answer, 500)}`);
  }
  assert.deepEqual(failures, [], failures.join('\n'));
});
