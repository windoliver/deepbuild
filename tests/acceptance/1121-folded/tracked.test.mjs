import assert from 'node:assert/strict';
import test from 'node:test';
import { allPass, buildPackage, buildWorkspaces, HOURS, PLATFORM, probe, sandbox, SPARK, unrun, vitest } from './helpers.mjs';

test('#1121.b19c4794 on Linux, when a sandboxed load answers loaded, the package\'s own process is already among the run\'s tracked processes', HOURS, async (t) => {
  if (process.platform !== 'linux') return t.skip(unrun(SPARK));
  const box = sandbox(t);
  await buildPackage(box, '@deepbuild/extension-host');
  const out = await probe(box, 'tracked');
  assert.equal(out.check.passed, true, `the package passes conformance on ${PLATFORM}: ${JSON.stringify(out.check.reasons)}`);
  assert.equal(out.load.status, 'loaded', `the package loads on ${PLATFORM}: ${JSON.stringify(out.load)}`);
  assert.equal(out.load.place, 'sandbox', `it loads in the platform sandbox, not the hub: ${JSON.stringify(out.load)}`);
  assert.ok(Number.isInteger(out.packagePid) && out.packagePid > 0 && out.packagePid !== out.pid, `the package reports its own process, apart from the hub's ${out.pid}: ${out.packagePid}`);
  assert.ok(out.trackedAtLoad.includes(out.packagePid), `when load answered loaded, the run ${out.load.run} had tracked [${out.trackedAtLoad.join(', ')}], without the package's own process ${out.packagePid}`);
});

test('#1121.8a098019 tests/acceptance/348/places.test.ts passes on Linux, unchanged: all five of its cases', HOURS, async (t) => {
  if (process.platform !== 'linux') return t.skip(unrun(SPARK));
  const box = sandbox(t);
  await buildWorkspaces(box);
  const file = 'tests/acceptance/348/places.test.ts';
  allPass(await vitest(box, [file]), [file], 5);
});
