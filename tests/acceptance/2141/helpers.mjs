import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const PROBE = join(REPO, 'tests', 'acceptance', '2141', 'probe');
const WORK = join(process.env.CARGO_TARGET_DIR || join(REPO, 'target'), 'acceptance-2141');
export const STRUCTURAL_TEST = 'scan_compact_sort_match_the_cpu';

function childEnv(extra = {}) {
  const { GIT_DIR, GIT_WORK_TREE, ...rest } = process.env;
  return { ...rest, CARGO_INCREMENTAL: rest.CARGO_INCREMENTAL ?? '0', CARGO_PROFILE_DEV_DEBUG: '0', ...extra };
}

const tail = (text, n = 3000) => String(text ?? '').split('\n').filter((line) => !/Blocking waiting/.test(line)).join('\n').slice(-n);

export function buildProbe() {
  const copy = join(WORK, 'probe');
  mkdirSync(join(copy, 'src'), { recursive: true });
  const manifest = readFileSync(join(PROBE, 'Cargo.toml'), 'utf8').replaceAll('path = "../../../../crates/', `path = "${join(REPO, 'crates')}/`);
  writeFileSync(join(copy, 'Cargo.toml'), manifest);
  copyFileSync(join(PROBE, 'src', 'main.rs'), join(copy, 'src', 'main.rs'));
  copyFileSync(join(REPO, 'Cargo.lock'), join(copy, 'Cargo.lock'));
  const args = ['build', '--quiet', '--manifest-path', join(copy, 'Cargo.toml'), '--target-dir', join(WORK, 'build')];
  const r = spawnSync('cargo', args, { cwd: REPO, env: childEnv(), encoding: 'utf8', maxBuffer: 1 << 26 });
  if (r.error) return { refused: `BLOCKED: cargo ${args.join(' ')} did not run: ${r.error.message}` };
  if (r.status !== 0) return { refused: `BLOCKED: the probe does not build against this checkout (cargo exited ${r.status}):\n${tail(r.stderr)}` };
  return { binary: join(WORK, 'build', 'debug', 'acceptance-2141-probe') };
}

export function askProbe(binary, args, env = {}) {
  const r = spawnSync(binary, args, { env: childEnv(env), encoding: 'utf8', maxBuffer: 1 << 26 });
  const line = String(r.stdout ?? '').trim().split('\n').at(-1);
  let answer = null;
  try { answer = JSON.parse(line); } catch {}
  return { status: r.status, signal: r.signal, answer, stderr: tail(r.stderr) };
}

export function envWithNoGpuDriver() {
  const none = join(mkdtempSync(join(tmpdir(), 'no-gpu-2141-')), 'no-driver.json');
  return { VK_DRIVER_FILES: none, VK_ICD_FILENAMES: none, VK_ADD_DRIVER_FILES: '', VK_LOADER_DRIVERS_SELECT: 'no-driver-2141' };
}

export function runStructuralTest(env) {
  const args = ['test', '-p', 'deep-gpu', '--lib', '--', STRUCTURAL_TEST];
  const r = spawnSync('cargo', args, { cwd: REPO, env: childEnv(env), encoding: 'utf8', maxBuffer: 1 << 26 });
  return { status: r.status, error: r.error?.message, stdout: String(r.stdout ?? ''), stderr: tail(r.stderr) };
}

export function structuralOutcome(stdout) {
  const line = stdout.split('\n').find((l) => l.startsWith('test ') && l.includes(`::${STRUCTURAL_TEST} ... `));
  if (!line) return { outcome: 'unreported', line: null };
  const said = line.split(' ... ').at(-1).trim();
  return { outcome: said.startsWith('ignored') ? 'ignored' : said === 'FAILED' ? 'failed' : said === 'ok' ? 'ok' : said, line };
}

export function structuralVerdict(outcome) {
  return outcome === 'failed' || outcome === 'ignored';
}

export const MULTIBYTE_HASH = `€${'a'.repeat(61)}`;

export function tableDocumentWithHash(hash) {
  return {
    format: 1,
    assets: { t: { kind: 'table', sha256: hash } },
    items: { m: { kind: 'marks@1', params: { columns: { x: { from: 't', column: 'v' } } } } },
  };
}

export function writeTableCase(hash) {
  const dir = mkdtempSync(join(tmpdir(), 'table-hash-2141-'));
  const doc = join(dir, 'doc.json');
  const evidence = join(dir, 'evidence');
  mkdirSync(join(evidence, 'tables'), { recursive: true });
  writeFileSync(doc, JSON.stringify(tableDocumentWithHash(hash)));
  return { doc, evidence };
}

export function tableVerdict(run) {
  return run.status === 0 && run.answer?.refused?.code === 'asset_missing' && String(run.answer.refused.path).includes('items/m/params/columns/x');
}

export function atlasVerdict(answer) {
  return Boolean(answer?.with && answer?.without && answer.coords?.length > 0 && answer.with.w !== answer.without.w);
}
