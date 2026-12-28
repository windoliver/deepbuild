import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const HERE = fileURLToPath(new URL('.', import.meta.url));
export const CHANGE = resolve(HERE, '../../..');

export const AC = {
  ac1: '#1858.177e5953',
  ac2: '#1858.241448b0',
  ac3: '#1858.6b0fa843',
  ac4: '#1858.cd209ccf',
  ac5: '#1858.81e727d9',
  ac6: '#1858.f1223a35',
  ac7: '#1858.6e0508d4',
  ac8: '#1858.cadee9b2',
};

const PROBE = join(HERE, 'probe');
const TARGET = 'target/acceptance-1858';
const COPY = `${TARGET}/probe`;
const BINARY = join(CHANGE, TARGET, 'debug', process.platform === 'win32' ? 'acceptance-1858-probe.exe' : 'acceptance-1858-probe');
const tail = (text, n = 3000) => String(text ?? '').slice(-n);

function layProbe() {
  const put = (path, text) => {
    const to = join(CHANGE, COPY, path);
    mkdirSync(dirname(to), { recursive: true });
    if (!existsSync(to) || readFileSync(to, 'utf8') !== text) writeFileSync(to, text);
  };
  const manifest = readFileSync(join(PROBE, 'Cargo.toml'), 'utf8');
  const there = 'path = "../../../../crates/';
  if (!manifest.includes(there)) return `BLOCKED: probe/Cargo.toml no longer names the canvas crates as ${there}`;
  put('Cargo.toml', manifest.replaceAll(there, 'path = "../../../crates/'));
  put('src/main.rs', readFileSync(join(PROBE, 'src/main.rs'), 'utf8'));
  if (!existsSync(join(CHANGE, COPY, 'Cargo.lock'))) put('Cargo.lock', readFileSync(join(PROBE, 'Cargo.lock'), 'utf8'));
  return null;
}

let built = null;
function build() {
  if (built) return built;
  let laid;
  try {
    laid = layProbe();
  } catch (error) {
    laid = `BLOCKED: the probe could not be laid under ${COPY}: ${error.message}`;
  }
  if (laid) return (built = { blocked: laid });
  const env = { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
  const run = (extra) => spawnSync('cargo', ['build', '--quiet', ...extra, '--manifest-path', `${COPY}/Cargo.toml`, '--target-dir', TARGET],
    { cwd: CHANGE, encoding: 'utf8', timeout: 3_000_000, maxBuffer: 1 << 26, env });
  let r = run(['--locked']);
  if (r.status !== 0 && !r.error) r = run(['--offline']);
  if (r.status !== 0 && !r.error) r = run([]);
  if (r.error) return (built = { blocked: `BLOCKED: cargo did not run: ${r.error.message}` });
  if (r.status !== 0) return (built = { blocked: `BLOCKED: the probe does not build against this checkout's canvas crates (exit ${r.status}):\n${tail(r.stderr)}` });
  if (!existsSync(BINARY)) return (built = { blocked: `BLOCKED: the build left no ${TARGET}/debug/acceptance-1858-probe` });
  return (built = { binary: BINARY });
}

export function probeText(mode, text) {
  const made = build();
  if (made.blocked) assert.fail(made.blocked);
  const r = spawnSync(made.binary, [mode], { cwd: CHANGE, input: text, encoding: 'utf8', timeout: 1_200_000, maxBuffer: 1 << 28 });
  if (r.error) assert.fail(`BLOCKED: the probe's ${mode} did not run: ${r.error.message}`);
  if (r.status !== 0) assert.fail(`BLOCKED: the probe's ${mode} exited ${r.status}:\n${tail(r.stderr)}`);
  const line = r.stdout.trim().split('\n').pop();
  let report;
  try {
    report = JSON.parse(line);
  } catch {
    assert.fail(`BLOCKED: the probe's ${mode} printed no JSON line: ${tail(r.stdout)}`);
  }
  if (report.blocked) assert.fail(`BLOCKED: the probe's ${mode}: ${report.blocked}`);
  return report;
}

export const probe = (mode, input) => probeText(mode, JSON.stringify(input));

export const checkCore = (docs) => probe('core', { docs }).results;
export const checkWithModules = (docs) => probe('modules', { docs }).results;

export function envelope(id, extra = {}) {
  return {
    format: 1,
    id,
    profile: 'figure',
    title: 'A closed envelope',
    description: 'A document whose envelope members are checked as closed objects.',
    size: [640, 360],
    layers: { main: { writer: 'agent-a', title: 'Main', order: 'a1' } },
    items: {},
    ...extra,
  };
}

export const shown = (value) => JSON.stringify(value);

export function issuesAt(result, path) {
  return result.issues.filter((i) => i.path === path);
}

export function refusedAt(result, path, code) {
  const at = issuesAt(result, path);
  const hit = at.find((i) => i.severity === 'error' && (code === undefined || i.code === code));
  return { at, hit };
}

export function fnv1a(text) {
  let h = 0xcbf29ce484222325n;
  for (const b of Buffer.from(text, 'utf8')) h = BigInt.asUintN(64, (h ^ BigInt(b)) * 0x100000001b3n);
  return h;
}

export function withSeedText(doc, seed) {
  const marker = '"__SEED_1858__"';
  return JSON.stringify({ ...doc, seed: '__SEED_1858__' }).replace(marker, seed.toString());
}

const DOC_DIRS = /(^|\/)(fixtures|examples|gallery)\//;
const SHIPPED_ROOTS = ['packs/', 'crates/', 'packages/', 'benchmarks/canvas/'];

function isDocument(v) {
  return v && typeof v === 'object' && !Array.isArray(v) && v.format === 1 && typeof v.profile === 'string'
    && v.items && typeof v.items === 'object' && !Array.isArray(v.items);
}

function documentsIn(value, at, out) {
  if (Array.isArray(value)) value.forEach((v, i) => documentsIn(v, `${at}/${i}`, out));
  else if (value && typeof value === 'object') {
    if (isDocument(value) && ['budget', 'transport', 'seed'].some((k) => k in value)) out.push({ at: at || '/', doc: value });
    for (const [k, v] of Object.entries(value)) documentsIn(v, `${at}/${k}`, out);
  }
}

export function shippedDocuments() {
  const files = execFileSync('git', ['ls-files', '-z', '--', '*.json'], { cwd: CHANGE, encoding: 'utf8', maxBuffer: 1 << 28 })
    .split('\0').filter(Boolean)
    .filter((f) => SHIPPED_ROOTS.some((r) => f.startsWith(r)))
    .filter((f) => f.startsWith('benchmarks/canvas/') || DOC_DIRS.test(f))
    .filter((f) => !f.split('/').includes('twins') && !f.includes('/kit-corpus/'));
  const out = [];
  for (const file of files) {
    let parsed;
    try {
      parsed = JSON.parse(readFileSync(join(CHANGE, file), 'utf8'));
    } catch {
      continue;
    }
    const found = [];
    documentsIn(parsed, '', found);
    for (const f of found) out.push({ file, ...f });
  }
  return out;
}

export function closedKeyIssues(result) {
  return result.issues.filter((i) => i.path === 'seed' || i.path === 'budget' || i.path === 'transport'
    || i.path.startsWith('budget/') || i.path.startsWith('transport/'));
}
