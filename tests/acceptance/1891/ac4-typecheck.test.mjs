import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { CHECKOUT, run } from './helpers.mjs';

const ID = '#1891.6f3b1f79';
const TSC = join(CHECKOUT, 'node_modules/typescript/bin/tsc');

async function typecheck(t, pkg) {
  const folder = mkdtempSync(join(tmpdir(), `deep-1891-tsc-${pkg}-`));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  writeFileSync(join(folder, 'tsconfig.json'), JSON.stringify({
    extends: join(CHECKOUT, 'packages', pkg, 'tsconfig.json'),
    compilerOptions: { noEmit: true, typeRoots: [join(CHECKOUT, 'node_modules/@types')] },
  }));
  const r = await run(process.execPath, [TSC, '-p', join(folder, 'tsconfig.json')]);
  return { pkg, ...r };
}

test(`${ID} AC4: each package's type-check passes`, { timeout: 1_800_000 }, async (t) => {
  assert.ok(existsSync(TSC), 'node_modules/typescript is not installed: run npm ci');
  const packages = readdirSync(join(CHECKOUT, 'packages')).filter((pkg) => existsSync(join(CHECKOUT, 'packages', pkg, 'tsconfig.json'))).sort();
  assert.ok(packages.includes('hub') && packages.includes('adapters'), `the packages with a tsconfig.json are ${packages.join(', ')}`);
  const results = [];
  const queue = [...packages];
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (queue.length) results.push(await typecheck(t, queue.shift()));
  }));
  const failed = results.filter(({ status }) => status !== 0).sort((a, b) => a.pkg.localeCompare(b.pkg));
  t.diagnostic(`type-checked ${results.length} packages: ${packages.join(', ')}`);
  assert.deepEqual(failed.map(({ pkg }) => pkg), [], failed.map(({ pkg, status, lines }) => `packages/${pkg} (exit ${status}):\n${lines.slice(0, 20).join('\n')}`).join('\n').replaceAll(CHECKOUT, '<checkout>/'));
});
