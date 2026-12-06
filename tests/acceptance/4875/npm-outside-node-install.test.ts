import { existsSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { homebrewLikeNode, npmProject, removeLayout, runCheckUnderNode, type HomebrewLikeNode } from './helpers.ts';

let layout: HomebrewLikeNode | undefined;

beforeAll(() => { layout = homebrewLikeNode(); });
afterAll(() => { removeLayout(layout); });

const passingTests = `import assert from 'node:assert/strict';
import { test } from 'node:test';
test('adds', () => { assert.equal(1 + 1, 2); });
`;

const readsRefusedTests = (files: string[]): string => `import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
${files.map((file) => `test(${JSON.stringify(`refused ${file}`)}, () => { assert.throws(() => readFileSync(${JSON.stringify(file)}, 'utf8'), { code: 'EPERM' }); });`).join('\n')}
`;

describe('#4875: npm under a Node whose npm lives outside its install, as Homebrew lays it out', () => {
  it('AC1 #4875.005d973d under a Node whose npm\'s real file is outside its keg, a check that runs `npm test` passes when its tests pass', async () => {
    const l = layout!;
    expect(realpathSync(join(l.keg, 'bin', 'npm'))).toBe(join(l.npmInstall, 'bin', 'npm-cli.js'));
    expect(existsSync(join(l.keg, 'lib', 'node_modules'))).toBe(false);
    const run = await runCheckUnderNode(l, npmProject(l, passingTests), 'npm test');
    expect(run.hub).toBe(l.node);
    expect([run.outcome, run.testsRun], `mask: ${run.mask}\nevidence: ${run.evidence.join('\n')}\nfailures: ${run.failures.join('\n')}\nstdout: ${run.stdout}\nstderr: ${run.stderr}`).toEqual(['passed', 1]);
  }, 180_000);

  it('AC2 #4875.c6cea80e reading "that folder\'s parent" as the parent of npm\'s own install (lib/node_modules) and of Node\'s keg (Cellar/node): a check whose npm runs still can\'t read another package beside npm or another Node beside the keg', async () => {
    const l = layout!;
    const siblings = [join(l.besideNpmInstall, 'package.json'), join(l.besideNpmInstall, 'secret.txt'), join(l.besideKeg, 'secret.txt')];
    for (const file of siblings) expect(existsSync(file), file).toBe(true);
    const run = await runCheckUnderNode(l, npmProject(l, readsRefusedTests(siblings)), 'npm test');
    expect([run.outcome, run.testsRun], `mask: ${run.mask}\nevidence: ${run.evidence.join('\n')}\nfailures: ${run.failures.join('\n')}\nstdout: ${run.stdout}\nstderr: ${run.stderr}`).toEqual(['passed', siblings.length]);
  }, 180_000);
});
