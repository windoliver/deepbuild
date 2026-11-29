import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { brief, buildBinaries, FILE_MS, fixtureDoc } from './helper.mjs';

const FIELD = 'params/box/1000000';

function stringsOutsideItems(value, inItems = false) {
  if (typeof value === 'string') return inItems ? [] : [value];
  if (Array.isArray(value)) return value.flatMap((v) => stringsOutsideItems(v, inItems));
  if (value && typeof value === 'object') return Object.entries(value).flatMap(([k, v]) => [...(inItems ? [] : [k]), ...stringsOutsideItems(v, inItems || k === 'items')]);
  return [];
}

test('#2061 AC7 the motion module given the driver document with no core check evaluates t = 0 with the list still at 4 elements and returns an error naming the field', { timeout: FILE_MS }, () => {
  const [bin] = buildBinaries(['deep-motion']);
  const run = spawnSync(bin, ['eval'], { input: `${JSON.stringify({ doc: fixtureDoc('ac5-driver-target'), times: [0] })}\n`, encoding: 'utf8', maxBuffer: 1 << 30 });
  if (run.error || run.status !== 0) throw Error(`BLOCKED: deep-motion eval did not answer: ${run.error?.message ?? `exit ${run.status}`} ${run.stderr.slice(-1000)}`);
  const answer = JSON.parse(run.stdout.split('\n').find(Boolean));
  const box = answer.frames?.[0]?.items?.p?.params?.box;
  const named = stringsOutsideItems(answer).filter((s) => s.includes(FIELD));
  assert.ok(Array.isArray(box) && box.length === 4 && named.length > 0, `at t = 0 item p's list holds ${Array.isArray(box) ? `${box.length.toLocaleString('en-US')} entries` : brief(box)}, and the answer names ${named.length ? named.join(', ') : `no error naming items/p/${FIELD}`} (answer outside its frames: ${brief({ ...answer, frames: undefined }, 400)})`);
});
