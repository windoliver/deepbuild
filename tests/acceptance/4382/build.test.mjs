import assert from 'node:assert/strict';
import { availableParallelism } from 'node:os';
import test from 'node:test';
import { REFERENCE_MACS, cleanReleaseBuildSeconds, git, machine } from './helpers.mjs';

test('#4382 AC2 a clean release build of deep-app takes at most half the merge base\'s, on a reference Mac', (t) => {
  const box = machine();
  if (!REFERENCE_MACS.includes(box.model)) return t.skip(`BLOCKED: the build time is judged on ${REFERENCE_MACS.join(' or ')}; this Mac is ${box.model}`);
  const head = git('rev-parse', 'HEAD').trim();
  const base = git('merge-base', 'HEAD', 'main').trim();
  if (head === base) return assert.fail(`HEAD is the merge base ${base}: no change to compare`);
  const baseSeconds = cleanReleaseBuildSeconds(base);
  const between = machine();
  const headSeconds = cleanReleaseBuildSeconds(head);
  const after = machine();
  const readings = [box, between, after];
  t.diagnostic(`clean release build: merge base ${base} ${baseSeconds.toFixed(1)} s, head ${head} ${headSeconds.toFixed(1)} s, ratio ${(headSeconds / baseSeconds).toFixed(3)} on ${box.model}, loads ${readings.map((r) => r.load.toFixed(1)).join(' ')}, thermal ${readings.map((r) => r.thermalState).join(' ')}`);
  const off = readings.flatMap((r) => [r.thermalState !== 'nominal' && `thermal ${r.thermalState}`, r.power !== 'ac' && `power ${r.power}`, r.lowPowerMode !== false && 'Low Power Mode']).filter(Boolean);
  if ([box, between].some((r) => r.load > availableParallelism() / 2)) off.push(`a build started at load ${[box.load, between.load].map((l) => l.toFixed(1)).join(' and ')} on ${availableParallelism()} cores`);
  if (off.length) return t.skip(`INCONCLUSIVE: ${off.join(', ')}; this is not a pass`);
  assert.ok(headSeconds <= baseSeconds * 0.5, `the clean release build took ${headSeconds.toFixed(1)} s against the merge base's ${baseSeconds.toFixed(1)} s, not 50% faster`);
});
