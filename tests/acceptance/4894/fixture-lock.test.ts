import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, dirname, join, relative } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  COMMAND, ITEM, LOCKFILE, MAC, REPO, SOURCE_PATHS, TARGET_TRIPLE, TIMEOUT, TOOLCHAIN, blocked, claimRepo, configureHosts, lineFor, logicBin,
  onReferenceMac, pieceOf, plantLine, provenance, runJob, sandbox, sha256, show, sourceOf,
} from '../932/helpers.ts';

const ID = '#4894.8507a082';
const FIXTURE = join(REPO, 'tests', 'acceptance', '932', 'fixture');
const STALE = /cannot update the lock file/;
const MIB = 1024 * 1024;

interface Build { status: number | null; stderr: string; wasm: Buffer | null; at: string }
const dirs: string[] = [];
afterAll(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });

/** 932's fixture crate copied to the system's temporary folder, as 932's moduleOf copies it, and built there with its `--locked` command. */
function buildOutside(planted: boolean): Build {
  const bin = join(process.env['RUSTUP_HOME'] ?? join(homedir(), '.rustup'), 'toolchains', '1.99.1-aarch64-apple-darwin', 'bin');
  if (!existsSync(join(bin, 'cargo'))) blocked(`rustup has no 1.99.1-aarch64-apple-darwin toolchain here: run rustup toolchain install 1.99.1 --target ${TARGET_TRIPLE}`);
  const dir = mkdtempSync(join(tmpdir(), 'deep-4894-'));
  dirs.push(dir);
  const crate = join(dir, 'crate');
  for (const f of [...SOURCE_PATHS, LOCKFILE]) {
    mkdirSync(dirname(join(crate, f)), { recursive: true });
    copyFileSync(join(FIXTURE, f), join(crate, f));
  }
  if (planted) plantLine(crate);
  mkdirSync(join(dir, 'home'));
  const r = spawnSync(join(bin, 'cargo'), COMMAND.slice(1), {
    cwd: crate, encoding: 'utf8', maxBuffer: 64 * MIB,
    env: { PATH: `${bin}${delimiter}/usr/bin${delimiter}/bin`, HOME: join(dir, 'home'), CARGO_HOME: join(dir, 'home', '.cargo'), CARGO_NET_OFFLINE: 'true' },
  });
  const release = join(crate, 'target', TARGET_TRIPLE, 'release');
  const wasm = existsSync(release) ? readdirSync(release).filter((f) => f.endsWith('.wasm')) : [];
  return { status: r.status, stderr: r.stderr ?? '', wasm: wasm.length === 1 ? readFileSync(join(release, wasm[0]!)) : null, at: crate };
}

function built(planted: boolean): Buffer {
  const b = buildOutside(planted);
  const what = `${COMMAND.join(' ')} of 932's ${planted ? 'planted ' : ''}fixture crate in ${b.at}`;
  expect(relative(REPO, b.at).startsWith('..'), `${b.at} is outside the checkout`).toBe(true);
  expect(b.stderr, `${what} is refused for its lock: ${b.stderr.slice(-2000)}`).not.toMatch(STALE);
  expect(b.status, `${what} exits 0: ${b.stderr.slice(-2000)}`).toBe(0);
  expect(b.wasm, `${what} writes one module in target/${TARGET_TRIPLE}/release`).not.toBeNull();
  return b.wasm!;
}

beforeAll(() => { try { logicBin(); } catch { /* the test that needs it reports it */ } }, TIMEOUT);

describe(`${ID} 932's fixture crate builds outside the checkout with --locked, and its suite reaches logic.provenance`, () => {
  it(`${ID} the fixture crate copied outside the checkout, clean and with 932's planted line, builds with ${TOOLCHAIN}'s cargo rustc --locked for ${TARGET_TRIPLE}, with no "cannot update the lock file"`, () => {
    onReferenceMac();
    const clean = built(false);
    const planted = built(true);
    expect(sha256(planted), 'the planted line changes the module').not.toBe(sha256(clean));
  }, TIMEOUT);

  it(`${ID} the runner job scripts/rebuild.mjs builds the fixture at a claim's commit outside the checkout with --locked, and logic.provenance compares it: a module with 932's planted line fails as a hash mismatch against the rebuilt one`, () => {
    onReferenceMac();
    const box = sandbox();
    configureHosts(box, ['macos-arm64']);
    const claim = claimRepo(box);
    const line = lineFor(runJob(box, claim, sourceOf()), MAC);
    expect(String(line.ask ?? ''), `the runner job is refused for the fixture's lock: ${show(line.ask)}`).not.toMatch(STALE);
    expect(line.state, `the runner job built the fixture on this Mac: ${show(line.ask)}`).toBe('built');
    const clean = built(false);
    const planted = built(true);
    expect(line.receipt?.['module'], 'the job rebuilt the module the fixture builds outside the checkout').toBe(sha256(clean));
    const v = provenance(box, pieceOf(planted, sourceOf()), claim);
    expect(v.verdict, `logic.provenance judges the planted module against the job's rebuild: ${show(v.raw)}`).toBe('FAIL');
    expect(v.failures.find((f) => f['rule'] === 'hash_mismatch'), `a hash_mismatch failure: ${show(v.failures as never)}`)
      .toMatchObject({ item: ITEM, named: sha256(planted), rebuilt: sha256(clean) });
  }, TIMEOUT);
});

describe('guard: the checkout still accepts the fixture lock', () => {
  // Other suites' locks may be stale on their own (at f3425feb3: 1858, 1859 and 2700's probes); this guard holds only 932's.
  it('tests/standalone-locks.test.mjs reads every lock and names no lock of 932\'s fixture as stale or unreadable', () => {
    const r = spawnSync(process.execPath, ['--test', join('tests', 'standalone-locks.test.mjs')], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * MIB, timeout: 1_800_000 });
    const out = `${r.stdout ?? ''}${r.stderr ?? ''}`;
    expect(out, `node --test tests/standalone-locks.test.mjs ran its check: ${out.slice(-3000)}`).toContain('every standalone crate under tests/');
    expect(out, `it names 932's fixture lock: ${out.slice(-3000)}`).not.toContain(join('tests', 'acceptance', '932', 'fixture'));
  }, TIMEOUT);
});
