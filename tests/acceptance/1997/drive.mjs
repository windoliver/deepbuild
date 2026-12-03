import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const HERE = join(REPO, 'tests/acceptance/1997');
const TARGET = join(REPO, 'target/acceptance-1997');
const MINUTE = 60_000;

export const blocked = (why) => { throw Error(`BLOCKED: ${why}`); };
export const inconclusive = (why) => { throw Error(`INCONCLUSIVE: ${why}`); };
const tail = (text, n = 3000) => String(text ?? '').trim().slice(-n);

const started = new Set();
process.on('exit', () => { for (const pid of started) try { process.kill(-pid, 'SIGKILL'); } catch {} });

const env = () => ({ ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0', CARGO_TERM_COLOR: 'never' });

export function run(command, args, { minutes = 60, cwd = REPO, input } = {}) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd, env: env(), detached: true, stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'] });
    let stdout = '', stderr = '', cut = false;
    if (child.pid) started.add(child.pid);
    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.on('data', (d) => { stderr += d; });
    if (input !== undefined) child.stdin.end(input);
    const bound = setTimeout(() => { cut = true; try { process.kill(-child.pid, 'SIGTERM'); } catch {} }, minutes * MINUTE);
    child.on('error', (e) => { clearTimeout(bound); resolve({ status: null, stdout, stderr: e.message, cut }); });
    child.on('close', (status) => { clearTimeout(bound); started.delete(child.pid); resolve({ status, stdout, stderr, cut }); });
  });
}

export async function throttled(args, minutes) {
  const r = await run(process.execPath, ['scripts/throttle.mjs', 'build', '--wait', '20', '--', 'cargo', ...args], { minutes });
  if (r.cut) inconclusive(`cargo ${args.join(' ')} ran past ${minutes} min and was stopped`);
  if (/^INCONCLUSIVE no grant/m.test(r.stdout + r.stderr)) inconclusive(`cargo ${args.join(' ')}: no build grant within 20 min`);
  if (r.status !== 0) blocked(`cargo ${args.join(' ')} exited ${r.status}:\n${tail(r.stderr)}`);
  return r;
}

function layProbe(name) {
  const copy = join(TARGET, name);
  const put = (path, text) => {
    const to = join(copy, path);
    mkdirSync(dirname(to), { recursive: true });
    if (!existsSync(to) || readFileSync(to, 'utf8') !== text) writeFileSync(to, text);
  };
  const manifest = readFileSync(join(HERE, name, 'Cargo.toml'), 'utf8').replaceAll('"../../../../crates/', '"../../../crates/');
  put('Cargo.toml', manifest);
  for (const file of ['src/main.rs', 'src/lib.rs']) if (existsSync(join(HERE, name, file))) put(file, readFileSync(join(HERE, name, file), 'utf8'));
  if (!existsSync(join(copy, 'Cargo.lock'))) put('Cargo.lock', readFileSync(join(REPO, 'Cargo.lock'), 'utf8'));
  return join(copy, 'Cargo.toml');
}

const built = new Map();
export async function probeBinary(name, triple = null) {
  const key = `${name}/${triple ?? 'host'}`;
  if (!built.has(key)) built.set(key, (async () => {
    const manifest = layProbe(name);
    const args = ['build', '--release', '--bin', `acceptance-1997-${name}`, '--manifest-path', manifest, '--target-dir', join(TARGET, 'out'), ...(triple ? ['--target', triple] : [])];
    await throttled(args, 50);
    return join(TARGET, 'out', ...(triple ? [triple] : []), 'release', `acceptance-1997-${name}`);
  })());
  return built.get(key);
}

export async function probe(name, { triple = null, arch = null } = {}) {
  const bin = await probeBinary(name, triple);
  const r = arch ? await run('arch', [`-${arch}`, bin], { minutes: 5 }) : await run(bin, [], { minutes: 5 });
  if (r.status !== 0) blocked(`${name} probe${arch ? ` under arch -${arch}` : ''} exited ${r.status}:\n${tail(r.stderr)}`);
  const line = r.stdout.trim().split('\n').at(-1);
  try { return { text: line, json: JSON.parse(line) }; } catch { return blocked(`${name} probe printed no JSON line: ${tail(r.stdout, 500)}`); }
}

export async function wasmTable() {
  const manifest = layProbe('table');
  await throttled(['build', '--release', '--lib', '--manifest-path', manifest, '--target-dir', join(TARGET, 'out'), '--target', 'wasm32-unknown-unknown'], 50);
  const file = join(TARGET, 'out', 'wasm32-unknown-unknown', 'release', 'acceptance_1997_table.wasm');
  const module = new WebAssembly.Module(readFileSync(file));
  const asked = WebAssembly.Module.imports(module);
  if (asked.length) blocked(`the wasm32 table asks for imports: ${asked.map((i) => `${i.module}.${i.name}`).join(', ')}`);
  const { exports } = new WebAssembly.Instance(module, {});
  const ptr = exports.table_ptr(), len = exports.table_len();
  return Buffer.from(new Uint8Array(exports.memory.buffer, ptr, len)).toString('utf8');
}

export async function canvasLint(root = REPO, targetDir = join(TARGET, 'lint')) {
  const r = await new Promise((resolve) => {
    const child = spawn(process.execPath, ['scripts/throttle.mjs', 'build', '--wait', '20', '--', process.execPath, join(REPO, 'scripts/canvas-lint.mjs'), '--root', root], { cwd: REPO, detached: true, env: { ...env(), CARGO_TARGET_DIR: targetDir }, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    if (child.pid) started.add(child.pid);
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    const bound = setTimeout(() => { try { process.kill(-child.pid, 'SIGTERM'); } catch {} resolve({ cut: true, out }); }, 55 * MINUTE);
    child.on('close', (status) => { clearTimeout(bound); started.delete(child.pid); resolve({ status, out }); });
  });
  if (r.cut) inconclusive('the canvas lint ran past 55 min and was stopped');
  if (/^INCONCLUSIVE no grant/m.test(r.out)) inconclusive('the canvas lint: no build grant within 20 min');
  return r.out.split('\n');
}

export function plantedTree(file, source) {
  const dir = mkdtempSync(join(tmpdir(), 'deep-1997-lint-'));
  for (const part of ['Cargo.toml', 'Cargo.lock', '.cargo', 'lint', 'crates', 'vendor', 'rust-toolchain.toml']) cpSync(join(REPO, part), join(dir, part), { recursive: true, filter: (p) => !p.includes('/target/') });
  const path = join(dir, file);
  const text = readFileSync(path, 'utf8').replace(/\n*$/, '\n\n');
  writeFileSync(path, `${text}${source}`);
  return { root: dir, before: text.split('\n').length - 1 };
}

export function mergeBase() {
  const r = spawnSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8' });
  if (r.status !== 0) blocked(`git merge-base HEAD origin/main: ${r.stderr.trim()}`);
  const head = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: REPO, encoding: 'utf8' }).stdout.trim();
  return { base: r.stdout.trim(), head };
}

export function baseCheckout(commit) {
  const dir = join(TARGET, `base-${commit.slice(0, 12)}`);
  if (existsSync(join(dir, 'Cargo.toml'))) return dir;
  mkdirSync(dir, { recursive: true });
  const r = spawnSync('sh', ['-c', `git archive --format=tar ${commit} | tar -x -C "${dir}"`], { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 26 });
  if (r.status !== 0) blocked(`git archive ${commit}: ${tail(r.stderr)}`);
  return dir;
}

export async function deepGpu(checkout = REPO, targetDir = join(REPO, 'target')) {
  const r = await run(process.execPath, [join(REPO, 'scripts/throttle.mjs'), 'build', '--wait', '20', '--', 'cargo', 'build', '--locked', '--bin', 'deep-gpu', '--target-dir', targetDir], { cwd: checkout, minutes: 55 });
  if (r.cut) inconclusive('cargo build --bin deep-gpu ran past 55 min and was stopped');
  if (/^INCONCLUSIVE no grant/m.test(r.stdout + r.stderr)) inconclusive('cargo build --bin deep-gpu: no build grant within 20 min');
  if (r.status !== 0) blocked(`cargo build --bin deep-gpu exited ${r.status}:\n${tail(r.stderr)}`);
  return join(targetDir, 'debug', 'deep-gpu');
}

export async function view3d(bin, call, checkout = REPO) {
  const out = mkdtempSync(join(tmpdir(), 'deep-1997-gpu-'));
  const r = await run(bin, ['run'], { cwd: checkout, minutes: 30, input: `${JSON.stringify({ out, calls: [call] })}\n` });
  if (r.cut) inconclusive('deep-gpu run passed 30 min and was stopped');
  if (r.status !== 0) blocked(`deep-gpu run exited ${r.status}: ${tail(r.stderr)}`);
  const answer = JSON.parse(r.stdout.trim().split('\n')[0]);
  const reply = answer.replies?.[0];
  if (!answer.ok || !reply || reply.code) {
    const why = JSON.stringify(answer).slice(0, 1500);
    if (/no_adapter|no_gpu|unsupported|INCONCLUSIVE/.test(why)) inconclusive(`deep-gpu could not draw: ${why}`);
    blocked(`deep-gpu refused the view3d call: ${why}`);
  }
  return { out, frames: reply.frames };
}

export const readTarget = (out, hash, ext) => readFileSync(join(out, `${hash}.${ext}`));
