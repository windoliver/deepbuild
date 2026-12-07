import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { contents } from '../src/shared-runs.js';

const SOURCE = "import { test } from 'node:test';\ntest('the cart is in cents', () => {});\n";
const planted = (draw: string): string => {
  const name = JSON.stringify(`deepbuild control ${draw}`);
  return `\nimport { describe as __deepSuite${draw}, test as __deepControl${draw} } from 'node:test';\nimport __deepCheck${draw} from 'node:assert';\n__deepSuite${draw}(${name}, { only: process.execArgv.includes('--test-only') }, () => { __deepControl${draw}(${name}, { todo: true }, () => { __deepCheck${draw}.strictEqual(0, 1); }); });\n`;
};
const folders: string[] = [];
afterEach(() => {
  for (const dir of folders.splice(0)) rmSync(dir, { recursive: true, force: true });
});

it('a key over a test file holds the same contents while runs\' controls are planted in it as without them, and another change to the file still changes it', async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-key-')));
  folders.push(dir);
  const file = join(dir, 'cart.test.mjs');
  const paths = ['cart.test.mjs'];
  writeFileSync(file, SOURCE);
  const clean = await contents(dir, paths, 'check.sh');
  writeFileSync(file, `${SOURCE}${planted('0a1b2c3d4e5f')}${planted('f5e4d3c2b1a0')}`);
  expect(await contents(dir, paths, 'check.sh')).toBe(clean);
  writeFileSync(file, `${SOURCE}// changed${planted('0a1b2c3d4e5f')}`);
  expect(await contents(dir, paths, 'check.sh')).not.toBe(clean);
});
