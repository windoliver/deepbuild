import assert from 'node:assert/strict';
import test from 'node:test';
import { compare, crateFault, packageFault, within } from '../scripts/advisories.mjs';
import { buildWorkspace, runStep } from './acceptance/2298/helpers.mjs';
import { shippedStep, stepOver } from './acceptance/2298/judges.mjs';
import { daysBeforeNow, fixtureRows, layCache, snapshotArchives } from './acceptance/2298/snapshot.mjs';

const fresh = { rustCommitted: daysBeforeNow(1), npmCommitted: daysBeforeNow(1) };
const wasmtimeLike = ['```toml', '[advisory]', 'id = "RUSTSEC-2026-9820"', 'package = "engine"', '', '[versions]', 'patched = [', '    ">= 36.0.21, < 37.0.0",', '    ">= 49.0.6",', ']', 'unaffected = ["< 20.0.0"]', '```', '', '# A fault'].join('\n');

test('a version is within a range the Rust database writes exactly when Cargo reads it so: a caret, a bare version, a partial version, an exact one and several comparators', () => {
  const cases = [
    ['1.4.9', '^1.2.3', true], ['2.0.0', '^1.2.3', false], ['0.2.9', '^0.2.3', true], ['0.3.0', '^0.2.3', false], ['0.0.4', '^0.0.3', false], ['0.0.9', '^0.0', true],
    ['1.2.3', '1.2.3', true], ['1.9.0', '1.2.3', true], ['1.2.2', '1.2.3', false],
    ['1.2.0', '>= 1.2', true], ['1.1.9', '>=1.2', false], ['1.2.9', '> 1.2', false], ['1.3.0', '> 1.2', true], ['1.2.9', '<= 1.2', true], ['1.3.0', '<= 1.2', false], ['1.2.7', '= 1.2', true], ['1.2.4', '=1.2.3', false],
    ['0.6.5', '>= 0.6.1, < 0.7.0', true], ['0.7.0', '>= 0.6.1, < 0.7.0', false], ['0.7.1', '< 0.7.0, >= 0.6.1', false],
    ['1.2.0-rc.1', '>= 1.2.0', false], ['1.2.0-rc.2', '>= 1.2.0-rc.1', true], ['1.2.0', '>= 1.2.0-rc.9', true],
  ];
  assert.deepEqual(cases.filter(([version, range, held]) => within(version, range) !== held), []);
  assert.throws(() => within('1.2.3', '~1.2'), /can't be read/);
});

test('a prerelease sorts below its release, its numbered parts as numbers and a shorter one first', () => {
  const rising = ['1.0.0-alpha', '1.0.0-alpha.1', '1.0.0-alpha.beta', '1.0.0-beta.2', '1.0.0-beta.11', '1.0.0-rc.1', '1.0.0', '1.0.1'];
  assert.deepEqual(rising.toSorted(compare), rising);
  assert.deepEqual(rising.toReversed().toSorted(compare), rising);
  assert.equal(compare('1.0.0+build.5', '1.0.0'), 0);
});

test('an advisory for a crate stands unless a patched or an unaffected range holds the lock or it is withdrawn, and names the first fixed version above the lock', () => {
  assert.deepEqual(crateFault('49.0.5', wasmtimeLike), { id: 'RUSTSEC-2026-9820', informational: undefined, stands: true, fixed: '49.0.6' });
  assert.equal(crateFault('36.0.2', wasmtimeLike).fixed, '36.0.21');
  assert.equal(crateFault('36.0.30', wasmtimeLike).stands, false);
  assert.equal(crateFault('19.0.0', wasmtimeLike).stands, false);
  assert.equal(crateFault('49.0.5', wasmtimeLike.replace('[versions]', 'withdrawn = "2026-11-02"\n\n[versions]')).stands, false);
  assert.equal(crateFault('1.0.0', wasmtimeLike.replace(/patched = \[[^\]]*\]/, 'patched = []')).fixed, undefined);
  assert.throws(() => crateFault('1.0.0', '# no front matter'), /names no id/);
});

test('an advisory for an npm package stands by its events, a last affected version, a listed version or the last known affected range', () => {
  const ranged = (...events) => ({ ranges: [{ type: 'ECOSYSTEM', events }] });
  const backported = ranged({ introduced: '0' }, { fixed: '6.0.4' }, { introduced: '6.1.0' }, { fixed: '6.1.2' });
  assert.deepEqual(packageFault('6.1.1', backported), { stands: true, fixed: '6.1.2' });
  assert.deepEqual(packageFault('5.9.0', backported), { stands: true, fixed: '6.0.4' });
  assert.equal(packageFault('6.0.9', backported).stands, false);
  assert.equal(packageFault('1.2.1', ranged({ introduced: '0' }, { last_affected: '1.2.1' })).stands, true);
  assert.equal(packageFault('1.2.2', ranged({ introduced: '0' }, { last_affected: '1.2.1' })).stands, false);
  assert.equal(packageFault('9.0.0', ranged({ introduced: '0' })).stands, true);
  const lastKnown = (range) => ({ ...ranged({ introduced: '0' }), database_specific: { last_known_affected_version_range: range } });
  assert.deepEqual(['2.0.3', '2.0.4', '2.0.5'].map((version) => packageFault(version, lastKnown('< 2.0.4')).stands), [true, false, false]);
  assert.deepEqual(['2.0.3', '2.0.4', '2.0.5'].map((version) => packageFault(version, lastKnown('<= 2.0.4')).stands), [true, true, false]);
  assert.deepEqual(['3.1.0', '3.1.1'].map((version) => packageFault(version, { versions: ['3.1.0'] }).stands), [true, false]);
});

test('a soundness fault fails the advisories step as a vulnerability does, named as one', () => {
  const archives = snapshotArchives({ crateAdvisories: [{ id: 'RUSTSEC-2026-9821', crate: 'loose-slice', fixed: '2.0.0', informational: 'unsound' }], npmAdvisories: [], ...fresh });
  const { step } = stepOver(shippedStep(), { crates: [{ name: 'loose-slice', version: '1.0.0' }], packages: [], archives });
  assert.match(step.lines.fail.join('\n'), /loose-slice 1\.0\.0 has RUSTSEC-2026-9821, a soundness fault; first fixed in 2\.0\.0/);
  assert.deepEqual([step.lines.pass, step.status], [[], 1]);
});

test('a cached snapshot that does not hash to its pin is BLOCKED, naming the row, and nothing is matched against it', () => {
  const program = shippedStep();
  const archives = snapshotArchives({ crateAdvisories: [], npmAdvisories: [], ...fresh });
  const rows = fixtureRows(program.pinned, archives);
  rows.npm = { ...rows.npm, sha256: '0'.repeat(64) };
  const workspace = buildWorkspace(program, { registry: [{ name: 'plain', version: '1.0.0', license: 'MIT' }], app: { normal: { plain: '=1.0.0' } }, lockRows: [rows.rust, rows.npm] });
  layCache(workspace.home, rows, archives);
  const step = runStep(program.commands, workspace);
  assert.ok(step.lines.blocked.some((line) => line.includes(rows.npm.path) && line.includes(`not its pinned ${'0'.repeat(64)}`)), step.output);
  assert.deepEqual([step.lines.pass, step.lines.fail, step.status], [[], [], 1]);
});

test('an ignore row whose issue is not among the open ones fails, naming the row and the issue', () => {
  const archives = snapshotArchives({ crateAdvisories: [{ id: 'RUSTSEC-2026-9822', crate: 'held-back', fixed: '2.0.0' }], npmAdvisories: [], ...fresh });
  const closed = 'https://github.com/windoliver/deepbuild/issues/7';
  const { step } = stepOver(shippedStep(), { crates: [{ name: 'held-back', version: '1.0.0' }], packages: [], archives, ignore: [{ id: 'RUSTSEC-2026-9822', package: 'held-back', why: 'A reason.', issue: closed }] });
  assert.ok(step.lines.fail.some((line) => line.includes('RUSTSEC-2026-9822') && line.includes(`${closed}, which is not open`)), step.output);
  assert.deepEqual([step.lines.pass, step.status], [[], 1]);
});
