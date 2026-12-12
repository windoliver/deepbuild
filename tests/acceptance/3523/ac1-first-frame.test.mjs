import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  AC, AT_MOST, ONE_HOUR_MS, blocked, coldRun, isReferenceMac, onMetal, probeBinary, readingsCompared, runFolder, trees,
} from './helpers.mjs';

test(`${AC[1]} on a reference Mac the every-pass scene's cold first settled frame is at most half the merge base's, read alternately within one hour, with the merge base's output kept beside it`, (t) => {
  const { base, change } = trees();
  const baseBin = probeBinary(base);
  const changeBin = change.same ? baseBin : probeBinary(change);
  const folder = runFolder('cold');
  t.diagnostic(`both outputs are kept in ${folder}`);
  const before = coldRun(base, baseBin, base.commit, join(folder, 'cold-merge-base.json'));
  const after = coldRun(base, changeBin, change.commit, join(folder, 'cold-change.json'));
  for (const reading of [before, after]) {
    if (!isReferenceMac(reading.machine)) throw blocked(`${reading.machine?.model ?? 'an unread model'} is not a reference Mac`);
    if (!onMetal(reading)) throw blocked(`the run drew on ${JSON.stringify(reading.adapter)}, not Metal`);
    if (!Number.isFinite(reading.load?.start) || !Number.isFinite(reading.load?.end)) throw blocked('a run kept no load');
  }
  const compared = readingsCompared(after, before);
  t.diagnostic(JSON.stringify({ merge_base_ms: before.first_settled_ms, change_ms: after.first_settled_ms, ...compared, loads: [before.load, after.load] }));
  assert.ok(existsSync(join(folder, 'cold-merge-base.json')) && existsSync(join(folder, 'cold-change.json')), 'the merge base\'s output is kept beside the change\'s');
  assert.ok(compared.sameMachine, 'both readings are of one machine');
  assert.ok(compared.alternated, 'the merge base is read, then the change');
  assert.ok(compared.spanMs <= ONE_HOUR_MS, `both readings fall within one hour, not ${compared.spanMs} ms`);
  assert.ok(compared.ratio <= AT_MOST, `the change's first settled frame is ${after.first_settled_ms} ms, ${compared.ratio.toFixed(3)} of the merge base's ${before.first_settled_ms} ms, over ${AT_MOST}`);
});
