import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ID = '#1905.6f3b1f79';
const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const TSC = join(ROOT, 'node_modules/typescript/bin/tsc');
const NAMED = ['asks', 'budget', 'buying', 'record', 'resolver-decisions', 'conformance', 'checks-host', 'checks-numbers', 'checks-review', 'checks-work'];

test(`${ID} AC3: each package's type-check passes`, { timeout: 1_200_000 }, (t) => {
  assert.ok(existsSync(TSC), `no TypeScript compiler at ${TSC}; run npm ci`);
  const packages = readdirSync(join(ROOT, 'packages')).filter((pkg) => existsSync(join(ROOT, 'packages', pkg, 'tsconfig.json'))).sort();
  const absent = NAMED.filter((pkg) => !packages.includes(pkg));
  assert.deepEqual(absent, [], `packages the issue touches have no tsconfig.json to type-check: ${absent.join(', ')}`);
  const failed = [];
  for (const pkg of packages) {
    const r = spawnSync(process.execPath, [TSC, '--noEmit', '-p', `packages/${pkg}/tsconfig.json`], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 });
    if (r.status !== 0) failed.push(`packages/${pkg} (exit ${r.status ?? r.signal}): ${`${r.stdout}${r.stderr}`.trim().split('\n').slice(0, 5).join(' | ')}`);
  }
  t.diagnostic(`${packages.length} packages type-checked`);
  assert.deepEqual(failed, [], `type-checks that fail:\n${failed.join('\n')}`);
});
