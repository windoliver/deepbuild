import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { FIXTURE_TESTS, PLACES, beforeLaneIn } from '../6499/helpers.mjs';

const RECORDER = new URL('./records-builds.mjs', import.meta.url).href;

function beforeLaneRecordingEachBuild(t, place) {
  const box = mkdtempSync(join(tmpdir(), 'deep-6508-'));
  t.after(() => rmSync(box, { recursive: true, force: true, maxRetries: 5 }));
  const log = join(box, 'builds.jsonl');
  writeFileSync(log, '');
  process.env.I6508_BUILDS_LOG = log;
  const result = beforeLaneIn(t, place);
  const builds = readFileSync(log, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));
  return { ...result, builds };
}

test("#6508.d8f727b8 on #6499's fixture the before lane gives each test the state line it gave before, with every wrong program, and builds every package through scripts/build-packages.mjs", { timeout: 1_200_000 }, (t) => {
  process.env.NODE_OPTIONS = `${process.env.NODE_OPTIONS ?? ''} --import=${RECORDER}`.trim();
  for (const place of PLACES) {
    const result = beforeLaneRecordingEachBuild(t, place);
    assert.deepEqual(result.stateLines, FIXTURE_TESTS.map(({ line }) => line), `the state lines\n${result.shown}`);
    assert.deepEqual([...new Set(result.builds.map(({ through }) => through))], ['build-packages.mjs'], `what each package build ran under, in the ${place}: ${JSON.stringify(result.builds)}\n${result.shown}`);
  }
});
