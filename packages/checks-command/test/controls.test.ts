import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { plantControls, removeControls, withoutControls } from '../src/controls.js';

const SOURCE = "import { test } from 'node:test';\ntest('the cart is in cents', () => {});\n";
const folders: string[] = [];

afterEach(() => {
  for (const dir of folders.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function checkout(): { dir: string; file: string } {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-controls-')));
  folders.push(dir);
  writeFileSync(join(dir, 'cart.test.mjs'), SOURCE);
  return { dir, file: join(dir, 'cart.test.mjs') };
}

const lineOf = (file: string, line: number): string => readFileSync(file, 'utf8').split('\n')[line - 1] ?? '';

it('a run whose control was planted after another run in the same checkout finds it at its line once that run ends', async () => {
  const { dir, file } = checkout();
  const first = await plantControls(dir);
  const second = await plantControls(dir);
  await removeControls(dir, first);
  expect(lineOf(file, second[0]!.line)).toContain(second[0]!.test);
});

it('a run that planted first still finds its control at its line while a later run in the checkout ends', async () => {
  const { dir, file } = checkout();
  const first = await plantControls(dir);
  const second = await plantControls(dir);
  const third = await plantControls(dir);
  await removeControls(dir, second);
  expect(lineOf(file, first[0]!.line)).toContain(first[0]!.test);
  expect(lineOf(file, third[0]!.line)).toContain(third[0]!.test);
});

it('the test file is back as it was once every run in the checkout has ended, in any order', async () => {
  const { dir, file } = checkout();
  const first = await plantControls(dir);
  const second = await plantControls(dir);
  await removeControls(dir, first);
  expect(readFileSync(file, 'utf8')).not.toBe(SOURCE);
  await removeControls(dir, second);
  expect(readFileSync(file, 'utf8')).toBe(SOURCE);
});

it('a test file read with every run\'s controls in it gives back its text as it was before any was planted, in an ES module and in CommonJS', async () => {
  const { dir, file } = checkout();
  const cjs = join(dir, 'tax.test.cjs');
  const cjsSource = "const { test } = require('node:test');\ntest('tax is in cents', () => {});\n";
  writeFileSync(cjs, cjsSource);
  const first = await plantControls(dir);
  await plantControls(dir);
  await removeControls(dir, first);
  expect(readFileSync(file, 'utf8')).not.toBe(SOURCE);
  expect(withoutControls(readFileSync(file, 'utf8'))).toBe(SOURCE);
  expect(withoutControls(readFileSync(cjs, 'utf8'))).toBe(cjsSource);
});
