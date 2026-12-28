import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync, inflateSync } from 'node:zlib';

export const ROOT = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
const SUITE = 'tests/acceptance/1994';
const MINUTE = 60_000;
export const TEST_MS = 90 * MINUTE;
const IMPORT_MS = 60_000;

export const ITEM = 'asset';
export const DRACO = 'KHR_draco_mesh_compression';

export function blocked(why) {
  throw new Error(`BLOCKED: ${why}`);
}

function inconclusive(why) {
  throw new Error(`INCONCLUSIVE: ${why}`);
}

export const brief = (value, most = 900) => {
  const text = typeof value === 'string' ? value : JSON.stringify(value) ?? 'undefined';
  return text.length > most ? `${text.slice(0, most)}…` : text;
};
const tail = (text, most = 4000) => String(text ?? '').trim().slice(-most);
export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

export function none(problems, what) {
  assert.ok(problems.length === 0, `${what}:\n  ${problems.slice(0, 24).join('\n  ')}`);
}

export function judgePasses(problems, planted) {
  if (problems.length) blocked(`this test's judge fails ${planted}, an answer it must pass:\n  ${problems.join('\n  ')}`);
}

export function judgeFails(problems, named, planted) {
  assert.ok(problems.length > 0, `this test's judge passes ${planted}, an answer it must fail, so it can't judge the import`);
  assert.ok(problems.some((problem) => problem.includes(named)), `this test's judge fails ${planted} without saying "${named}":\n  ${problems.join('\n  ')}`);
}

function toolEnv() {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  return {
    ...env,
    PATH: [process.env.PATH ?? '/usr/bin:/bin', join(homedir(), '.cargo/bin')].join(delimiter),
    CARGO_INCREMENTAL: process.env.CARGO_INCREMENTAL ?? '0',
    CARGO_PROFILE_DEV_DEBUG: process.env.CARGO_PROFILE_DEV_DEBUG ?? '0',
    CARGO_TERM_COLOR: 'never',
  };
}

function tool(command, args, minutes) {
  // deadline: bounds a build that hangs; a build that ends is never judged by its time
  const ran = spawnSync(command, args, { cwd: ROOT, env: toolEnv(), encoding: 'utf8', maxBuffer: 1 << 28, timeout: minutes * MINUTE, killSignal: 'SIGKILL' });
  if (ran.error?.code === 'ETIMEDOUT') inconclusive(`${command} ${args[0]} was stopped after ${minutes} minutes`);
  if (ran.error) inconclusive(`${command} did not run: ${ran.error.message}`);
  if (ran.signal) inconclusive(`${command} ${args[0]} was stopped by ${ran.signal}`);
  return ran;
}

const folders = [];
let readerBuilt;
let gpuBuilt;

export function folder() {
  const made = mkdtempSync(join(tmpdir(), 'deep-1994-'));
  folders.push(made);
  return made;
}

export function tidy() {
  for (const made of folders.splice(0)) rmSync(made, { recursive: true, force: true });
  readerBuilt = undefined;
  gpuBuilt = undefined;
}

const LIBRARY = ['build', '--locked', '-p', 'deep-canvas-scene3d', '--message-format=json'];

function reader() {
  if (readerBuilt) return readerBuilt;
  const source = join(ROOT, SUITE, 'reader.rs');
  if (!existsSync(source)) blocked(`${SUITE}/reader.rs is not there`);
  const cargo = tool('cargo', LIBRARY, 60);
  if (cargo.status !== 0) blocked(`cargo ${LIBRARY.join(' ')} failed, so no reader was built:\n${tail(cargo.stderr)}`);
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
    if (!String(message.manifest_path).split('\\').join('/').endsWith('/crates/deep-canvas-scene3d/Cargo.toml')) continue;
    const beside = message.filenames?.find((path) => path.endsWith('.rmeta'))?.replace(/\.rmeta$/, '.rlib');
    library = beside && existsSync(beside) ? beside : message.filenames?.find((path) => path.endsWith('.rlib'));
  }
  if (!library) blocked('cargo build named no library file for deep-canvas-scene3d, so no reader was built');
  const executable = join(folder(), 'reader');
  const kept = basename(dirname(library)) === 'deps' ? dirname(library) : join(dirname(library), 'deps');
  const rustc = tool(process.env.RUSTC ?? 'rustc', [
    '--edition', '2021', '--crate-name', 'acceptance_1994_reader', '-C', 'debuginfo=0', '-o', executable,
    '-L', `dependency=${kept}`, '--extern', `deep_canvas_scene3d=${library}`, source,
  ], 20);
  if (rustc.status !== 0 || !existsSync(executable)) blocked(`${SUITE}/reader.rs doesn't build against the library of deep-canvas-scene3d (README: The surface under test), so no reader ran:\n${tail(rustc.stderr)}`);
  readerBuilt = executable;
  return readerBuilt;
}

const BINARY = ['build', '--locked', '--bin', 'deep-gpu'];

function gpu() {
  if (gpuBuilt) return gpuBuilt;
  const cargo = tool('cargo', BINARY, 60);
  if (cargo.status !== 0) blocked(`cargo ${BINARY.join(' ')} failed, so no call was made:\n${tail(cargo.stderr)}`);
  const name = process.platform === 'win32' ? 'deep-gpu.exe' : 'deep-gpu';
  const made = join(process.env.CARGO_TARGET_DIR ?? join(ROOT, 'target'), 'debug', name);
  if (!existsSync(made)) blocked(`cargo ${BINARY.join(' ')} left no ${name} in its target folder`);
  const executable = join(folder(), name);
  copyFileSync(made, executable);
  gpuBuilt = executable;
  return gpuBuilt;
}

export function written(name, bytes) {
  const file = join(folder(), name);
  writeFileSync(file, bytes);
  return file;
}

export function imported(glb, name, withinMs = IMPORT_MS) {
  const executable = reader();
  const file = written(`${name}.glb`, glb);
  // deadline: the reader bounds the import itself; this only stops a reader that never ends
  const ran = spawnSync(executable, [String(withinMs), file], { cwd: ROOT, env: { ...process.env, RUST_BACKTRACE: '0' }, encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'pipe'], timeout: withinMs + 5 * MINUTE, killSignal: 'SIGKILL' });
  const who = `the import of ${name}.glb`;
  const said = String(ran.stderr ?? '').split('\n').map((line) => line.trim()).filter((line) => line && !line.startsWith('note:')).slice(0, 6).join(' | ');
  if (ran.error?.code === 'ETIMEDOUT') inconclusive(`the reader of ${name}.glb outlived its own bound and was stopped`);
  if (ran.error) blocked(`the reader did not run: ${ran.error.message}`);
  if (ran.status === 64) blocked(`the reader can't read its own arguments: ${said}`);
  assert.ok(ran.signal === null, `${who} died of ${ran.signal} and gave no answer${said ? `: ${said}` : ''}`);
  assert.ok(ran.status === 0, `${who} ${/panicked at/.test(said) ? 'panicked' : `died (exit ${ran.status})`} and gave no answer: ${said}`);
  try {
    return JSON.parse(ran.stdout);
  } catch {
    return blocked(`the reader's answer is no JSON: ${brief(ran.stdout)}`);
  }
}

const NO_GPU = ['no_device', 'missing_feature', 'unsupported_platform'];

export function replies(calls, backend = 'noop') {
  const executable = gpu();
  const out = folder();
  const args = ['run', ...(backend === 'noop' ? ['--backend', 'noop'] : [])];
  const name = `deep-gpu ${args.join(' ')}`;
  // deadline: bounds a run that hangs; a run that ends is never judged by its time
  const ran = spawnSync(executable, args, { cwd: ROOT, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 30 * MINUTE, killSignal: 'SIGKILL' });
  if (ran.error?.code === 'ETIMEDOUT') inconclusive(`${name} was stopped after 30 minutes`);
  if (ran.error) blocked(`${name} did not run: ${ran.error.message}`);
  const lines = String(ran.stdout ?? '').split('\n').filter((line) => line !== '');
  let answer;
  try {
    answer = JSON.parse(lines[0] ?? '');
  } catch {
    answer = undefined;
  }
  if (backend !== 'noop' && answer?.ok === false && NO_GPU.includes(answer.code)) blocked(`this machine gave deep-gpu no GPU device to draw the frame on (${answer.code}: ${brief(answer.reason ?? answer.missing, 300)}); the frame is the Mac's`);
  assert.ok(ran.status === 0 && lines.length === 1 && answer?.ok === true && Array.isArray(answer.replies) && answer.replies.length === calls.length,
    `${name} did not answer its ${calls.length} calls (exit ${ran.status}, ${ran.signal ?? 'no signal'}): ${brief(ran.stdout)} ${tail(ran.stderr, 1500)}`);
  if (backend !== 'noop') for (const reply of answer.replies) if (NO_GPU.includes(reply?.code)) blocked(`this machine can't draw the frame (${reply.code}: ${brief(reply.reason, 300)}); the frame is the Mac's`);
  return { out, replies: answer.replies };
}

const LOOK = {
  id: 'look-1994', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'The #1994 acceptance look.',
  palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97', stone: '#d9dde3', sand: '#e6d3a3' },
  roles: { ground: 'night', ink: 'graphite', muted: 'slate', stone: 'stone', sand: 'sand' },
  themes: { light: {}, dark: {} },
  fonts: {
    body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
  },
  tone_map: 'none', exposure: -Math.log2(1.2), finish: [], deband: 'none', bloom: 'none', ao: 'none', ground_3d: { kind: 'none' }, filter_taps: 1,
  status: { pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464' },
  status_treatment: { core_min_px: 4, glyph: { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' } },
  min_distance: 0.1, attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
};

export function sceneCall(glb, name, { size = [64, 64], viewWidth = 8, targets = [] } = {}) {
  const sha = sha256(glb);
  const asset = written(`${name}.glb`, glb);
  const items = {
    cam: { id: 'cam', name: 'cam', order: 'a00000', layer: 'main', kind: 'camera@1', params: { projection: 'orthographic', position: [0, 0, 20], target: [0, 0, 0], view_width: viewWidth } },
    [ITEM]: { id: ITEM, name: ITEM, order: 'a00001', layer: 'main', kind: 'mesh.asset@1', params: { sha256: sha, node: { scene: 0 } }, at: { pos: [0, 0, 0] } },
  };
  const doc = written(`${name}.json`, JSON.stringify({
    format: 1, id: name, profile: 'scene', title: name, description: `${name}: a #1994 acceptance fixture.`, size, camera: 'cam', transport: { span: '2s' },
    requires: { modules: { scene3d: '^1' } }, budget: { class: 'work_product' }, layers: { main: { writer: 'agent:sess-1994', title: 'Main', order: 'a0' } }, items,
  }));
  return { call: 'view3d', frames: 1, capture: [0], doc, look: LOOK, size, targets, assets: { [sha]: asset }, imports: true, receipt: true };
}

const WIDTHS = { 1: 'SCALAR', 2: 'VEC2', 3: 'VEC3', 4: 'VEC4' };

export function f32Bytes(values) {
  const bytes = Buffer.alloc(4 * values.length);
  values.forEach((value, at) => bytes.writeFloatLE(value, 4 * at));
  return bytes;
}

const INDEX_BYTES = { 5121: 1, 5123: 2, 5125: 4 };

export function indexBytes(values, componentType = 5123) {
  const size = INDEX_BYTES[componentType];
  const bytes = Buffer.alloc(size * values.length);
  values.forEach((value, at) => bytes.writeUIntLE(value, size * at, size));
  return bytes;
}

export function f32Bits(value) {
  return f32Bytes([value]).readUInt32LE(0);
}

export function bounds(rows) {
  const column = (at) => rows.map((row) => Math.fround(row[at]));
  const across = rows[0].map((_, at) => at);
  return { min: across.map((at) => Math.min(...column(at))), max: across.map((at) => Math.max(...column(at))) };
}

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
    bytes.copy(padded);
    this.held.push(padded);
    this.length += padded.length;
    return this.views.length - 1;
  }

  accessor(fields) {
    this.accessors.push(fields);
    return this.accessors.length - 1;
  }

  floats(rows, more = {}) {
    return this.accessor({ bufferView: this.view(f32Bytes(rows.flat())), componentType: 5126, count: rows.length, type: WIDTHS[rows[0].length], ...more });
  }

  positions(rows) {
    return this.floats(rows, bounds(rows));
  }

  indices(list, componentType = 5123) {
    return this.accessor({ bufferView: this.view(indexBytes(list, componentType)), componentType, count: list.length, type: 'SCALAR' });
  }

  glb(doc) {
    const bin = Buffer.concat(this.held);
    const held = bin.length ? { buffers: [{ byteLength: bin.length }], bufferViews: this.views } : {};
    const read = this.accessors.length ? { accessors: this.accessors } : {};
    const text = Buffer.from(JSON.stringify({ asset: { version: '2.0' }, scene: 0, ...doc, ...held, ...read }), 'utf8');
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
  return JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString('utf8'));
}

export function holds(said, what) {
  if (!said) blocked(`a fixture doesn't say what its criterion says of it: ${what}`);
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
  for (const byte of bytes) c = CRC[(c ^ byte) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, body) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length, 0);
  head.write(type, 4, 'latin1');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])), 0);
  return Buffer.concat([head, body, crc]);
}

const PNG_MAGIC = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

export function pngOf(width, height, colorAt) {
  const raw = Buffer.alloc(height * (width * 4 + 1));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b] = colorAt(x, y);
      raw.set([r, g, b, 255], y * (width * 4 + 1) + 1 + x * 4);
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([PNG_MAGIC, pngChunk('IHDR', header), pngChunk('IDAT', deflateSync(raw, { level: 9 })), pngChunk('IEND', Buffer.alloc(0))]);
}

function paeth(a, b, c) {
  const p = a + b - c;
  const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

export function pixelsOf(file) {
  if (!file.subarray(0, 8).equals(PNG_MAGIC)) blocked('the frame is no PNG');
  let [at, width, height, depth, color, interlace] = [8, 0, 0, 0, 0, 0];
  const data = [];
  while (at < file.length) {
    const length = file.readUInt32BE(at);
    const type = file.toString('latin1', at + 4, at + 8);
    const body = file.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') [width, height, depth, color, interlace] = [body.readUInt32BE(0), body.readUInt32BE(4), body[8], body[9], body[12]];
    else if (type === 'IDAT') data.push(body);
    else if (type === 'IEND') break;
    at += 12 + length;
  }
  if (depth !== 8 || (color !== 2 && color !== 6) || interlace !== 0) blocked(`the frame's PNG is depth ${depth}, color type ${color}, interlace ${interlace}, which this suite doesn't read`);
  const channels = color === 6 ? 4 : 3;
  const stride = width * channels;
  const raw = inflateSync(Buffer.concat(data));
  const rgb = new Uint8Array(width * height * 3);
  let previous = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = new Uint8Array(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? line[i - channels] : 0;
      const b = previous[i];
      const c = i >= channels ? previous[i - channels] : 0;
      const added = [0, a, b, (a + b) >> 1, paeth(a, b, c)][filter];
      if (added === undefined) blocked(`the frame's PNG uses filter ${filter}`);
      line[i] = (line[i] + added) & 255;
    }
    for (let x = 0; x < width; x++) rgb.set(line.subarray(x * channels, x * channels + 3), (y * width + x) * 3);
    previous = line;
  }
  return { width, height, rgb };
}

export function frameOf(out, reply, what) {
  assert.ok(typeof reply?.code !== 'string', `${what} is refused, so no frame was drawn: ${brief(reply)}`);
  const frame = Array.isArray(reply?.frames) ? reply.frames.find((entry) => entry?.frame === 0) : undefined;
  assert.ok(typeof frame?.final === 'string' && /^[0-9a-f]{64}$/.test(frame.final), `${what} names no final target for frame 0: ${brief(reply?.frames)}`);
  const file = join(out, `${frame.final}.png`);
  assert.ok(existsSync(file), `${what}: the final target ${frame.final}.png was not written`);
  return pixelsOf(readFileSync(file));
}

export function names(text, word, index) {
  return new RegExp(`${word}[a-z_]*[^0-9a-z]{0,3}(?:(?:at|index|number|no\\.?|#)[^0-9a-z]{0,2}){0,2}${index}(?!\\d|\\.\\d)`, 'i').test(String(text));
}

export function namesPrimitive(text, mesh, index) {
  const said = String(text);
  return new RegExp(`(?<![\\w./-])${mesh}/${index}(?![\\w./-])`).test(said)
    || new RegExp(`meshes[/\\[.]${mesh}\\]?[/.]primitives[/\\[.]${index}(?!\\d)`).test(said)
    || (names(said, 'mesh', mesh) && names(said, 'primitive', index));
}

export function codesOf(reply) {
  const issues = Array.isArray(reply?.issues) ? reply.issues.map((issue) => issue?.code) : [];
  return [reply?.code, ...issues].filter((code) => typeof code === 'string');
}

export function reportOf(reply) {
  return Array.isArray(reply?.imports) ? reply.imports.find((entry) => entry?.item === ITEM) : undefined;
}

export function refusedProblems(reply, code, named, who) {
  const codes = codesOf(reply);
  if (!codes.length) return [`${who} is not refused: the reply holds no refusal code. The reply: ${brief(reply)}`];
  if (!codes.includes(code)) return [`${who} is refused with the code ${codes.join(', ')}, not with ${code}. The reply: ${brief(reply)}`];
  if (!named.said(JSON.stringify(reply))) return [`${who} is refused with ${code} without naming ${named.what}. The reply: ${brief(reply)}`];
  return [];
}

export const namingNode = (index) => ({ what: `node ${index}`, said: (text) => names(text, 'node', index) });
export const namingPrimitive = (mesh, index) => ({ what: `the primitive ${mesh}/${index}`, said: (text) => namesPrimitive(text, mesh, index) });

export function droppedProblems(reply, wanted, who) {
  if (codesOf(reply).length) return [`${who} is refused, so nothing is imported or listed: ${brief(reply)}`];
  const report = reportOf(reply);
  if (!report) return [`${who}: the reply's imports hold no entry for the item ${ITEM}: ${brief(reply?.imports)}`];
  if (!Array.isArray(report.dropped)) return [`${who}: the import's report has no dropped list: ${brief(report)}`];
  const problems = [];
  if (report.dropped.length !== wanted.length) problems.push(`${who}: dropped lists ${report.dropped.length} entries, not exactly ${wanted.length}: ${brief(report.dropped)}`);
  for (const { primitive, input } of wanted) {
    if (!report.dropped.some((entry) => entry?.primitive === primitive && entry?.input === input)) problems.push(`${who}: dropped has no entry {primitive: "${primitive}", input: "${input}"}: ${brief(report.dropped)}`);
  }
  return problems;
}

export function warningProblems(reply, who) {
  const warnings = reply?.receipt?.warnings;
  const onItem = Array.isArray(warnings) && warnings.some((warning) => warning?.item === ITEM || String(warning?.item ?? '').startsWith(`${ITEM}#`));
  return onItem ? [] : [`${who}: the frame's receipt holds no warning on the item ${ITEM}: ${brief(reply?.receipt)}`];
}

export function trianglesOf(node) {
  return (node?.primitives ?? []).flatMap((primitive) => {
    const corners = (primitive.indices ?? []).map((index) => primitive.positions?.[index]);
    return Array.from({ length: Math.floor(corners.length / 3) }, (_, at) => corners.slice(3 * at, 3 * at + 3));
  });
}

export function nodesOf(got, who) {
  if (typeof got?.refused === 'string') return { problems: [`${who} is refused: ${brief(got.refused)}`] };
  if (got?.late !== undefined) return { problems: [`${who} did not answer within ${got.late} ms`] };
  if (!Array.isArray(got?.imported?.nodes)) return { problems: [`${who} gave no nodes: ${brief(got)}`] };
  return { nodes: got.imported.nodes, problems: [] };
}

export function triangleCountProblems(got, node, count, who) {
  const { nodes, problems } = nodesOf(got, who);
  if (!nodes) return problems;
  const found = nodes.filter((entry) => entry.index === node).flatMap(trianglesOf).length;
  return found === count ? [] : [`${who} imports ${found} triangles for node ${node}, not ${count}`];
}

export function refusedNamingProblems(got, word, index, who) {
  if (typeof got?.refused !== 'string') return [`${who} is not refused. The import returned ${brief(got)}`];
  return names(got.refused, word, index) ? [] : [`${who} is refused without naming ${word} ${index}. The refusal: ${brief(got.refused)}`];
}

export function mapProblems(reply, nearest, who) {
  if (codesOf(reply).length) return [`${who} is refused, so no map is imported: ${brief(reply)}`];
  const report = reportOf(reply);
  const map = report?.materials?.[0]?.params?.maps?.base_color;
  if (map === undefined || map === null) return [`${who}: the import's material 0 keeps no base color map: ${brief(report ?? reply?.imports)}`];
  const filter = typeof map === 'object' ? map.filter : undefined;
  if (nearest) return filter === 'nearest' ? [] : [`${who} imports with filter ${JSON.stringify(filter)} on its base color map, not nearest: ${brief(map)}`];
  return filter === undefined || filter === 'linear' ? [] : [`${who} imports with filter ${JSON.stringify(filter)} on its base color map, not linear: ${brief(map)}`];
}

export function wrapOf(reply) {
  const map = reportOf(reply)?.materials?.[0]?.params?.maps?.base_color;
  const wrap = map !== null && typeof map === 'object' ? map.wrap ?? 'repeat' : 'repeat';
  return Array.isArray(wrap) ? wrap : [wrap, wrap];
}

export function distinctColors({ rgb }) {
  const seen = new Set();
  for (let at = 0; at < rgb.length; at += 3) seen.add((rgb[at] << 16) | (rgb[at + 1] << 8) | rgb[at + 2]);
  return seen.size;
}

export function checkerProblems(image, cells, cellPx, who) {
  const side = cells * cellPx;
  if (image.width !== side || image.height !== side) return [`${who} is ${image.width} by ${image.height} px, not ${side} by ${side}`];
  const colors = distinctColors(image);
  const problems = colors === 2 ? [] : [`${who} holds ${colors} distinct colors, not exactly 2`];
  const colorAt = (x, y) => (image.rgb[(y * side + x) * 3] << 16) | (image.rgb[(y * side + x) * 3 + 1] << 8) | image.rgb[(y * side + x) * 3 + 2];
  const cell = (column, row) => {
    const first = colorAt(column * cellPx, row * cellPx);
    for (let y = row * cellPx; y < (row + 1) * cellPx; y++) for (let x = column * cellPx; x < (column + 1) * cellPx; x++) if (colorAt(x, y) !== first) return null;
    return first;
  };
  for (let row = 0; row < cells; row++) {
    for (let column = 0; column < cells; column++) {
      const here = cell(column, row);
      if (here === null) problems.push(`${who}: the cell at column ${column}, row ${row} is not one color over its ${cellPx} by ${cellPx} px`);
      else if (column + 1 < cells && cell(column + 1, row) === here) problems.push(`${who}: the cells at columns ${column} and ${column + 1} of row ${row} are one color, so no cell there is ${cellPx} px wide`);
      else if (row + 1 < cells && cell(column, row + 1) === here) problems.push(`${who}: the cells at rows ${row} and ${row + 1} of column ${column} are one color, so no cell there is ${cellPx} px high`);
    }
  }
  return problems;
}

const cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];

function faceNormal([a, b, c]) {
  const normal = cross(b.map((value, at) => value - a[at]), c.map((value, at) => value - a[at]));
  const length = Math.hypot(...normal);
  return normal.map((value) => value / length);
}

const within = (normal, axis) => normal.every((value, at) => Math.abs(value - axis[at]) <= 1e-6);
const cornerKey = (corner) => corner.map((value) => String(value + 0)).join(' ');

export function quadProblems(got, forms, corners, who) {
  const { nodes, problems } = nodesOf(got, who);
  if (!nodes) return problems;
  const wanted = corners.map(cornerKey).sort().join(', ');
  for (const { node, name } of forms) {
    const triangles = nodes.filter((entry) => entry.index === node).flatMap(trianglesOf);
    if (triangles.length !== 2) problems.push(`${name} (node ${node}) imports with ${triangles.length} triangles, not 2`);
    if (triangles.some((triangle) => triangle.some((corner) => !Array.isArray(corner)))) {
      problems.push(`${name} (node ${node}): a triangle names a vertex the import doesn't hold`);
      continue;
    }
    triangles.forEach((triangle, at) => {
      const normal = faceNormal(triangle);
      if (within(normal, [0, 0, 1])) return;
      const faces = within(normal, [0, 0, -1]) ? '−Z' : `[${normal.join(', ')}]`;
      problems.push(`${name} (node ${node}): the face normal of triangle ${at} is ${faces}, not within 1e-6 of +Z`);
    });
    const used = [...new Set(triangles.flat().map(cornerKey))].sort().join(', ');
    if (used !== wanted) problems.push(`${name} (node ${node}): its triangles' corners are ${used || 'none'}, not the quad's four, ${wanted}`);
  }
  return problems;
}

export function asImported(nodes) {
  return { imported: { nodes: nodes.map((primitives, index) => ({ index, primitives: primitives.map(({ positions, indices }) => ({ positions, f32_bits: positions.map((row) => row.map(f32Bits)), indices })) })) } };
}

export function drawOrder({ corners, indices }) {
  return indices ?? corners.map((_, at) => at);
}

export function asTriangleList(form, turnsEverySecond = true) {
  const drawn = drawOrder(form);
  const fans = drawn.slice(2).flatMap((_, at) => [drawn[0], drawn[at + 1], drawn[at + 2]]);
  const strips = drawn.slice(2).flatMap((_, at) => (turnsEverySecond && at % 2 ? [drawn[at + 1], drawn[at], drawn[at + 2]] : [drawn[at], drawn[at + 1], drawn[at + 2]]));
  return { positions: form.corners, indices: form.mode === 4 ? drawn : form.mode === 5 ? strips : fans };
}

export function quadGlb(forms, more = {}) {
  const file = new Gltf();
  const meshes = forms.map(({ mode, corners, indices, indexType }) => ({
    primitives: [{ attributes: { POSITION: file.positions(corners) }, ...(indices ? { indices: file.indices(indices, indexType) } : {}), mode, ...(more.materials ? { material: 0 } : {}) }],
  }));
  return file.glb({ ...more, meshes, nodes: meshes.map((_, mesh) => ({ mesh })), scenes: [{ nodes: meshes.map((_, node) => node) }] });
}

export function viewBytes(glb, index) {
  const view = glbJson(glb).bufferViews[index];
  const from = 20 + glb.readUInt32LE(12) + 8 + (view.byteOffset ?? 0);
  return glb.subarray(from, from + view.byteLength);
}

export const CHECKER_TEXELS = 4;
const CHECKER_COLORS = [[226, 62, 38], [28, 94, 214]];
export const checkerTexel = (x, y) => CHECKER_COLORS[(x + y) % 2];

export function checkerGlb(sampler) {
  const file = new Gltf();
  const position = file.positions([[-1, -1, 0], [1, -1, 0], [1, 1, 0], [-1, 1, 0]]);
  const uv = file.floats([[0, 1], [1, 1], [1, 0], [0, 0]]);
  const indices = file.indices([0, 1, 2, 0, 2, 3]);
  const image = file.view(pngOf(CHECKER_TEXELS, CHECKER_TEXELS, checkerTexel));
  return file.glb({
    extensionsUsed: ['KHR_materials_unlit'],
    images: [{ bufferView: image, mimeType: 'image/png' }],
    samplers: [sampler],
    textures: [{ sampler: 0, source: 0 }],
    materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } }, extensions: { KHR_materials_unlit: {} } }],
    meshes: [{ primitives: [{ attributes: { POSITION: position, TEXCOORD_0: uv }, indices, material: 0 }] }],
    nodes: [{ mesh: 0 }],
    scenes: [{ nodes: [0] }],
  });
}

export function treeGlb(children, meshed, roots = [0]) {
  const file = new Gltf();
  const meshes = meshed ? { meshes: [{ primitives: [{ attributes: { POSITION: file.positions([[0, 0, 0], [1, 0, 0], [0, 1, 0]]) } }] }] } : {};
  const nodes = children.map((listed) => ({ ...(meshed ? { mesh: 0 } : {}), ...(listed.length ? { children: listed } : {}) }));
  return file.glb({ ...meshes, nodes, scenes: [{ nodes: roots }] });
}
