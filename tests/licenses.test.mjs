import assert from 'node:assert/strict';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { satisfies } from '../scripts/licenses.mjs';
import { buildWorkspace, readLicenses, shippedScripts } from './acceptance/2298/helpers.mjs';

const plain = { registry: [{ name: 'plain', version: '1.0.0', license: 'MIT' }], app: { normal: { plain: '1.0.0' } } };
const reading = (workspace) => readLicenses(shippedScripts, workspace).lines;

test('an expression is satisfied only as written: a missing parenthesis, a lower-case operator, an unlisted exception or a longer name satisfies nothing', () => {
  const allowed = ['MIT', 'Apache-2.0', 'Apache-2.0 WITH LLVM-exception'];
  const cases = [
    ['MIT', true], ['(MIT)', true], ['MIT OR GPL-3.0-only', true], ['GPL-3.0-only OR (GPL-2.0-only AND MIT) OR Apache-2.0', true], ['Apache-2.0 WITH LLVM-exception AND MIT', true], ['GPL-3.0-only/MIT', true],
    ['MIT AND GPL-3.0-only', false], ['(MIT OR GPL-3.0-only) AND GPL-2.0-only', false], ['MIT OR GPL-3.0-only AND GPL-2.0-only', true], ['GPL-2.0-only AND GPL-3.0-only OR MIT', true],
    ['(MIT', false], ['MIT)', false], ['MIT or GPL-3.0-only', false], ['MIT GPL-3.0-only', false], ['Apache-2.0 WITH Classpath-exception-2.0', false], ['MIT WITH LLVM-exception', false], ['MIT-0', false], ['(MIT MIT', false], ['', false], ['OR', false], ['MIT OR', false],
  ];
  assert.deepEqual(cases.filter(([expression, held]) => satisfies(expression, allowed) !== held), []);
});

test('a crate that names a license file passes by an exception row for its version, which is printed, and a row that names another license than a manifest holds is stale', () => {
  const filed = { registry: [{ name: 'filed', version: '1.0.0', licenseFile: 'LICENSE.txt' }], app: { normal: { filed: '1.0.0' } } };
  const row = (license) => [{ package: 'filed', version: '1.0.0', license, why: 'A reason.' }];
  const excused = reading(buildWorkspace(shippedScripts, { ...filed, exceptions: row('LicenseRef-filed') }));
  assert.deepEqual([excused.fail, excused.pass.length], [[], 1]);
  assert.ok(excused.said.some((line) => line.includes('filed 1.0.0 under LicenseRef-filed is used')), excused.all.join('\n'));
  const other = reading(buildWorkspace(shippedScripts, { registry: [{ name: 'filed', version: '1.0.0', license: 'MPL-2.0' }], app: filed.app, exceptions: row('GPL-3.0-only') }));
  assert.ok(other.fail.some((line) => /stale/.test(line) && line.includes('filed 1.0.0')) && other.fail.some((line) => line.includes('filed 1.0.0 is under MPL-2.0')), other.all.join('\n'));
  assert.deepEqual(other.pass, []);
});

test("an npm package passes by dev_allow only with npm's dev mark, and one the lists can't satisfy fails, naming it, its version and its expression", () => {
  const under = (license, dev) => reading(buildWorkspace(shippedScripts, { ...plain, npm: [{ name: 'bundler', version: '2.0.0', license, dev }] }));
  const marked = under('MPL-2.0', true);
  assert.deepEqual([marked.fail, marked.pass.length], [[], 1]);
  const shipped = under('MPL-2.0', false);
  assert.ok(shipped.fail.some((line) => line.includes('bundler 2.0.0 is under MPL-2.0')) && !shipped.pass.length, shipped.all.join('\n'));
  assert.ok(under('GPL-3.0-only', true).fail.some((line) => line.includes('bundler 2.0.0 is under GPL-3.0-only, which allow and dev_allow')));
});

test("an optional npm package another platform installs is read from the lock's own license field, and a package that is neither installed nor optional is BLOCKED, naming it", () => {
  const absent = (optional, license) => {
    const workspace = buildWorkspace(shippedScripts, { ...plain, npm: [{ name: 'other-platform', version: '3.0.0', license, dev: true }] });
    const lock = JSON.parse(readFileSync(join(workspace.root, 'package-lock.json'), 'utf8'));
    Object.assign(lock.packages['node_modules/other-platform'], optional ? { optional: true } : {});
    writeFileSync(join(workspace.root, 'package-lock.json'), JSON.stringify(lock));
    rmSync(join(workspace.root, 'node_modules', 'other-platform'), { recursive: true });
    return reading(workspace);
  };
  const read = absent(true, 'MPL-2.0');
  assert.deepEqual([read.fail, read.unread, read.pass.length], [[], [], 1]);
  assert.ok(read.said.some((line) => line.includes("1 optional npm package of another platform isn't installed here")), read.all.join('\n'));
  assert.ok(absent(true, 'GPL-3.0-only').fail.some((line) => line.includes('other-platform 3.0.0 is under GPL-3.0-only')));
  const blocked = absent(false, 'MIT');
  assert.ok(blocked.blocked.some((line) => line.includes('node_modules/other-platform/package.json cannot be read (ENOENT)')) && !blocked.pass.length, blocked.all.join('\n'));
});
