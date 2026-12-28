import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { accessSync, constants, copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = resolve(HERE, '..', '..', '..');
export const FIXTURES = join(HERE, 'fixtures');
export const FILE_MS = 18 * 60_000;

const supplied = process.env.DEEP_BIN_DIR;
export const binary = (name) => join(supplied === undefined ? join(REPO, 'target', 'debug') : resolve(supplied), name);

export function buildBinaries(names, cwd = REPO, env = process.env) {
  for (const name of names) {
    if (supplied === undefined || cwd !== REPO) {
      const run = spawnSync('cargo', ['build', '--locked', '--bin', name], { cwd, env, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
      if (run.error || run.status !== 0) throw Error(`BLOCKED: cargo build --locked --bin ${name} in ${cwd} failed: ${run.error?.message ?? run.stderr.slice(-3000)}`);
    }
  }
  const bins = cwd === REPO ? names.map(binary) : names.map((name) => join(env.CARGO_TARGET_DIR ?? join(cwd, 'target'), 'debug', name));
  for (const bin of bins) {
    try { accessSync(bin, constants.X_OK); } catch { throw Error(`BLOCKED: ${bin} is missing or not executable`); }
  }
  return bins;
}

const made = [];
const started = new Set();
process.on('exit', () => {
  for (const child of started) try { if (child.pid && child.exitCode === null && child.signalCode === null) process.kill(child.pid, 'SIGKILL'); } catch { }
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

export function tempDir(tag) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), `deep-2061-${tag}-`)));
  made.push(dir);
  return dir;
}

const fixtureBytes = (name) => readFileSync(join(FIXTURES, name));
export const fixtureDoc = (name) => JSON.parse(fixtureBytes(`${name}.json`).toString('utf8'));
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

export function evidenceStore(dir) {
  const evidence = join(dir, 'store', 'evidence');
  mkdirSync(evidence, { recursive: true });
  const fileOf = (sha) => join(evidence, sha.slice(0, 2), sha.slice(2));
  return {
    evidence,
    put(name) {
      const bytes = fixtureBytes(name);
      const sha = sha256(bytes);
      mkdirSync(dirname(fileOf(sha)), { recursive: true });
      writeFileSync(fileOf(sha), bytes);
      return sha;
    },
    overwrite(sha, name) {
      writeFileSync(fileOf(sha), fixtureBytes(name));
    },
    placeAt(name, path) {
      const target = resolve(evidence, path.slice(0, 2), path.slice(2));
      mkdirSync(dirname(target), { recursive: true });
      copyFileSync(join(FIXTURES, name), target);
      return target;
    },
  };
}

const SESSION = 'sess-2061';
const DOC = '01JB7D00000000000000002061';

export function world(evidence, extra = {}) {
  return {
    evidence,
    sessions: { [SESSION]: { thread: 'thread-2061', name: 'Claude Code: terminal tab', process: { pid: 0, start: 0 } } },
    record: {},
    panels: { main: { rect: [0, 0, 800, 600] } },
    docs: { [DOC]: { panel: 'main' } },
    ...extra,
  };
}

export const brief = (v, n = 600) => (JSON.stringify(v) ?? String(v)).slice(0, n);

export async function startHelper(shape, bin = binary('deep-show')) {
  const child = spawn(bin, ['canvas'], { cwd: REPO, stdio: ['pipe', 'pipe', 'pipe'] });
  started.add(child);
  let said = '';
  child.stderr.setEncoding('utf8').on('data', (d) => { said = (said + d).slice(-2000); });
  child.stdin.on('error', () => undefined);
  const waiting = [];
  createInterface({ input: child.stdout, crlfDelay: Infinity }).on('line', (line) => {
    let value;
    try { value = JSON.parse(line); } catch { value = { ok: false, code: 'bad_output', line: line.slice(0, 600) }; }
    waiting.shift()?.(value);
  });
  let exit = null;
  const gone = () => {
    exit ??= { code: child.exitCode, signal: child.signalCode };
    const wake = () => { for (const w of waiting.splice(0)) w({ ok: false, code: 'canvas_core_exited', said: said.trim() }); };
    if (child.stderr.readableEnded) return wake();
    setTimeout(wake, 500).unref();
    child.stderr.once('end', wake);
  };
  child.once('exit', gone);
  child.once('error', gone);
  const send = (line) => new Promise((done) => {
    if (exit) return done({ ok: false, code: 'canvas_core_exited', said: said.trim() });
    waiting.push(done);
    child.stdin.write(`${JSON.stringify(line)}\n`);
  });
  const set = await send({ world: shape });
  const helper = {
    pid: child.pid,
    world: set,
    alive: () => !exit && child.exitCode === null && child.signalCode === null,
    call: (call) => send({ call }),
    show: (document) => send({ call: { call: 'deep_show', session: SESSION, doc: DOC, document, include: ['issues', 'pixels'] } }),
    tableImport: (path) => send({ call: { call: 'table_import', path, key: 'key', session: SESSION } }),
    values: (paths, at) => send({ call: { call: 'deep_query', session: SESSION, doc: DOC, paths, at } }),
    frames: (count, step) => send({ call: { call: 'frames', doc: DOC, count, from: '0s', step, pixels: true } }),
    close() {
      try { if (helper.alive() && child.pid) process.kill(child.pid, 'SIGKILL'); } catch { }
    },
  };
  return helper;
}

export const issuesOf = (answer) => (Array.isArray(answer?.reply?.issues) ? answer.reply.issues : []);
export const issueAt = (answer, code, path) => issuesOf(answer).find((i) => i.code === code && i.path === path);
export const listed = (issues) => issues.map((i) => `${i.code} at ${i.path}`).join('; ') || 'no issue';
