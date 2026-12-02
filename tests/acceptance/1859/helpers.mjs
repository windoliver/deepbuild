import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const HERE = fileURLToPath(new URL('.', import.meta.url));
export const CHANGE = resolve(HERE, '../../..');

// AC2 (assemblies) is obsolete by the user's ruling and has no tag here (README.md).
export const AC = {
  ac1: '#1859.80262624',
  ac3: '#1859.76255b25',
  ac4: '#1859.ceb8188c',
};

const PROBE = join(HERE, 'probe');
const TARGET = 'target/acceptance-1859';
const COPY = `${TARGET}/probe`;
const BINARY = join(CHANGE, TARGET, 'debug', process.platform === 'win32' ? 'acceptance-1859-probe.exe' : 'acceptance-1859-probe');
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
  if (!existsSync(BINARY)) return (built = { blocked: `BLOCKED: the build left no ${TARGET}/debug/acceptance-1859-probe` });
  return (built = { binary: BINARY });
}

export function probe(mode, input = null) {
  const made = build();
  if (made.blocked) assert.fail(made.blocked);
  const r = spawnSync(made.binary, [mode], { cwd: CHANGE, input: input === null ? '' : JSON.stringify(input), encoding: 'utf8', timeout: 1_200_000, maxBuffer: 1 << 28 });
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

/** `deep_canvas::document::check_in` in the build sealed with the vector module, one result per document. */
export const check = (docs) => probe('check', { docs }).results;

export const shown = (value) => JSON.stringify(value);

/** A figure with one vector@1 item `id`, its params beside the design's required fields. */
export function vectorDoc(docId, id, params = {}, extra = {}) {
  return {
    format: 1,
    id: docId,
    profile: 'figure',
    title: 'A vector',
    description: 'One vector item, its colors mapped to roles.',
    size: [320, 140],
    layers: { main: { writer: 'agent-a', title: 'Main', order: 'a1' } },
    requires: { modules: { vector: '^1' } },
    items: {
      [id]: {
        id, kind: 'vector@1', name: id, layer: 'main', order: 'a0',
        params: { src: '0'.repeat(64), size: [300, 100], colors: { currentColor: 'ink' }, alt: 'a mark', ...params },
      },
    },
    ...extra,
  };
}

export function refusedAt(result, path, code) {
  const at = result.issues.filter((i) => i.path === path);
  const hit = at.find((i) => i.severity === 'error' && i.code === code);
  return { at, hit };
}

// AC4's scan: every tracked document in a fixtures, examples or gallery folder, or under benchmarks/canvas/; the
// sealed build's own fixtures come from the probe. Planted wrong documents (twins/ folders), kit cases
// (crates/deep-show/kit-corpus/), node_modules, archived reports/ and docs/ copies, and this suite are left out.
const DOC_DIRS = /(^|\/)(fixtures|examples|gallery)\//;

function isDocument(v) {
  return v && typeof v === 'object' && !Array.isArray(v) && v.format === 1 && typeof v.profile === 'string'
    && v.items && typeof v.items === 'object' && !Array.isArray(v.items);
}

function documentsIn(value, at, out) {
  if (Array.isArray(value)) value.forEach((v, i) => documentsIn(v, `${at}/${i}`, out));
  else if (value && typeof value === 'object') {
    if (isDocument(value)) out.push({ at: at || '/', doc: value });
    for (const [k, v] of Object.entries(value)) documentsIn(v, `${at}/${k}`, out);
  }
}

export const hasVector = (doc) => Object.values(doc.items).some((i) => i && i.kind === 'vector@1');

export function trackedDocuments() {
  const files = execFileSync('git', ['ls-files', '-z', '--', '*.json'], { cwd: CHANGE, encoding: 'utf8', maxBuffer: 1 << 28 })
    .split('\0').filter(Boolean)
    .filter((f) => f.startsWith('benchmarks/canvas/') || DOC_DIRS.test(f))
    .filter((f) => !f.startsWith('reports/') && !f.startsWith('docs/'))
    .filter((f) => !f.split('/').includes('twins') && !f.split('/').includes('node_modules'))
    .filter((f) => !f.includes('/kit-corpus/') && !f.startsWith('tests/acceptance/1859/'));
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
    for (const f of found) out.push({ key: `${file}${f.at === '/' ? '' : `#${f.at}`}`, doc: f.doc });
  }
  return out;
}

/** The sealed build's own fixtures, each checked in that build. */
export const builtFixtures = () => probe('fixtures').fixtures.map((f) => ({ key: `fixture:${f.module}/${f.name}`, ...f }));

export const clean = (result) => result.ok === true && result.issues.length === 0;
