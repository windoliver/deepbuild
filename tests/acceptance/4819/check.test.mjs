import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { after, test } from 'node:test';
import { TWELVE, copyTree, findWidthCheck, linesNaming, mergeBase, namesLine, plantTarget, runCheck, swapInBaseCrates } from './helpers.mjs';

const made = [];
after(() => { for (const dir of made) rmSync(dir, { recursive: true, force: true }); });
const freshTree = () => { const dir = copyTree(); made.push(dir); return dir; };

test('a planted target of four 32-bit floats with no reason fails the lint lane check, naming its file and line', async () => {
  const root = freshTree();
  const command = await findWidthCheck(root);
  const planted = plantTarget(root, 'Rgba32Float');
  const { status, out } = runCheck(root, command);
  assert.equal(status, 1, `the check fails the planted target: ${out.slice(0, 3000)}`);
  assert.ok(namesLine(out, planted.file, planted.line), `the check names ${planted.file}:${planted.line}: ${out.slice(0, 3000)}`);
});

test('the planted twin at four 16-bit floats is not named by the check', async () => {
  const root = freshTree();
  const command = await findWidthCheck(root);
  const planted = plantTarget(root, 'Rgba16Float');
  const { status, out } = runCheck(root, command);
  assert.deepEqual(linesNaming(out, planted.file), [], `an 8-byte target is not listed as wide: ${out.slice(0, 3000)}`);
  assert.equal(status, 0, `the check passes the tree with an 8-byte plant: ${out.slice(0, 3000)}`);
});

test('the check passes the change, the group accumulation and the finished frame stating why they are wide', async () => {
  const root = freshTree();
  const command = await findWidthCheck(root);
  const { status, out } = runCheck(root, command);
  for (const { file } of TWELVE.filter((t) => t.reasoned)) {
    assert.deepEqual(linesNaming(out, file).filter((l) => /FAIL/.test(l)), [], `${file} states its reason and is not failed: ${out.slice(0, 3000)}`);
  }
  assert.equal(status, 0, `the check passes the change: ${out.slice(0, 3000)}`);
});

test('on the merge base the check fails, naming each of the ten wide targets that give no reason', async () => {
  const root = freshTree();
  const command = await findWidthCheck(root);
  swapInBaseCrates(root, mergeBase());
  const { status, out } = runCheck(root, command);
  assert.equal(status, 1, `the check fails the merge base's render crates: ${out.slice(0, 3000)}`);
  const unnamed = TWELVE.filter((t) => !t.reasoned && !namesLine(out, t.file, t.line)).map((t) => `${t.file}:${t.line}`);
  assert.deepEqual(unnamed, [], `every unreasoned target is named on the merge base: ${out.slice(0, 4000)}`);
});
