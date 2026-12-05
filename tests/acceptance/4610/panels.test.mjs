import assert from 'node:assert/strict';
import { cpSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { CHECKOUT, CRITERIA, emptyGitFolder, saysBlockedOnce, start, withHome } from './helpers.mjs';

const READ = ['crates/deep-app/src', 'crates/deep-canvas-marks/looks'];

test(`${CRITERIA.panels} scripts/color-literal-guard.mjs at a copy of the tree without crates/deep-app/panels reads BLOCKED naming that folder`, () => {
  withHome((home) => {
    const root = emptyGitFolder(home);
    for (const path of READ) cpSync(join(CHECKOUT, path), join(root, path), { recursive: true });
    assert.ok(!existsSync(join(root, 'crates/deep-app/panels')));
    const run = start('color-literal-guard.mjs', ['--root', root], home);
    assert.ok(!run.lines.some((line) => line.startsWith('PASS color literal')), `scripts/color-literal-guard.mjs passes without crates/deep-app/panels\n${run.shown}`);
    assert.equal(saysBlockedOnce(run, 'color literal', home), 'BLOCKED color literal: ~/empty holds no crates/deep-app/panels', run.shown);
  });
});
