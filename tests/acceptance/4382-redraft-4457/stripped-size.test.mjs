import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const LEASE = join(REPO, 'scripts', 'lease');
const TARGET = join(REPO, 'target');
const GRANT_WAIT_MINUTES = '60';
const STRIPPED_LIMIT_BYTES = 25 * 1024 * 1024;
const PLANTED_MIB = 27;
const DIST_BUILD = ['cargo', 'build', '--profile', 'dist', '--locked', '-p', 'deep-app', '--bin', 'deep-app'];

const blocked = (why) => assert.fail(`BLOCKED: ${why}`);
const inconclusive = (why) => assert.fail(`INCONCLUSIVE: ${why}; this is not a pass`);
const tail = (text) => String(text ?? '').trim().split('\n').slice(-12).join('\n');
const scratch = (name) => mkdtempSync(join(tmpdir(), `deep-4382-4457-${name}-`));
const mib = (bytes) => (bytes / 2 ** 20).toFixed(2);

function leasedDistDeepApp() {
  const run = spawnSync(LEASE, DIST_BUILD, {
    cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 28, timeout: 4 * 3_600_000, killSignal: 'SIGKILL',
    env: { ...process.env, CARGO_TARGET_DIR: TARGET, DEEP_LEASE_WAIT: GRANT_WAIT_MINUTES },
  });
  if (/^INCONCLUSIVE /m.test(run.stdout ?? '')) inconclusive(`no build grant in ${GRANT_WAIT_MINUTES} minutes for ${DIST_BUILD.join(' ')}: ${tail(run.stdout)}`);
  if (run.error || run.status !== 0) blocked(`${DIST_BUILD.join(' ')} exited ${run.status ?? run.signal ?? run.error?.message}: ${tail(run.stderr)}`);
  const binary = join(TARGET, 'dist', 'deep-app');
  if (!existsSync(binary)) blocked(`${DIST_BUILD.join(' ')} left no ${binary}`);
  return binary;
}

function strippedCopyBytes(binary) {
  const copy = join(scratch('strip'), basename(binary));
  copyFileSync(binary, copy);
  const strip = spawnSync('strip', [copy], { encoding: 'utf8' });
  if (strip.error || strip.status !== 0) blocked(`strip ${copy} failed: ${strip.error?.message ?? tail(strip.stderr)}`);
  return statSync(copy).size;
}

function assertStrippedWithinLimit(binary) {
  const bytes = strippedCopyBytes(binary);
  assert.ok(bytes <= STRIPPED_LIMIT_BYTES, `stripped, ${basename(binary)} is ${bytes} B (${mib(bytes)} MiB), over 25 MB (${STRIPPED_LIMIT_BYTES} B)`);
  return bytes;
}

function compiledProgramCarrying(mebibytes) {
  const folder = scratch('planted');
  const source = join(folder, 'carries-bytes.c');
  writeFileSync(source, [
    `__attribute__((used)) static const unsigned char carried[${mebibytes}u << 20] = { 1 };`,
    'int main(int argc, char **argv) { (void)argv; return carried[(unsigned)argc % sizeof carried]; }',
    '',
  ].join('\n'));
  const binary = join(folder, 'carries-bytes');
  const cc = spawnSync('cc', ['-O0', '-o', binary, source], { encoding: 'utf8' });
  if (cc.error || cc.status !== 0) blocked(`cc failed on the planted program: ${cc.error?.message ?? tail(cc.stderr)}`);
  return binary;
}

test('#4382 AC2 the deep-app built with the dist profile is at most 25 MB once stripped', (t) => {
  const binary = leasedDistDeepApp();
  t.diagnostic(`built ${binary} (${statSync(binary).size} B before strip)`);
  const bytes = assertStrippedWithinLimit(binary);
  t.diagnostic(`stripped dist deep-app ${bytes} B (${mib(bytes)} MiB) against ${STRIPPED_LIMIT_BYTES} B`);
});

test(`#4382 AC2 planted: a program carrying ${PLANTED_MIB} MiB of constant bytes is over 25 MB once stripped and fails the size judgment`, (t) => {
  const planted = compiledProgramCarrying(PLANTED_MIB);
  assert.throws(() => assertStrippedWithinLimit(planted), (error) => {
    t.diagnostic(error.message);
    return error instanceof assert.AssertionError && /over 25 MB/.test(error.message);
  });
});
