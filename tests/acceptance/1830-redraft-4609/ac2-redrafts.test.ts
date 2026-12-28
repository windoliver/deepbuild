import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { checkout, copyScripts, idleLinesUnder, lanes, lint, listsNoneWithoutLoads, root, SCOPE, scriptFiles, TEST_FILE } from './helpers.ts';

test.each(SCOPE)('AC2 #1830.c69ecf39 $suite: the lint lists the original\'s judgeLimit calls, which give no loads, and its blind redraft, listed in redrafted, gives loads', async ({ suite, original, redraft }) => {
  expect(existsSync(join(root, redraft)), `${redraft} is missing: #${suite} has no blind redraft`).toBe(true);
  const files = scriptFiles(redraft);
  expect(files.filter((file) => TEST_FILE.test(file)), `${redraft} holds a test file`).not.toEqual([]);
  expect(files.some((file) => readFileSync(join(root, file), 'utf8').includes('judgeLimit')), `${redraft} calls judgeLimit, so it still judges its timing`).toBe(true);
  const { redrafted, byHand, listed } = await lanes();
  expect(redrafted, 'scripts/lanes.mjs exports redrafted').toBeTypeOf('object');

  const at = checkout();
  expect(copyScripts(original, at), `${original} is in this checkout`).not.toEqual([]);
  const before = lint(at);
  expect(before.fails, `the lint lists #${suite}'s judgeLimit calls that give no loads:\n${before.output}`).not.toEqual([]);
  idleLinesUnder(before, original);
  expect(before.result.status, before.output).toBe(1);
  for (const path of new Set(before.fails.map((fail) => fail.replace(/:\d+$/, '')))) {
    expect(original.endsWith('/') ? path.startsWith(original) : path === original, `${path} is under ${original}`).toBe(true);
    expect(redrafted[path], `redrafted maps ${path}, whose judgeLimit calls give no loads, to ${redraft}`).toBe(redraft);
    if (TEST_FILE.test(path)) expect(listed(byHand, path), `${path} is in byHand, so no lane runs it`).toBe(true);
  }

  copyScripts(redraft, at);
  const after = lint(at);
  idleLinesUnder(after, redraft);
  listsNoneWithoutLoads(after, `with ${redraft} beside the original`);
});
