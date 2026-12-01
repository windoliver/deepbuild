import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { binaryPlan } from '../scripts/proof-binaries.mjs';

const workspace = (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'deep-plan-companion-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const files = {
    'Cargo.toml': '[workspace]\nmembers = ["app", "host"]\nresolver = "2"\n',
    'app/Cargo.toml': '[package]\nname = "deep-app"\nversion = "0.1.0"\nedition = "2021"\npublish = false\n\n[[bin]]\nname = "deep-app"\npath = "src/main.rs"\n',
    'app/src/main.rs': 'fn main() {}\n',
    'host/Cargo.toml': '[package]\nname = "deep-panel-host"\nversion = "0.1.0"\nedition = "2021"\npublish = false\n\n[[bin]]\nname = "deep-panel-host"\npath = "src/main.rs"\n',
    'host/src/main.rs': 'fn main() {}\n',
    'tests/builds-app.test.mjs': `import { spawnSync } from 'node:child_process';
spawnSync('cargo', ['build', '--locked', '-p', 'deep-app', '--bin', 'deep-app'], { encoding: 'utf8' });
`,
    'tests/reads-app.test.mjs': `import { join } from 'node:path';
export const app = join('target', 'debug', 'deep-app');
`,
  };
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(dir, path, '..'), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  return dir;
};

test('a test that builds deep-app has deep-panel-host built beside it, since the app runs installed panels there', (t) => {
  const dir = workspace(t);
  const planned = binaryPlan(dir, ['tests/builds-app.test.mjs']).builds.map(({ args, outputs }) => ({ args, outputs }));
  assert.deepEqual(planned, [
    { args: ['--locked', '-p', 'deep-app', '--bin', 'deep-app'], outputs: [join('debug', 'deep-app')] },
    { args: ['--locked', '--bin', 'deep-panel-host'], outputs: [join('debug', 'deep-panel-host')] },
  ]);
});

test('a test that reads deep-app from target/debug has deep-panel-host built there too when it is missing', (t) => {
  const dir = workspace(t);
  const planned = binaryPlan(dir, ['tests/reads-app.test.mjs']).builds.map(({ outputs }) => outputs).flat();
  assert.deepEqual(planned.sort(), [join('debug', 'deep-app'), join('debug', 'deep-panel-host')]);
});
