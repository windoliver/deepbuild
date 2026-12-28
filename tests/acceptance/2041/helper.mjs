import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = resolve(HERE, '..', '..', '..');
export const FILE_MS = 60 * 60_000;

export const BARE = 'test-bare';
export const BARE_REGISTRY = 'test.bare@1';
export const KNOB = 'knob';
export const TILE = 'test.bare.tile@1';
export const RECT = 'test.rounded_rect@1';
export const SQUARE = 'test.rounded_square@1';
export const OVER = 'test.long.over@1';
export const FITS = 'test.long.fits@1';
export const TEXT_LINE = 'shaped text in a box';

const made = [];
process.on('exit', () => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

export function tempDir(tag) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), `deep-2041-${tag}-`)));
  made.push(dir);
  return dir;
}

export const brief = (v, n = 600) => (JSON.stringify(v) ?? String(v)).slice(0, n);

export function buildShow(feature) {
  const features = `core,${feature}`;
  const run = spawnSync('cargo', ['build', '--locked', '--bin', 'deep-show', '--no-default-features', '--features', features], { cwd: REPO, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (run.error || run.status !== 0) {
    const said = run.error?.message ?? run.stderr.split('\n').filter((l) => !/^\s*(Compiling|Blocking|Finished|Locking|Updating|Download)/.test(l)).join('\n').slice(-3000);
    throw Error(`BLOCKED: cargo build --locked --bin deep-show --no-default-features --features ${features} failed: ${said}`);
  }
  const target = process.env.CARGO_TARGET_DIR ? resolve(REPO, process.env.CARGO_TARGET_DIR) : join(REPO, 'target');
  const bin = join(tempDir(feature), 'deep-show');
  copyFileSync(join(target, 'debug', 'deep-show'), bin);
  chmodSync(bin, 0o755);
  return bin;
}

function startShow(bin, args, input = '') {
  const run = spawnSync(bin, args, { cwd: REPO, input, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 600_000, killSignal: 'SIGKILL' });
  if (run.error) throw Error(`deep-show ${args.join(' ')}: ${run.error.message}`);
  const lines = run.stdout.split('\n').filter((l) => l !== '');
  let first;
  try { first = JSON.parse(lines[0] ?? 'null'); } catch { first = null; }
  if (run.status !== 0 || first?.ok !== true) throw Error(`deep-show ${args.join(' ')} exits ${run.status}: ${run.stdout.slice(0, 1500)} ${run.stderr.slice(-1500)}`);
  return first;
}

function kindsCall(bin, call, planted) {
  const scenario = { evidence: tempDir('evidence'), calls: [{ call: 'deep_kinds', ...call }] };
  const out = startShow(bin, ['run', ...(planted ? ['--planted', planted] : [])], `${JSON.stringify(scenario)}\n`);
  const reply = out.replies?.[0];
  if (!reply || reply.error) throw Error(`deep_kinds ${brief(call)} is refused: ${brief(out, 1500)}`);
  return reply;
}

export function listed(bin, registry, planted) {
  const entries = [];
  let cursor;
  for (let page = 0; page < 200; page++) {
    const reply = kindsCall(bin, { op: 'list', registry, ...(cursor ? { cursor } : {}) }, planted);
    for (const row of reply.registries ?? []) if (row.name === registry) entries.push(...(row.entries ?? []));
    cursor = reply.next;
    if (cursor === undefined || cursor === null) return entries;
  }
  throw Error(`deep_kinds list of ${registry} runs past 200 pages`);
}

export function entryNamed(entries, name) {
  const found = entries.filter((e) => e.name === name);
  if (found.length !== 1) throw Error(`the list holds ${found.length} entries named ${name}; it holds ${entries.map((e) => e.name).join(', ') || 'none'}`);
  return found[0];
}

export function sheetText(bin) {
  let text = '';
  let offset = 0;
  for (let page = 0; page < 200; page++) {
    const reply = kindsCall(bin, { op: 'sheet', offset });
    text += reply.text ?? '';
    if (typeof reply.next !== 'number') return text;
    offset = reply.next;
  }
  throw Error('the sheet runs past 200 pages');
}

export function dumped(bin, planted) {
  const dir = tempDir('dump');
  const line = startShow(bin, ['kinds', '--dump', dir, ...(planted ? ['--planted', planted] : [])]);
  return { path: line.path, dump: JSON.parse(readFileSync(line.path, 'utf8')) };
}

export const described = (e) => typeof e.description === 'string';
export const registryNamed = (dump, name) => (dump.registries ?? []).find((r) => r.name === name);

export function missingCounts(dump) {
  return Object.fromEntries((dump.registries ?? []).map((r) => [r.name, (r.entries ?? []).filter((e) => !described(e)).length]));
}

export function writeCounts(counts) {
  const path = join(tempDir('counts'), 'counts.json');
  writeFileSync(path, `${JSON.stringify(counts, null, 2)}\n`);
  return path;
}

export function lane(dumpPath, countsPath, planted) {
  const args = ['scripts/canvas-closures.mjs', 'descriptions', '--listing', dumpPath, '--counts', countsPath, ...(planted ? ['--planted', planted] : [])];
  const run = spawnSync(process.execPath, args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 600_000, killSignal: 'SIGKILL' });
  const fails = run.stdout.split('\n').filter((l) => l.startsWith('FAIL descriptions:'));
  return { status: run.status, fails, said: `exit ${run.status}: ${run.stdout.slice(0, 2000)}${run.stderr.slice(-1000)}` };
}

export function laneOnExactCounts(bin) {
  const { path, dump } = dumped(bin);
  return lane(path, writeCounts(missingCounts(dump)));
}

export const naming = (fails, ...names) => fails.filter((l) => names.every((n) => l.includes(n)));
