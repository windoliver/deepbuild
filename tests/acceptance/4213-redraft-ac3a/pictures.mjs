import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { accessSync, constants, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync, chmodSync } from 'node:fs';
import { loadavg } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
export const BASE = '83767385a3ea4a6855901092470f77b7517cccaf';
export const RECORD = join(HERE, 'base-pictures.json');
const NODE = process.execPath;
const TAP = join(HERE, 'tap.mjs');
const HUB_DIST = join(REPO, 'packages', 'hub', 'dist');
const TAPPED_CORE = join(HUB_DIST, 'deep-show');
const RUN_3222_MS = 25 * 60_000;
export const TEST_MS = 50 * 60_000;
export const RECORDING = process.env.DEEP_4213_RECORD_BASE === '1';

const blocked = (text) => Error(`BLOCKED: ${text}`);
export const inconclusive = (text) => Error(`INCONCLUSIVE: ${text}`);

function coreBinary() {
  const supplied = process.env.DEEP_BIN_DIR;
  const core = join(supplied === undefined ? join(REPO, 'target', 'debug') : resolve(supplied), 'deep-show');
  try { accessSync(core, constants.X_OK); } catch { throw blocked(`${core.replace(process.env.HOME ?? '\0', '~')} is missing or not executable: build deep-show (scripts/lease cargo build --locked --bin deep-show) or give its folder as DEEP_BIN_DIR`); }
  return core;
}

const sha256Of = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');

function wrapperText(core, logDir) {
  const quoted = (s) => `'${s.replaceAll("'", "'\\''")}'`;
  return `#!/bin/sh\nexec ${quoted(NODE)} ${quoted(TAP)} ${quoted(core)} ${quoted(logDir)} "$@"\n`;
}

function installTap(core, logDir) {
  if (!existsSync(join(HUB_DIST, 'canvas.js'))) throw blocked('packages/hub/dist/canvas.js is missing: run npm run build --workspaces first');
  if (existsSync(TAPPED_CORE)) throw blocked('packages/hub/dist/deep-show already exists; the hub would run it as its canvas core, and this test will not overwrite it');
  mkdirSync(logDir, { recursive: true });
  const text = wrapperText(core, logDir);
  writeFileSync(TAPPED_CORE, text);
  chmodSync(TAPPED_CORE, 0o755);
  const remove = () => {
    try { if (readFileSync(TAPPED_CORE, 'utf8') === text) rmSync(TAPPED_CORE); } catch { }
  };
  process.once('exit', remove);
  return remove;
}

function childEnv() {
  const env = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (key.startsWith('VITEST') || key.startsWith('DEEP_') || ['TEST', 'NODE_ENV', 'NODE_OPTIONS', 'NODE_TEST_CONTEXT'].includes(key)) continue;
    env[key] = value;
  }
  env.NO_COLOR = '1';
  return env;
}

function runToEnd(command, args, timeoutMs, label) {
  return new Promise((done) => {
    const child = spawn(command, args, { cwd: REPO, env: childEnv(), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
    let tail = '';
    const keep = (d) => { tail = (tail + d).slice(-6000); };
    child.stdout.setEncoding('utf8').on('data', keep);
    child.stderr.setEncoding('utf8').on('data', keep);
    let late = false;
    // deadline: bounds the wait for the suite's process to close; a run past it is stopped and reads INCONCLUSIVE
    const timer = setTimeout(() => { late = true; try { process.kill(-child.pid, 'SIGKILL'); } catch { } }, timeoutMs);
    child.on('error', (error) => { clearTimeout(timer); done({ code: null, late, tail: `${label}: ${error.message}` }); });
    child.on('close', (code) => { clearTimeout(timer); done({ code, late, tail }); });
  });
}

export async function play3222(tmp) {
  const home = join(tmp, 'h');
  const out = join(tmp, 'harness-16.json');
  const ran = await runToEnd(NODE, ['docs/spikes/3222/harness.mjs', '--sessions', '16', '--home', home, '--out', out], RUN_3222_MS, "#3222's harness");
  if (ran.late) throw inconclusive(`#3222's 16-session script ran past ${RUN_3222_MS / 60_000} minutes and was stopped: ${ran.tail.slice(-1500)}`);
  if (ran.code !== 0 || !existsSync(out)) throw blocked(`#3222's 16-session script exited ${ran.code}: ${ran.tail.slice(-1500)}`);
  return ran;
}

export async function presentedOver(playSuite) {
  const core = coreBinary();
  const tmp = realpathSync(mkdtempSync('/tmp/dh4213p-'));
  const logDir = join(tmp, 'presented');
  const remove = installTap(core, logDir);
  try {
    const ran = await playSuite(tmp);
    const streams = readdirSync(logDir).sort().map((file) =>
      readFileSync(join(logDir, file), 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line)));
    return { core, ran, streams, load: loadavg() };
  } finally {
    remove();
    rmSync(tmp, { recursive: true, force: true });
  }
}

const revisionOf = (doc, docHash, rect, scale) => [doc, docHash, JSON.stringify(rect ?? null), String(scale)].join('\t');
const keyOf = (doc, layer, docHash, rect, scale) => [doc, layer, docHash, JSON.stringify(rect ?? null), String(scale)].join('\t');

export function writerLayerPictures(streams) {
  const entries = [];
  const revisions = new Set();
  for (const answers of streams) {
    const last = new Map();
    for (const presented of answers) {
      revisions.add(revisionOf(presented.doc, presented.hash, presented.rect, presented.scale));
      for (const layer of presented.layers) {
        const own = layer.doc === presented.doc;
        const docHash = own ? presented.hash : last.get(layer.doc) ?? 'unpresented';
        entries.push({
          key: keyOf(layer.doc, layer.layer, docHash, presented.rect, presented.scale),
          revision: revisionOf(layer.doc, docHash, presented.rect, presented.scale),
          doc: layer.doc, layer: layer.layer, docHash, picture: layer.picture, own,
          answer: { doc: presented.doc, rev: presented.rev },
        });
      }
      last.set(presented.doc, presented.hash);
    }
  }
  return { entries, revisions };
}

function recordOf(entries) {
  const pictures = {};
  const own = new Set();
  for (const e of entries) {
    const seen = (pictures[e.key] ??= []);
    if (!seen.includes(e.picture)) seen.push(e.picture);
    if (e.own) own.add(e.key);
  }
  return { pictures, own: [...own].sort() };
}

export function againstBase(base, observed) {
  const mismatches = [];
  const uncovered = [];
  const seen = new Set();
  for (const e of observed.entries) {
    seen.add(e.key);
    const kept = base.pictures[e.key];
    if (kept === undefined) uncovered.push(e);
    else if (!kept.includes(e.picture)) mismatches.push({ ...e, base: kept });
  }
  const dropped = [];
  const unreached = [];
  for (const key of base.own) {
    if (seen.has(key)) continue;
    const [doc, layer, docHash, rect, scale] = key.split('\t');
    const missing = { doc, layer, docHash, rect, scale };
    if (observed.revisions.has([doc, docHash, rect, scale].join('\t'))) dropped.push(missing);
    else unreached.push(missing);
  }
  return { mismatches, uncovered, dropped, unreached };
}

export function readRecord(suite) {
  if (!existsSync(RECORD)) throw blocked(`${RECORD.slice(REPO.length + 1)} is not recorded yet: run record-base-pictures.mjs with DEEP_BIN_DIR naming a build of deep-show at the merge base ${BASE.slice(0, 9)}`);
  const record = JSON.parse(readFileSync(RECORD, 'utf8'));
  if (record.base !== BASE) throw blocked(`the record was made at ${record.base}, not at the merge base ${BASE}`);
  if (record.platform !== process.platform || record.arch !== process.arch) {
    throw inconclusive(`the record was made on ${record.platform}/${record.arch} and this run is on ${process.platform}/${process.arch}; pictures are compared on the platform they were recorded on`);
  }
  const kept = record.suites?.[suite];
  if (!kept || !kept.own?.length) throw blocked(`the record holds no presented writer layer for #${suite}`);
  return kept;
}

export function recordSuite(suite, { core, ran, streams, load }, entries) {
  if (ran.late) throw inconclusive(`#${suite} ran past its time and was stopped; nothing recorded: ${ran.tail.slice(-1500)}`);
  if (!entries.length) throw blocked(`#${suite}: no answer of deep-show canvas carried a presented writer layer; nothing recorded: ${ran.tail.slice(-1500)}`);
  const fresh = { base: BASE, platform: process.platform, arch: process.arch, made: new Date().toISOString(), suites: {} };
  const kept = existsSync(RECORD) ? JSON.parse(readFileSync(RECORD, 'utf8')) : fresh;
  const record = kept.base === BASE && kept.platform === process.platform && kept.arch === process.arch ? kept : fresh;
  record.suites[suite] = { core_sha256: sha256Of(core), failed: ran.code, errors: ran.tail.slice(-6000).replaceAll(process.env.HOME || '\0', '~'), load, answers: streams.reduce((n, s) => n + s.length, 0), ...recordOf(entries) };
  writeFileSync(RECORD, `${JSON.stringify(record, null, 1)}\n`);
}
