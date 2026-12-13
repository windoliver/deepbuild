import assert from 'node:assert/strict';
import { existsSync, mkdirSync, realpathSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { allPass, buildWorkspaces, childEnv, HOURS, PLATFORM, run, sandbox, shown, SPARK, unrun, vitest } from './helpers.mjs';

const DISTRO = '/usr/bin/python3';

async function distroFirst(box) {
  assert.ok(existsSync(DISTRO), `BLOCKED: ${PLATFORM} has no distribution python3 at ${DISTRO}`);
  const bin = join(box.dir, 'distro-bin');
  mkdirSync(bin);
  symlinkSync(DISTRO, join(bin, 'python3'));
  symlinkSync(process.execPath, join(bin, 'node'));
  const env = childEnv(box, { PATH: `${bin}:${box.env.PATH}` });
  const seen = await run(['/bin/sh', '-c', 'command -v python3'], { env, box });
  assert.ok(seen.stdout.trim().startsWith('/'), `python3 is on the PATH the suites get: ${seen.stdout}${seen.stderr}`);
  assert.equal(realpathSync(seen.stdout.trim()),realpathSync(DISTRO), `the distribution's python3 is first on PATH: ${seen.stdout}`);
  return env;
}

test('#1121.0caf1c3b on Linux with the distribution\'s python3 first on PATH, tests/acceptance/351/guide.test.ts passes all 6 cases, the JSON-RPC worked example in the platform sandbox among them', HOURS, async (t) => {
  if (process.platform !== 'linux') return t.skip(unrun(SPARK));
  const box = sandbox(t);
  const env = await distroFirst(box);
  await buildWorkspaces(box);
  const file = 'tests/acceptance/351/guide.test.ts';
  const ran = await vitest(box, [file], { env });
  assert.ok(ran.cases.some((one) => /JSON-RPC example/.test(one.name)), `the guide's JSON-RPC worked example is among its cases:\n${shown(ran.cases)}`);
  allPass(ran, [file], 6);
});

test('#1121.2bf6e9e2 on the same machine, tests/acceptance/348/jsonrpc.test.ts passes its AC4 tests', HOURS, async (t) => {
  if (process.platform !== 'linux') return t.skip(unrun(SPARK));
  const box = sandbox(t);
  const env = await distroFirst(box);
  await buildWorkspaces(box);
  const file = 'tests/acceptance/348/jsonrpc.test.ts';
  const ran = await vitest(box, [file], { env });
  const ac4 = ran.cases.filter((one) => /\bAC4\b/.test(one.name));
  assert.equal(ac4.length, 2, `jsonrpc.test.ts holds its two AC4 tests:\n${shown(ran.cases)}`);
  allPass(ran, [file], 2);
});
