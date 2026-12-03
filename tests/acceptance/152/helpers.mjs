import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { accessSync, constants, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { inflateSync } from 'node:zlib';
import { holder, release, take } from '../3507/lease.mjs';
import { budgetsShownAt, budgetsText } from '../../../scripts/budget-tasks.mjs';

if (globalThis.__vitest_worker__ !== undefined) throw Error('BLOCKED: tests/acceptance/152/ holds node:test files, run with `node --test <file>`, one at a time; vitest loaded this one, and nothing of it was run');

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
export const AC = { 1: '#152.6c61f2a1', 2: '#152.7c6d3f2b', 3: '#152.ea69b1ea', 4: '#152.183e5d75', 5: '#152.bf3ca25d', 6: '#152.1eee3285' };
export const tag = (n) => `AC${n} ${AC[n]}`;
export const LOOKS = [
  'print.relief_cut', 'print.engraving', 'print.litho', 'print.screen_print', 'print.duplicator', 'print.letterpress', 'print.block',
  'print.spray_stencil', 'print.linen_card', 'print.albumen', 'print.daguerreotype', 'print.silver_gelatin', 'print.instant', 'print.silent_film',
];
export const DIMS = ['2d', '3d'];
export const PACK_REL = 'packs/print-1.0.0';
export const PACK_DIR = join(REPO, 'packs', 'print-1.0.0');
const PACK_ID = 'deepbuild/print';
export const SCENE_REL = 'tests/acceptance/152/fixtures/scene.json';
export const NAMES_REL = 'crates/deep-canvas-marks/src/modules/names.json';
export const NAME_KINDS = ['living_artists', 'studios', 'trademarks', 'trademarked_characters'];
const SHIPPED_LOOK_REL = 'crates/deep-canvas-marks/looks/clean.json';
export const GOLDENS = join(HERE, 'goldens');
const TASTE = join(HERE, 'TASTE.json');
export const SHOTS_REL = 'target/acceptance/152';
export const SIZE = [1920, 1080];
const FPS = 30;
const FRAME = 30;
export const SHOWPIECE = { gpu_ms: 10, cpu_ms: 4 };
export const TEST_MS = 20 * 60_000;
const RUN_MS = 12 * 60_000;

const PRECEDENCE = ['FAIL', 'INVALID', 'BLOCKED', 'INCONCLUSIVE'];
const NAMED = /^(BLOCKED|INCONCLUSIVE|INVALID)\b:?\s*/;
const stateOf = (problem) => NAMED.exec(problem)?.[1] ?? 'FAIL';

export function settle(label, problems, shown = 30) {
  if (problems.length === 0) return;
  const worst = PRECEDENCE.find((state) => problems.some((p) => stateOf(p) === state));
  const first = problems.find((p) => stateOf(p) === worst).replace(NAMED, '');
  const head = `${worst === 'FAIL' ? '' : `${worst}: `}${label}: ${first}`;
  assert.fail(problems.length > 1 ? `${head}\nall ${problems.length} findings:\n  ${problems.slice(0, shown).join('\n  ')}` : head);
}
const blocked = (text) => assert.fail(`BLOCKED: ${text}`);
const inconclusive = (text) => assert.fail(`INCONCLUSIVE: ${text}; this is not a pass`);

export const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
export const list = (v) => (Array.isArray(v) ? v : []);
export const text = (v) => typeof v === 'string' && v.trim() !== '';
export const brief = (v, n = 600) => (JSON.stringify(v) ?? 'undefined').slice(0, n);
export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const SHA = /^[0-9a-f]{64}$/;
const escaped = (written) => written.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const quiet = (stderr) => String(stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading|Locking|Updating/.test(l)).join('\n').slice(-3000);
const executable = (path) => { try { accessSync(path, constants.X_OK); return true; } catch { return false; } };
const benchmark = () => import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href);
const readJson = (path) => { try { return { value: JSON.parse(readFileSync(path, 'utf8')) }; } catch (error) { return { error: error.code === 'ENOENT' ? 'missing' : error.message }; } };

export function metalMac(what) {
  if (process.platform !== 'darwin') blocked(`${what} is read on the app's Metal device; this is ${process.platform}, with no GPU to draw on`);
}
export async function referenceMac(what) {
  metalMac(what);
  const { fingerprint, references } = await benchmark();
  const machine = fingerprint();
  if (!references.some((r) => r.model === machine.model && r.chip === machine.chip && r.memoryBytes === machine.memoryBytes)) inconclusive(`${what} is read on a Mac of a reference model (${references.map((r) => r.name).join(' or ')}); this is ${machine.model ?? 'an unknown model'} (${machine.chip ?? 'unknown chip'}), where it is a reading`);
  return machine;
}

function childEnv(extra = {}) {
  const env = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (k.startsWith('CLAUDE') || k.startsWith('CODEX') || k.startsWith('DEEP_') || k === 'AI_AGENT' || k === 'NODE_TEST_CONTEXT') continue;
    env[k] = v;
  }
  return { ...env, ...extra };
}
export function tempDir(name) {
  const dir = mkdtempSync(join(tmpdir(), `deep-152-${name}-`));
  return { dir, remove: () => rmSync(dir, { recursive: true, force: true }) };
}

function builtOrSupplied(bin) {
  if (process.env.DEEP_BIN_DIR !== undefined) {
    const supplied = join(resolve(process.env.DEEP_BIN_DIR), bin);
    if (!executable(supplied)) blocked(`DEEP_BIN_DIR holds no executable ${bin}`);
    return supplied;
  }
  const env = { ...process.env, CARGO_INCREMENTAL: process.env.CARGO_INCREMENTAL ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env.CARGO_PROFILE_DEV_DEBUG ?? '0' };
  const run = spawnSync('cargo', ['build', '--locked', '--bin', bin], { cwd: REPO, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (run.error || run.status !== 0) blocked(`cargo build --locked --bin ${bin} failed: ${run.error?.message ?? quiet(run.stderr)}`);
  const built = join(process.env.CARGO_TARGET_DIR ? resolve(REPO, process.env.CARGO_TARGET_DIR) : join(REPO, 'target'), 'debug', bin);
  if (!executable(built)) blocked(`cargo built no executable ${bin} in this checkout's target folder`);
  return built;
}
export const gpuBinary = () => builtOrSupplied('deep-gpu');
export const showBinary = () => builtOrSupplied('deep-show');

function child(command, args, input, timeoutMs, env) {
  return new Promise((done) => {
    const proc = spawn(command, args, { cwd: REPO, env, stdio: ['pipe', 'pipe', 'pipe'], timeout: timeoutMs, killSignal: 'SIGKILL' });
    const out = [];
    let err = '';
    proc.stdout.on('data', (d) => out.push(d));
    proc.stderr.setEncoding('utf8').on('data', (d) => { err = (err + d).slice(-3000); });
    proc.stdin.on('error', () => undefined);
    proc.once('error', (error) => done({ status: null, signal: error.message, stdout: '', stderr: err }));
    proc.once('close', (status, signal) => done({ status, signal, stdout: Buffer.concat(out).toString('utf8'), stderr: err }));
    proc.stdin.end(input);
  });
}

export async function underLease(what, body) {
  const got = take(process.pid);
  if (!got.held) blocked(`the machine's GPU lease (~/.cache/deepbuild-gpu/lease) isn't free, ${got.why}, so nothing of ${what} was drawn`);
  try {
    const result = await body();
    if (holder() !== process.pid) blocked(`${what}: the machine's GPU lease was taken from this run while it drew, so what it read isn't under the lease`);
    return result;
  } finally { release(process.pid); }
}

async function answered(bin, args, scenario, calls, what, timeoutMs) {
  const run = await child(bin, args, `${JSON.stringify(scenario)}\n`, timeoutMs, childEnv());
  if (run.signal === 'SIGKILL') inconclusive(`${what} hadn't ended after ${Math.round(timeoutMs / 1000)} s and was stopped`);
  if (args.includes('--planted') && run.status !== 0 && run.stdout.includes('"bad_input"')) blocked(`this build has no planted program \`${args.at(-1)}\` to run (${what} answered ${run.stdout.trim().slice(0, 300)}), so the planted run wasn't made; that is not the planted program failing the check`);
  if (run.status !== 0) blocked(`${what} exited ${run.status ?? run.signal}; stdout: ${run.stdout.slice(0, 800)}; stderr: ${run.stderr.slice(-1500)}`);
  const lines = run.stdout.split('\n').filter((l) => l !== '');
  if (lines.length !== 1) blocked(`${what} printed ${lines.length} lines, not one answer`);
  let answer;
  try { answer = JSON.parse(lines[0]); } catch (error) { blocked(`${what}'s answer isn't JSON: ${error.message}`); }
  if (answer.ok !== true) blocked(`${what} refused the scenario: ${brief(answer)}`);
  const replies = list(answer.replies);
  if (replies.length !== calls) blocked(`${what} gave ${replies.length} replies to ${calls} calls`);
  if (replies.some((r) => r?.code === 'unsupported_platform')) blocked(`${what} reports unsupported_platform: there is no GPU to draw on`);
  return replies;
}
const gpuRun = (bin, out, calls, { planted = null, what = 'deep-gpu run', timeoutMs = RUN_MS } = {}) =>
  answered(bin, ['run', ...(planted ? ['--planted', planted] : [])], { out, calls }, calls.length, what, timeoutMs);

export function printPack(dir = PACK_DIR) {
  const read = readJson(join(dir, 'pack.json'));
  if (read.error === 'missing') return { manifest: null, looks: {}, problems: [`${PACK_REL}/pack.json isn't there: no print@1 pack ships, so there is no print@1 look`] };
  if (read.error || !isObj(read.value)) return { manifest: null, looks: {}, problems: [`INVALID: ${PACK_REL}/pack.json is not a JSON object: ${read.error ?? brief(read.value, 80)}`] };
  const manifest = read.value;
  const looks = isObj(manifest.looks) ? manifest.looks : {};
  const problems = [];
  if (manifest.name !== 'print' || manifest.version !== '1.0.0') problems.push(`${PACK_REL}/pack.json is ${brief(manifest.name)} at ${brief(manifest.version)}, not print at 1.0.0`);
  if (!isObj(manifest.looks)) problems.push(`${PACK_REL}/pack.json has no \`looks\` that maps each look's ID to its look@1`);
  const missing = LOOKS.filter((id) => !isObj(looks[id]));
  const extra = Object.keys(looks).filter((id) => !LOOKS.includes(id));
  if (missing.length) problems.push(`print@1 lacks ${missing.length} of the issue's fourteen looks: ${missing.join(', ')}`);
  if (extra.length) problems.push(`print@1 holds looks the issue doesn't list: ${extra.join(', ')}`);
  return { manifest, looks, problems };
}
export function packCopy(change) {
  const made = tempDir('pack');
  cpSync(PACK_DIR, made.dir, { recursive: true });
  const manifest = JSON.parse(readFileSync(join(made.dir, 'pack.json'), 'utf8'));
  change(manifest);
  writeFileSync(join(made.dir, 'pack.json'), `${JSON.stringify(manifest, null, 1)}\n`);
  return made;
}

export function scene() {
  const bytes = readFileSync(join(REPO, SCENE_REL));
  const held = JSON.parse(bytes.toString('utf8'));
  return { sha: sha256(bytes), subject: held.subject, flat: held['2d'], deep: held['3d'], states: held.states };
}
const sceneOnDisk = () => sha256(readFileSync(join(REPO, SCENE_REL)));
export function boundStates(shared) {
  return Object.values(shared.deep.status_bindings).map((b) => ({ item: b.target.split('/')[1], state: shared.states[b.source] }));
}

const key = (look, dim) => `${look} ${dim}`;
export const named = (look, dim) => `look ${look} ${dim}`;
function drawCall(dim, shared, deepPath, look, dir) {
  const common = { look, packs: [{ id: PACK_ID, dir }], fps: FPS, from: FRAME, frames: 1, capture: [FRAME] };
  return dim === '2d' ? { call: 'film2d', doc: shared.flat, hash: true, ...common } : { call: 'view3d', doc: deepPath, size: SIZE, targets: ['final'], states: shared.states, ...common };
}

export async function drawn(bin, out, looks, { dir = PACK_DIR, planted = null, dims = DIMS, what = 'the scene' } = {}) {
  const shared = scene();
  const deepPath = join(out, `scene-3d-${sha256(dir).slice(0, 8)}.json`);
  writeFileSync(deepPath, JSON.stringify(shared.deep));
  const before = sha256(readFileSync(deepPath));
  const pairs = dims.flatMap((dim) => looks.map((look) => ({ look, dim })));
  const shownAs = `deep-gpu run${planted ? ` --planted ${planted}` : ''} (${what}: ${pairs.length} frames)`;
  const replies = await gpuRun(bin, out, pairs.map(({ look, dim }) => drawCall(dim, shared, deepPath, look, dir)), { planted, what: shownAs });
  const frames = new Map();
  const problems = [];
  const opened = new Set();
  pairs.forEach(({ look, dim }, i) => {
    const reply = replies[i];
    if (reply?.code !== undefined) { problems.push(`${named(look, dim)} isn't drawn: the call is refused ${brief(reply, 400)}`); return; }
    const row = list(reply?.frames).find((f) => f?.frame === FRAME);
    if (!row || !SHA.test(row.pixel_hash ?? '') || !SHA.test(row.final ?? '')) { problems.push(`BLOCKED: ${named(look, dim)}: the reply holds no frame ${FRAME} with its pixel hash and final PNG: ${brief(reply, 400)}`); return; }
    const png = join(out, `${row.final}.png`);
    if (!existsSync(png) || sha256(readFileSync(png)) !== row.final) { problems.push(`BLOCKED: ${named(look, dim)}: its final PNG isn't the file its reply names`); return; }
    frames.set(key(look, dim), { look, dim, hash: row.pixel_hash, final: row.final, png, reply });
    if (dim !== '2d') return;
    opened.add(String(reply.document?.opened));
    if (!text(reply.document?.opened) || reply.document.played !== reply.document.opened) problems.push(`${named(look, dim)} changed the scene's data while drawing it: opened ${brief(reply.document?.opened)}, played ${brief(reply.document?.played)}`);
  });
  if (opened.size > 1) problems.push(`the 2D scene opened as ${opened.size} different documents across the looks, not one: ${[...opened].join(', ')}`);
  if (dims.includes('3d') && sha256(readFileSync(deepPath)) !== before) problems.push('the 3D scene\'s file changed while the looks drew it');
  if (sceneOnDisk() !== shared.sha) problems.push(`${SCENE_REL} changed while the looks drew it`);
  return { frames, problems, at: (look, dim) => frames.get(key(look, dim)) };
}

export async function judgedByGolden(bin, out, frames) {
  const all = [...frames.values()];
  const replies = await gpuRun(bin, out, all.map((f) => ({ call: 'golden', store: GOLDENS, fixture: `${f.look}.${f.dim}`, png: f.png, oracle: 'pixel_hash' })), { what: `deep-gpu run (golden: ${all.length} frames)` });
  return all.map((f, i) => ({ look: f.look, dim: f.dim, verdict: String(replies[i]?.verdict), reason: String(replies[i]?.reason ?? ''), pixels: replies[i]?.numbers?.pixels ?? null, fingerprint: replies[i]?.fingerprint ?? null, raw: replies[i] }));
}
export const blankUnderGuard = (v) => v.verdict === 'BLOCKED' && v.reason === 'blank';
export const missesGolden = (v) => v.verdict === 'FAIL';
export const noGolden = (v) => v.verdict === 'BLOCKED' && v.reason === 'no_golden';
export function goldenProblems(verdicts) {
  return verdicts.flatMap((v) => {
    if (v.verdict === 'PASS') return [];
    if (blankUnderGuard(v)) return [`BLOCKED: ${named(v.look, v.dim)} reads blank under the guard: no comparison counts on its frame`];
    if (missesGolden(v)) return [`${named(v.look, v.dim)} misses its golden: drawn ${brief(v.raw.numbers?.pixels)}, golden ${brief(v.raw.numbers?.golden_pixels)}`];
    if (noGolden(v)) return [`INCONCLUSIVE: ${named(v.look, v.dim)} has no golden in tests/acceptance/152/goldens/: record them once on a reference Mac with node tests/acceptance/152/record-goldens.mjs`];
    if (v.verdict === 'INCONCLUSIVE') return [`INCONCLUSIVE: ${named(v.look, v.dim)}'s golden was recorded under another fingerprint: ${brief(v.raw.changed)}`];
    return [`BLOCKED: ${named(v.look, v.dim)}: the golden call reads ${v.verdict} ${v.reason}: ${brief(v.raw, 300)}`];
  });
}
export function sameDrawingProblems(frames, looks, dims = DIMS) {
  return dims.flatMap((dim) => {
    const byHash = new Map();
    for (const look of looks) { const f = frames.get(key(look, dim)); if (f) byHash.set(f.hash, [...(byHash.get(f.hash) ?? []), look]); }
    return [...byHash.values()].filter((same) => same.length > 1).map((same) => `${dim}: ${same.join(' and ')} draw the scene to the same pixels, so one of them draws with another's passes`);
  });
}

export async function installed(bin, folder, what) {
  const store = tempDir('evidence');
  try {
    const [reply, rows] = await answered(bin, ['run'], { evidence: store.dir, packs: [], calls: [{ call: 'install_pack', id: PACK_ID, dir: folder }, { call: 'packs' }] }, 2, `deep-show run (install_pack: ${what})`, RUN_MS);
    const row = list(rows?.packs).filter(isObj).find((r) => r.pack === PACK_ID);
    return { what, outcome: String(reply?.outcome), version: String(reply?.version), issues: list(reply?.issues).filter(isObj), row, checkMs: reply?.check_ms };
  } finally { store.remove(); }
}
export function admittedProblems(got) {
  const problems = [];
  if (got.outcome !== 'installed' || got.version !== '1.0.0' || got.issues.length) problems.push(`the pack's check doesn't admit ${got.what} as ${PACK_ID}@1.0.0 with no issue: it answers ${got.outcome} at ${got.version}: ${brief(got.issues, 900)}`);
  else if (got.row?.state !== 'installed' || got.row?.checks !== 1) problems.push(`the store's row for ${PACK_ID} isn't installed after one check: ${brief(got.row)}`);
  return problems;
}
const errorsOf = (got) => got.issues.filter((i) => i.severity === undefined || i.severity === 'error');
export function refusedProblems(got, path, says) {
  if (got.outcome !== 'refused') return [`${got.what}: the pack's check answers ${got.outcome}, not refused`];
  const at = errorsOf(got).filter((i) => i.path === path);
  if (!at.length) return [`${got.what}: refused, but no error is at ${path}: ${brief(got.issues.map((i) => ({ code: i.code, path: i.path, what: i.what })), 900)}`];
  return at.some((i) => listedIn(i.what ?? '', [says]).length) ? [] : [`${got.what}: refused at ${path}, but the error doesn't name ${says}: ${brief(at.map((i) => i.what), 600)}`];
}
export const withoutTheName = (line, name) => line.replaceAll(new RegExp(`${escaped(name)}|${escaped(slug(name))}`, 'gi'), '<the listed name>');

const WORD = /[\p{L}\p{N}]+/gu;
const wordsOf = (written) => String(written).toLowerCase().match(WORD) ?? [];
export const slug = (name) => wordsOf(name).join('_');
export function listedIn(written, names) {
  const words = wordsOf(written);
  return names.filter((name) => {
    const run = wordsOf(name);
    return run.length > 0 && words.some((_, i) => run.every((w, k) => words[i + k] === w));
  });
}
export function namesList() {
  const read = readJson(join(REPO, NAMES_REL));
  if (read.error === 'missing') return { kinds: null, all: [], problems: [`${NAMES_REL} isn't there: the pack's check holds no list of names to refuse`] };
  if (read.error || !isObj(read.value)) return { kinds: null, all: [], problems: [`INVALID: ${NAMES_REL} is not a JSON object: ${read.error ?? brief(read.value, 80)}`] };
  const kinds = read.value;
  const problems = [];
  const unknown = Object.keys(kinds).filter((k) => !NAME_KINDS.includes(k));
  if (unknown.length) problems.push(`INVALID: ${NAMES_REL} holds ${unknown.join(', ')} beside ${NAME_KINDS.join(', ')}`);
  for (const kind of NAME_KINDS) {
    const names = kinds[kind];
    if (!Array.isArray(names) || names.length === 0) problems.push(`${NAMES_REL} lists no name under ${kind}, so the check refuses none of that kind`);
    else if (names.some((n) => typeof n !== 'string' || wordsOf(n).length === 0) || new Set(names.map(slug)).size !== names.length) problems.push(`INVALID: ${NAMES_REL}: ${kind} is not a list of different names, each with a letter or a digit`);
  }
  const all = problems.length ? [] : NAME_KINDS.flatMap((kind) => kinds[kind]);
  return { kinds, all, problems };
}
export function plantable(kinds, kind) {
  const name = list(kinds?.[kind]).findLast((n) => /^[A-Za-z0-9][A-Za-z0-9 .'-]*$/.test(n));
  if (!name) blocked(`${NAMES_REL} lists no name under ${kind} written in ASCII letters, digits, spaces, dots, hyphens and apostrophes, which is what a test plants as a look's ID`);
  return name;
}
export function namesGivenBy(looks, shared) {
  const given = [];
  for (const [id, look] of Object.entries(looks)) {
    given.push({ at: `looks/${id}`, written: id });
    for (const field of ['lines', 'fills']) for (const preset of Object.keys(isObj(look?.[field]) ? look[field] : {})) given.push({ at: `looks/${id}/${field}/${preset}`, written: preset });
    given.push({ at: `looks/${id}/preview/subject`, written: look?.preview?.subject ?? '' });
  }
  given.push({ at: `${SCENE_REL}: subject`, written: shared.subject }, { at: `${SCENE_REL}: 2d`, written: `${shared.flat.title} ${shared.flat.description}` }, { at: `${SCENE_REL}: 3d`, written: `${shared.deep.title} ${shared.deep.description}` });
  return given;
}

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
export function decodedPng(bytes) {
  if (!bytes.subarray(0, 8).equals(SIGNATURE)) blocked('a frame\'s final file is not a PNG');
  let at = 8, width = 0, height = 0, channels = 0;
  const data = [];
  while (at < bytes.length) {
    const length = bytes.readUInt32BE(at), type = bytes.toString('latin1', at + 4, at + 8), body = bytes.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') {
      width = body.readUInt32BE(0); height = body.readUInt32BE(4);
      channels = { 2: 3, 6: 4 }[body[9]] ?? 0;
      if (body[8] !== 8 || !channels || body[12] !== 0) blocked(`a frame's final PNG is not 8-bit RGB or RGBA without interlace (depth ${body[8]}, color type ${body[9]})`);
    } else if (type === 'IDAT') data.push(body);
    at += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(data)), stride = width * channels, rgb = new Uint8Array(width * height * 3), line = new Uint8Array(stride);
  let prior = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)], row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? line[i - channels] : 0, b = prior[i], c = i >= channels ? prior[i - channels] : 0;
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      const predicted = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][filter];
      line[i] = (row[i] + predicted) & 255;
    }
    for (let x = 0; x < width; x++) rgb.set(line.subarray(x * channels, x * channels + 3), (y * width + x) * 3);
    prior = line.slice();
  }
  return { width, height, rgb, hex: (x, y) => `#${[0, 1, 2].map((k) => rgb[(y * width + x) * 3 + k].toString(16).padStart(2, '0')).join('')}` };
}
const DARK_LUMA = 0.06;
export function litShare(image) {
  let lit = 0;
  for (let i = 0; i < image.rgb.length; i += 3) if ((0.2126 * image.rgb[i] + 0.7152 * image.rgb[i + 1] + 0.0722 * image.rgb[i + 2]) / 255 > DARK_LUMA) lit++;
  return lit / (image.width * image.height);
}
function colorsInside(image, box, inset = 2) {
  const counts = new Map();
  const [x0, y0, w, h] = box;
  for (let y = Math.ceil(y0 + inset); y + 1 <= y0 + h - inset; y++) for (let x = Math.ceil(x0 + inset); x + 1 <= x0 + w - inset; x++) {
    if (x < 0 || y < 0 || x >= image.width || y >= image.height) continue;
    const c = image.hex(x, y);
    counts.set(c, (counts.get(c) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1]);
}
export function pngSize(bytes) {
  return bytes.subarray(0, 8).equals(SIGNATURE) && bytes.toString('latin1', 12, 16) === 'IHDR' ? [bytes.readUInt32BE(16), bytes.readUInt32BE(20)] : null;
}
const isBox = (b) => Array.isArray(b) && b.length === 4 && b.every((n) => typeof n === 'number' && Number.isFinite(n)) && b[2] > 4 && b[3] > 4;

export function shippedStatus() {
  const read = readJson(join(REPO, SHIPPED_LOOK_REL));
  if (!isObj(read.value?.status)) blocked(`${SHIPPED_LOOK_REL} holds no status map`);
  return read.value.status;
}
function shownStatus(reply, look) {
  const report = reply?.status;
  return isObj(report) && report.shows === true ? { report, problems: [] } : { report: null, problems: [`${named(look, '3d')}: the scene binds status, and the reply says status doesn't show: ${brief(report, 300)}`] };
}
export function markProblems(reply, image, look, bound, status) {
  const what = named(look, '3d');
  const { report, problems } = shownStatus(reply, look);
  for (const { item, state } of report ? bound : []) {
    const color = String(status[state]).toLowerCase();
    const mark = list(report.marks).find((m) => m?.item === item);
    if (!mark || mark.state !== state || !isBox(mark.bounds)) { problems.push(`${what}: no ${state} mark is drawn on ${item}: ${brief(mark)}`); continue; }
    const [most] = colorsInside(image, mark.bounds);
    if (most?.[0] !== color) problems.push(`${what}: the ${state} mark on ${item} draws ${most?.[0] ?? 'no pixel'}, not the status color ${color}, exact`);
  }
  return problems;
}
export function legendProblems(reply, image, look, bound, status) {
  const what = named(look, '3d');
  const { report, problems } = shownStatus(reply, look);
  if (!report) return problems;
  const onScreen = [...new Set(bound.map((b) => b.state))];
  for (const state of onScreen) {
    const color = String(status[state]).toLowerCase();
    const entry = list(report.legend).find((e) => e?.state === state);
    if (!entry || !isBox(entry.swatch)) { problems.push(`${what}: ${state} is on screen and the legend has no entry for it: ${brief(report.legend, 300)}`); continue; }
    if (!text(entry.glyph) || !text(entry.word) || !isBox(entry.label)) problems.push(`${what}: the legend's ${state} entry lacks its glyph or its word: ${brief(entry, 300)}`);
    const off = colorsInside(image, entry.swatch).filter(([c]) => c !== color);
    if (off.length) problems.push(`${what}: the legend's ${state} swatch draws ${off[0][0]} on ${off.reduce((n, [, k]) => n + k, 0)} of its pixels, not the status color ${color}, exact`);
  }
  const others = list(report.legend).map((e) => e?.state).filter((state) => !onScreen.includes(state));
  if (others.length) problems.push(`${what}: the legend shows ${others.join(', ')}, which no mark on screen draws`);
  return problems;
}

const loadNow = () => loadavg()[0];
export async function judgedLimit(name, limit, runs, loads, machine) {
  const { judgeLimit } = await benchmark();
  const v = judgeLimit({ limit, runs, fingerprint: machine, loads });
  const line = `${name}: ${v.status}, runs ${runs.map((x) => (Number.isFinite(x) ? x.toFixed(3) : String(x))).join(', ')} against ${limit}, the load at each run's start and end ${loads.map((l) => `${l.start?.toFixed?.(1)}-${l.end?.toFixed?.(1)}`).join(', ')}${v.reason ? ` (${v.reason})` : ''}`;
  if (v.status === 'PASS') return { line, problems: [] };
  return { line, problems: [v.status === 'FAIL' ? line : `${v.status === 'BLOCKED' ? 'BLOCKED' : 'INCONCLUSIVE'}: ${line}`] };
}
export async function timingProblem(loads, machine) {
  const { judgeLimit } = await benchmark();
  const v = judgeLimit({ limit: 1, runs: loads.map(() => 0), fingerprint: machine, loads });
  return v.status === 'PASS' ? '' : String(v.reason ?? v.status);
}
export function budgetsFile() {
  const read = (() => { try { return { value: JSON.parse(budgetsText(join(REPO, 'benchmarks', 'budgets.json'))) }; } catch (error) { return { error: error.code === 'ENOENT' ? 'missing' : error.message }; } })();
  if (!Array.isArray(read.value?.tasks)) blocked(`benchmarks/budgets.json holds no tasks: ${read.error ?? ''}`);
  return read.value;
}
export function mergeBaseBudgets() {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
  const base = spawnSync('git', ['-C', REPO, 'merge-base', 'HEAD', 'origin/main'], { env, encoding: 'utf8' });
  if (base.status !== 0 || !base.stdout.trim()) blocked('git can\'t read this checkout\'s merge base with origin/main (git merge-base HEAD origin/main)');
  const held = budgetsShownAt(undefined, base.stdout.trim());
  if (held.status !== 0) blocked(`git can't read the merge base's benchmarks/budgets.json: ${held.stderr.trim().slice(0, 300)}`);
  return JSON.parse(held.stdout);
}
export async function validatedAgainst(current, base) {
  const { validateBudgets } = await benchmark();
  try { validateBudgets(current, base); return []; } catch (error) { return [`benchmarks/budgets.json doesn't pass the perf lane's validator against the merge base's: ${error.message}`]; }
}
export async function benchReport(command, timeoutMs) {
  const start = loadNow();
  const run = await child(process.execPath, command.slice(1), '', timeoutMs, childEnv());
  const end = loadNow();
  const shownAs = command.join(' ');
  if (run.signal === 'SIGKILL') inconclusive(`${shownAs} hadn't ended after ${Math.round(timeoutMs / 60_000)} minutes and was stopped`);
  if (run.status !== 0) return { report: null, problems: [`${shownAs} exits ${run.status ?? run.signal}: ${quiet(run.stderr).slice(-1200)}`] };
  let report = null;
  try { report = JSON.parse(run.stdout.split('\n').filter((l) => l.trim() !== '').at(-1)); } catch { report = null; }
  if (!isObj(report)) return { report: null, problems: [`${shownAs} prints no JSON report as its last line`] };
  return { report, problems: [], load: { start, end } };
}
export const p95 = (xs) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.ceil(0.95 * xs.length) - 1)];
export const median = (xs) => [...xs].sort((a, b) => a - b)[Math.max(0, Math.ceil(xs.length / 2) - 1)];

export function keptShot(name, bytes) {
  const folder = join(REPO, SHOTS_REL);
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, name), bytes);
  return sha256(bytes);
}
export function tasteRecord() {
  const read = readJson(TASTE);
  return read.error === 'missing' ? null : read.error ? { invalid: read.error } : read.value;
}
