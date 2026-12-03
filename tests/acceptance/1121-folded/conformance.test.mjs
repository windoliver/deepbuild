import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { allPass, buildWorkspaces, childEnv, copyCheckout, HOURS, onReferenceMac, PLATFORM, REFERENCE_MAC, run, sandbox, shown, unrun, vitest } from './helpers.mjs';

const GENERATOR = 'tests/acceptance/313/generator.test.ts';
const PACKAGING = 'tests/acceptance/313/packaging.test.ts';
const PLANTED = 't1121.planted@1';
const RIGHT = "enum_off_list: 'enum'";
const WRONG = "enum_off_list: 'required'";

test('#1121.7ac41325 tests/acceptance/313/generator.test.ts and packaging.test.ts pass on main, on the Linux dev machine and on the reference Mac', HOURS, async (t) => {
  if (process.platform !== 'linux' && !onReferenceMac()) return t.skip(unrun(`the Linux dev machine or ${REFERENCE_MAC}`));
  const box = sandbox(t);
  allPass(await vitest(box, [GENERATOR, PACKAGING]), [GENERATOR, PACKAGING]);
});

test('#1121.2d3f8ad4 a lint that fails still fails the packaging test, and a mutation with the wrong code still fails AC15', HOURS, async (t) => {
  if (process.platform !== 'linux' && process.platform !== 'darwin') return t.skip(unrun('Linux or macOS'));
  const box = sandbox(t);
  await buildWorkspaces(box);
  const copy = copyCheckout(box);
  writeFileSync(join(copy, 'packages/contracts/schemas', `${PLANTED}.json`), `${JSON.stringify({ type: 'object', properties: {}, frobnicate1121: true }, null, 2)}\n`);
  await buildWorkspaces(box, copy);
  const lint = await run([process.execPath, 'scripts/conformance-lint.mjs'], { cwd: copy, env: childEnv(box), box, merge: true });
  assert.equal(lint.status, 1, `the conformance lint fails on a schema with a keyword no node type has (exit ${lint.status}):\n${lint.stdout.slice(-3000)}`);
  assert.ok(lint.stdout.split('\n').some((line) => line.startsWith('FAIL ') && line.includes(PLANTED)), `the lint prints a FAIL line naming ${PLANTED}:\n${lint.stdout.slice(-3000)}`);
  const packaging = await vitest(box, [PACKAGING], { cwd: copy, args: ['-t', 'the conformance lint passes on the checkout'] });
  const linted = packaging.cases.filter((one) => one.name.includes('the conformance lint passes on the checkout'));
  assert.equal(linted.length, 1, `the packaging test has its lint case:\n${shown(packaging.cases)}\n${packaging.broken.join('\n')}`);
  assert.equal(linted[0].status, 'failed', `with the lint failing, the packaging test's lint case still fails on ${PLATFORM}:\n${shown(linted)}`);
  assert.match(linted[0].failure, /FAIL|frobnicate1121|t1121/, `and it fails on the lint's finding:\n${shown(linted)}`);

  const generator = join(copy, 'packages/conformance/src/generator.ts');
  const source = readFileSync(generator, 'utf8');
  assert.equal(source.split(RIGHT).length, 2, `BLOCKED: the generator names an off-list value's code once, as ${RIGHT}`);
  writeFileSync(generator, source.replace(RIGHT, WRONG));
  const ac15 = await vitest(box, [GENERATOR], { cwd: copy, args: ['-t', 'refused with its own code|names its kind, its code'] });
  const coded = ac15.cases.filter((one) => /refused with its own code|names its kind, its code/.test(one.name));
  assert.equal(coded.length, 2, `AC15's two cases on each mutation's code ran:\n${shown(ac15.cases)}\n${ac15.broken.join('\n')}`);
  assert.deepEqual(coded.map((one) => one.status), ['failed', 'failed'], `a generator that gives an off-list value the code required still fails AC15 on ${PLATFORM}:\n${shown(coded)}`);
});
