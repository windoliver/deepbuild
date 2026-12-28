import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, delimiter, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { deflateSync } from 'node:zlib';

export const ROOT = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
const SUITE = 'tests/acceptance/1995';
const MINUTE = 60_000;
export const TEST_MS = 90 * MINUTE;
export const STATES = ['kept', 'dropped', 'refused'];

export function blocked(why) {
  throw new Error(`BLOCKED: ${why}`);
}

export function inconclusive(why) {
  throw new Error(`INCONCLUSIVE: ${why}`);
}

export const brief = (value, most = 900) => {
  const text = typeof value === 'string' ? value : JSON.stringify(value) ?? 'undefined';
  return text.length > most ? `${text.slice(0, most)}…` : text;
};
const tail = (text, most = 4000) => String(text ?? '').trim().slice(-most);
export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

export function none(problems, what) {
  assert.ok(problems.length === 0, `${what}:\n  ${problems.slice(0, 30).join('\n  ')}`);
}

export function judgePasses(problems, planted) {
  if (problems.length) blocked(`this test's judge fails ${planted}, an answer it must pass:\n  ${problems.join('\n  ')}`);
}

export function judgeFails(problems, named, planted) {
  if (!problems.length) blocked(`this test's judge passes ${planted}, an answer it must fail, so it can't judge the program`);
  if (!problems.some((problem) => problem.includes(named))) blocked(`this test's judge fails ${planted} without saying "${named}":\n  ${problems.join('\n  ')}`);
}

const folders = [];
const built = new Map();

export function folder() {
  const made = mkdtempSync(join(tmpdir(), 'deep-1995-'));
  folders.push(made);
  return made;
}

export function tidy() {
  for (const made of folders.splice(0)) rmSync(made, { recursive: true, force: true });
  built.clear();
}

export function written(name, bytes) {
  const file = join(folder(), name);
  writeFileSync(file, bytes);
  return file;
}

function toolEnv() {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  for (const key of Object.keys(env)) if (/^GIT_/.test(key)) delete env[key];
  return {
    ...env,
    PATH: [process.env.PATH ?? '/usr/bin:/bin', join(homedir(), '.cargo/bin')].join(delimiter),
    CARGO_INCREMENTAL: process.env.CARGO_INCREMENTAL ?? '0',
    CARGO_PROFILE_DEV_DEBUG: process.env.CARGO_PROFILE_DEV_DEBUG ?? '0',
    CARGO_TERM_COLOR: 'never',
  };
}

function tool(command, args, minutes, input, crashes = false) {
  const ran = spawnSync(command, args, { cwd: ROOT, env: toolEnv(), input, encoding: 'utf8', maxBuffer: 1 << 30, timeout: minutes * MINUTE, killSignal: 'SIGKILL' });
  if (ran.error?.code === 'ETIMEDOUT') inconclusive(`${basename(command)} ${args[0]} was stopped after ${minutes} minutes`);
  if (ran.error) inconclusive(`${basename(command)} did not run: ${ran.error.message}`);
  if (ran.signal && !crashes) inconclusive(`${basename(command)} ${args[0]} was stopped by ${ran.signal}`);
  return ran;
}

const TARGET = () => process.env.CARGO_TARGET_DIR ?? join(ROOT, 'target');

function binary(name, args) {
  if (built.has(name)) return built.get(name);
  const cargo = tool('cargo', args, 90);
  if (cargo.status !== 0) blocked(`cargo ${args.join(' ')} failed, so ${name} never ran:\n${tail(cargo.stderr)}`);
  const made = join(TARGET(), 'debug', name);
  if (!existsSync(made)) blocked(`cargo ${args.join(' ')} left no ${name} in its target folder`);
  const executable = join(folder(), name);
  copyFileSync(made, executable);
  built.set(name, executable);
  return executable;
}

export const gpuBinary = () => binary('deep-gpu', ['build', '--locked', '--bin', 'deep-gpu']);
export const showBinary = () => binary('deep-show', ['build', '--locked', '--bin', 'deep-show', '--no-default-features', '--features', 'full']);

function reader(source, pkg, crate) {
  const key = `reader:${source}`;
  if (built.has(key)) return built.get(key);
  const path = join(ROOT, SUITE, source);
  if (!existsSync(path)) blocked(`${SUITE}/${source} is not there`);
  const args = ['build', '--locked', '-p', pkg, '--message-format=json'];
  const cargo = tool('cargo', args, 90);
  if (cargo.status !== 0) blocked(`cargo ${args.join(' ')} failed, so ${source} was not built:\n${tail(cargo.stderr)}`);
  let library;
  for (const line of cargo.stdout.split('\n')) {
    if (!line.startsWith('{')) continue;
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      continue;
    }
    if (message.reason !== 'compiler-artifact' || !message.target?.kind?.some((kind) => kind === 'lib' || kind === 'rlib')) continue;
    if (!String(message.manifest_path).split('\\').join('/').endsWith(`/crates/${pkg}/Cargo.toml`)) continue;
    const beside = message.filenames?.find((file) => file.endsWith('.rmeta'))?.replace(/\.rmeta$/, '.rlib');
    library = beside && existsSync(beside) ? beside : message.filenames?.find((file) => file.endsWith('.rlib'));
  }
  if (!library) blocked(`cargo build named no library file for ${pkg}, so ${source} was not built`);
  const executable = join(folder(), basename(source, '.rs'));
  const deps = basename(dirname(library)) === 'deps' ? dirname(library) : join(dirname(library), 'deps');
  const rustc = tool(process.env.RUSTC ?? 'rustc', [
    '--edition', '2021', '--crate-name', `acceptance_1995_${basename(source, '.rs').replace(/-/g, '_')}`, '-C', 'debuginfo=0', '-o', executable,
    '-L', `dependency=${deps}`, '--extern', `${crate}=${library}`, path,
  ], 30);
  if (rustc.status !== 0 || !existsSync(executable)) blocked(`${SUITE}/${source} doesn't build against the library of ${pkg} (README: The surface under test):\n${tail(rustc.stderr)}`);
  built.set(key, executable);
  return executable;
}

function readerAnswer(executable, file, who) {
  const ran = spawnSync(executable, [file], { cwd: ROOT, env: { ...process.env, RUST_BACKTRACE: '0' }, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'], timeout: 10 * MINUTE, killSignal: 'SIGKILL' });
  const said = String(ran.stderr ?? '').split('\n').map((line) => line.trim()).filter(Boolean).slice(0, 6).join(' | ');
  if (ran.error?.code === 'ETIMEDOUT') inconclusive(`${who} was stopped after 10 minutes`);
  if (ran.error) blocked(`${who} did not run: ${ran.error.message}`);
  if (ran.status === 64) blocked(`${who} can't read its own arguments: ${said}`);
  assert.ok(ran.signal === null && ran.status === 0, `${who} died (${ran.signal ?? `exit ${ran.status}`}) and gave no answer: ${said}`);
  try {
    return JSON.parse(ran.stdout);
  } catch {
    return blocked(`${who}'s answer is no JSON: ${brief(ran.stdout)}`);
  }
}

export function importedNormals(glb, name) {
  return readerAnswer(reader('reader.rs', 'deep-canvas-scene3d', 'deep_canvas_scene3d'), written(`${name}.glb`, glb), `the import of ${name}.glb`);
}

export function decodedMap(bytes, name) {
  return readerAnswer(reader('maps-reader.rs', 'deep-codecs', 'deep_codecs'), written(name, bytes), `the decoder on ${name}`);
}

function gpuRun(calls) {
  const executable = gpuBinary();
  const out = folder();
  const ran = tool(executable, ['run', '--backend', 'noop'], 30, `${JSON.stringify({ out, calls })}\n`, true);
  const lines = String(ran.stdout ?? '').split('\n').filter((line) => line !== '');
  let answer;
  try {
    answer = JSON.parse(lines[0] ?? '');
  } catch {
    answer = undefined;
  }
  assert.ok(ran.status === 0 && lines.length === 1 && answer?.ok === true && Array.isArray(answer.replies) && answer.replies.length === calls.length,
    `deep-gpu run --backend noop crashed or refused its ${calls.length} calls (${ran.signal ?? `exit ${ran.status}`}): ${brief(ran.stdout)} ${tail(ran.stderr, 1500)}`);
  return answer.replies;
}

export function probeFiles(paths, perCall = 20) {
  const bySha = new Map();
  for (const path of paths) bySha.set(sha256(readFileSync(path)), path);
  const shas = [...bySha.keys()];
  const calls = [];
  for (let at = 0; at < shas.length; at += perCall) calls.push({ call: 'probe', files: Object.fromEntries(shas.slice(at, at + perCall).map((sha) => [sha, bySha.get(sha)])) });
  const replies = calls.length ? gpuRun(calls) : [];
  const entries = new Map();
  const workers = new Set();
  const crashes = [];
  replies.forEach((reply, index) => {
    const asked = Object.keys(calls[index].files);
    if (reply?.code !== undefined || !Array.isArray(reply?.probes)) {
      crashes.push(`probe call ${index} was refused or crashed: ${brief(reply, 400)}`);
      return;
    }
    workers.add(reply.worker?.pid);
    for (const entry of reply.probes) entries.set(entry?.sha256, entry);
    for (const sha of asked) if (!entries.has(sha)) crashes.push(`the probe gave no entry for ${bySha.get(sha)}`);
  });
  if (workers.size > 1) crashes.push(`the decode worker was started ${workers.size} times in one run, so one died`);
  return { entries, bySha, crashes };
}

export function probeOne(glb, name) {
  const file = written(`${name}.glb`, glb);
  const { entries, crashes } = probeFiles([file]);
  none(crashes, `the probe of ${name}.glb crashed`);
  const entry = entries.get(sha256(glb));
  assert.ok(entry && typeof entry === 'object', `the probe gave no entry for ${name}.glb`);
  return entry;
}

export const admitted = (entry) => entry?.code === undefined && Array.isArray(entry?.errors) && entry.errors.length === 0 && typeof entry?.probe?.mesh === 'object';

export function contentsOf(entry, what) {
  assert.ok(Array.isArray(entry?.contents), `${what}: the import receipt has no contents list: ${brief(entry, 600)}`);
  return entry.contents;
}

export function rowProblems(rows, states) {
  return rows.flatMap((row, index) => {
    const ok = row && typeof row === 'object' && typeof row.path === 'string' && typeof row.kind === 'string' && row.kind !== '' && states.includes(row.state) && typeof row.why === 'string';
    return ok ? [] : [`contents row ${index} isn't {path, kind, state: ${states.join(' | ')}, why}: ${brief(row, 200)}`];
  });
}

export function onceProblems(rows, wanted, what) {
  const counted = new Map();
  for (const row of rows) counted.set(row?.path, (counted.get(row?.path) ?? 0) + 1);
  return wanted.flatMap((path) => {
    const n = counted.get(path) ?? 0;
    if (n === 1) return [];
    return [n === 0 ? `${what} ${path} has no row in the receipt's contents` : `${what} ${path} has ${n} rows in the receipt's contents, not one`];
  });
}

export function rowAt(rows, path) {
  return rows.find((row) => row?.path === path);
}

let checks;
async function registered() {
  if (checks) return checks;
  const found = new Map();
  let plugin;
  try {
    plugin = await import(pathToFileURL(join(ROOT, 'packages/jobs/asset-tools/index.ts')).href);
  } catch (error) {
    assert.fail(`packages/jobs/asset-tools/index.ts doesn't load: ${error.message}`);
  }
  const deep = new Proxy({}, {
    get: (_target, name) => {
      if (name === 'then') return undefined;
      if (name === 'registerCheck') return async (check, run) => { found.set(check, run); };
      return async () => undefined;
    },
  });
  await plugin.default(deep);
  checks = found;
  return checks;
}

export async function inventory(glb, receipt) {
  const run = (await registered()).get('asset.inventory');
  assert.ok(typeof run === 'function', 'the asset-tools plug-in registers no check asset.inventory');
  const verdict = await run({
    kind: 'asset.inventory', depth: 'job', oracle: 'code', inputs: [],
    job: { params: {}, inputs: { file: Buffer.from(glb).toString('base64') } },
    outputs: { report: Buffer.from(JSON.stringify(receipt)).toString('base64') },
  });
  const messages = Array.isArray(verdict?.failures) ? verdict.failures.map((f) => String(f?.message ?? '')) : [];
  const readings = verdict?.readings ?? {};
  return { outcome: verdict?.outcome, pointers: readings.pointers, rows: readings.rows, messages, shown: brief({ outcome: verdict?.outcome, readings, messages }, 1500) };
}

const WIDTHS = { 1: 'SCALAR', 2: 'VEC2', 3: 'VEC3', 4: 'VEC4', 16: 'MAT4' };

export class Gltf {
  constructor() {
    this.held = [];
    this.length = 0;
    this.views = [];
    this.accessors = [];
  }

  view(bytes) {
    this.views.push({ buffer: 0, byteOffset: this.length, byteLength: bytes.length });
    const padded = Buffer.alloc(Math.ceil(bytes.length / 4) * 4);
    Buffer.from(bytes).copy(padded);
    this.held.push(padded);
    this.length += padded.length;
    return this.views.length - 1;
  }

  accessor(fields) {
    this.accessors.push(fields);
    return this.accessors.length - 1;
  }

  floats(rows, more = {}) {
    const flat = rows.flat();
    const bytes = Buffer.alloc(flat.length * 4);
    flat.forEach((v, at) => bytes.writeFloatLE(v, at * 4));
    return this.accessor({ bufferView: this.view(bytes), componentType: 5126, count: rows.length, type: WIDTHS[rows[0].length], ...more });
  }

  bounded(rows) {
    const min = rows[0].map((_, axis) => Math.min(...rows.map((row) => Math.fround(row[axis]))));
    const max = rows[0].map((_, axis) => Math.max(...rows.map((row) => Math.fround(row[axis]))));
    return this.floats(rows, { min, max });
  }

  bytes(rows) {
    return this.accessor({ bufferView: this.view(Buffer.from(rows.flat())), componentType: 5121, count: rows.length, type: WIDTHS[rows[0].length] });
  }

  image(bytes, mimeType) {
    return { bufferView: this.view(bytes), mimeType };
  }

  glb(doc) {
    const bin = Buffer.concat(this.held);
    const held = bin.length ? { buffers: [{ byteLength: bin.length }], bufferViews: this.views } : {};
    const read = this.accessors.length ? { accessors: this.accessors } : {};
    const text = Buffer.from(JSON.stringify({ asset: { version: '2.0', generator: 'deepbuild acceptance 1995' }, scene: 0, ...doc, ...held, ...read }), 'utf8');
    const json = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
    const chunk = (kind, body) => {
      const head = Buffer.alloc(8);
      head.writeUInt32LE(body.length, 0);
      head.writeUInt32LE(kind, 4);
      return Buffer.concat([head, body]);
    };
    const chunks = [chunk(0x4e4f534a, json), ...(bin.length ? [chunk(0x004e4942, bin)] : [])];
    const head = Buffer.alloc(12);
    head.write('glTF', 0, 'latin1');
    head.writeUInt32LE(2, 4);
    head.writeUInt32LE(12 + chunks.reduce((sum, part) => sum + part.length, 0), 8);
    return Buffer.concat([head, ...chunks]);
  }
}

export function glbJson(glb) {
  assert.ok(glb.length >= 20 && glb.readUInt32LE(0) === 0x46546c67, 'the file is a binary glTF');
  return JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString('utf8'));
}

const CRC = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(kind, body) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length, 0);
  head.write(kind, 4, 'latin1');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])), 0);
  return Buffer.concat([head, body, crc]);
}

export function png(width, height, depth, color, rows) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = depth;
  ihdr[9] = color;
  const raw = Buffer.concat(rows.map((row) => Buffer.concat([Buffer.from([0]), row])));
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), pngChunk('IHDR', ihdr), pngChunk('IDAT', deflateSync(raw)), pngChunk('IEND', Buffer.alloc(0))]);
}

export function rgbaPng(size, rgba) {
  return png(size, size, 8, 6, Array.from({ length: size }, () => Buffer.from(Array.from({ length: size }, () => rgba).flat())));
}

function uastcSolid(rgba) {
  const block = Buffer.alloc(16);
  let bit = 0;
  const put = (value, bits) => {
    for (let i = 0; i < bits; i++, bit++) if ((value >> i) & 1) block[bit >> 3] |= 1 << (bit & 7);
  };
  put(0x17, 5);
  for (const c of rgba) put(c, 8);
  return block;
}

export function ktx2({ size = 8, layers = 0, faces = 1, depth = 0, vkFormat = 0, rgba = [200, 120, 40, 255] } = {}) {
  const levels = Math.floor(Math.log2(size)) + 1;
  const images = Math.max(1, layers) * faces * Math.max(1, depth);
  const block = vkFormat === 0 ? uastcSolid(rgba) : Buffer.alloc(16);
  const data = [];
  for (let l = 0; l < levels; l++) {
    const s = Math.max(1, size >> l);
    data.push(Buffer.concat(new Array(Math.ceil(s / 4) ** 2 * images).fill(block)));
  }
  const dfd = Buffer.alloc(44);
  dfd.writeUInt32LE(44, 0);
  dfd.writeUInt16LE(2, 8);
  dfd.writeUInt16LE(40, 10);
  dfd[12] = vkFormat === 0 ? 166 : 134;
  dfd[13] = 1;
  dfd[14] = 2;
  dfd[16] = 3;
  dfd[17] = 3;
  dfd[20] = 16;
  dfd[30] = 127;
  dfd[31] = vkFormat === 0 ? 3 : 0;
  dfd.writeUInt32LE(0xffffffff, 40);
  const dfdAt = 80 + 24 * levels;
  let at = Math.ceil((dfdAt + dfd.length) / 16) * 16;
  const offsets = new Array(levels);
  for (let l = levels - 1; l >= 0; l--) {
    offsets[l] = at;
    at = Math.ceil((at + data[l].length) / 16) * 16;
  }
  const out = Buffer.alloc(at);
  Buffer.from([0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a]).copy(out, 0);
  [vkFormat, 1, size, size, depth, layers, faces, levels, 0].forEach((v, i) => out.writeUInt32LE(v, 12 + 4 * i));
  out.writeUInt32LE(dfdAt, 48);
  out.writeUInt32LE(dfd.length, 52);
  for (let l = 0; l < levels; l++) {
    out.writeBigUInt64LE(BigInt(offsets[l]), 80 + 24 * l);
    out.writeBigUInt64LE(BigInt(data[l].length), 88 + 24 * l);
    out.writeBigUInt64LE(BigInt(data[l].length), 96 + 24 * l);
    data[l].copy(out, offsets[l]);
  }
  dfd.copy(out, dfdAt);
  return out;
}

export function names(text, field, value) {
  return new RegExp(`\\b${field}\\b[^A-Za-z0-9]{0,3}(?:(?:is|of|=|at|was)[^A-Za-z0-9]{0,3})?${value}(?![0-9])`).test(text);
}

export const EVIDENCE_LAYOUT = (root, bytes) => {
  const sha = sha256(bytes);
  mkdirSync(join(root, sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(root, sha.slice(0, 2), sha.slice(2)), bytes);
  return sha;
};

export const DOC = '01JB1995D00000000000000001';
const PROCESSES = [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 }];

export function showRun(evidence, calls) {
  const scenario = {
    evidence, sessions: {}, processes: PROCESSES, panels: { main: { rect: [0, 0, 1920, 1080] } }, docs: { [DOC]: { panel: 'main' } },
    calls,
  };
  const ran = tool(showBinary(), ['run'], 30, `${JSON.stringify(scenario)}\n`, true);
  const lines = String(ran.stdout ?? '').split('\n').filter((line) => line !== '');
  let answer;
  try {
    answer = JSON.parse(lines[0] ?? '');
  } catch {
    answer = undefined;
  }
  assert.ok(ran.status === 0 && lines.length === 1 && answer?.ok === true && Array.isArray(answer.replies) && answer.replies.length === calls.length,
    `deep-show run crashed or refused its ${calls.length} calls (${ran.signal ?? `exit ${ran.status}`}): ${brief(ran.stdout, 1500)} ${tail(ran.stderr, 1500)}`);
  return answer.replies;
}

export const PEER = { pid: 3002, start: 3_000 };
