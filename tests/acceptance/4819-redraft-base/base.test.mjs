import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { REPO, TWELVE, copyTree, findWidthCheck, namesLine, runCheck, swapInBaseCrates } from '../4819/helpers.mjs';

const ISSUE_BASE = 'e81c9ae9e';
const UNREASONED = TWELVE.filter((t) => !t.reasoned);

const made = [];
after(() => { for (const dir of made) rmSync(dir, { recursive: true, force: true }); });

async function checkOnIssueBase() {
  const root = copyTree();
  made.push(root);
  const command = await findWidthCheck(root);
  execFileSync('git', ['cat-file', '-e', `${ISSUE_BASE}^{commit}`], { cwd: REPO });
  swapInBaseCrates(root, ISSUE_BASE);
  return { root, command };
}

function narrowTheTwelve(root) {
  for (const { file, line } of TWELVE) {
    const path = join(root, file);
    const lines = readFileSync(path, 'utf8').split('\n');
    assert.match(lines[line - 1], /\bRgba32Float\b/, `${file}:${line} holds a target of four 32-bit floats at ${ISSUE_BASE}`);
    lines[line - 1] = lines[line - 1].replace(/\bRgba32Float\b/, 'Rgba16Float');
    writeFileSync(path, lines.join('\n'));
  }
}

test('on the issue base e81c9ae9e the check fails, naming each of the ten wide targets that give no reason at its file and line', async () => {
  const { root, command } = await checkOnIssueBase();
  const { status, out } = runCheck(root, command);
  assert.equal(status, 1, `the check fails the issue base's render crates: ${out.slice(0, 3000)}`);
  const unnamed = UNREASONED.filter((t) => !namesLine(out, t.file, t.line)).map((t) => `${t.file}:${t.line}`);
  assert.deepEqual(unnamed, [], `every unreasoned target is named on the issue base: ${out.slice(0, 4000)}`);
});

test('the planted twin of the issue base, its twelve targets at four 16-bit floats, has none of their lines named', async () => {
  const { root, command } = await checkOnIssueBase();
  narrowTheTwelve(root);
  const { out } = runCheck(root, command);
  const named = TWELVE.filter((t) => namesLine(out, t.file, t.line)).map((t) => `${t.file}:${t.line}`);
  assert.deepEqual(named, [], `an 8-byte target is not listed as wide: ${out.slice(0, 4000)}`);
});
