import { spawn, spawnSync, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createHash } from 'node:crypto';
import { accessSync, constants, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type JsonObject = { [key: string]: Json };

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const SUPPLIED = process.env['DEEP_BIN_DIR'];
export const CORE_BIN = join(SUPPLIED === undefined ? join(REPO, 'target', 'debug') : resolve(SUPPLIED), 'deep-show');
const ANSWER_MS = 10 * 60_000;

export const isObject = (v: unknown): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const sha256 = (bytes: string | Buffer): string => createHash('sha256').update(bytes).digest('hex');

export function suppliedCore(): boolean {
  return SUPPLIED !== undefined;
}

export function coreBinary(): string {
  if (SUPPLIED === undefined) {
    const built = spawnSync('cargo', ['build', '--locked', '--bin', 'deep-show'], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    if (built.error || built.status !== 0) throw Error(`BLOCKED: cargo build --locked --bin deep-show failed: ${built.error?.message ?? built.stderr.slice(-3000)}`);
  }
  try { accessSync(CORE_BIN, constants.X_OK); } catch { throw Error(`BLOCKED: no canvas core at ${CORE_BIN}`); }
  return CORE_BIN;
}

export function coreDigest(): string {
  return sha256(readFileSync(CORE_BIN));
}

function coreEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(process.env)) if (!/^(DEEP_|GIT_)/.test(k) && k !== 'NODE_OPTIONS') env[k] = v;
  return env;
}

export interface Core {
  evidence: string;
  send(line: JsonObject, what: string): Promise<JsonObject>;
  close(): Promise<void>;
}

export function openCore(): Core {
  const tmp = realpathSync(mkdtempSync('/tmp/dh4213p-'));
  const evidence = join(tmp, 'evidence');
  mkdirSync(evidence);
  const child: ChildProcessWithoutNullStreams = spawn(CORE_BIN, ['canvas'], { cwd: REPO, env: coreEnv(), stdio: ['pipe', 'pipe', 'pipe'] });
  let said = '';
  child.stderr.setEncoding('utf8').on('data', (d: string) => { said = (said + d).slice(-2000); });
  child.stdin.on('error', () => undefined);
  const waiting = new Map<string, (answer: JsonObject) => void>();
  createInterface({ input: child.stdout }).on('line', (text) => {
    let answer: JsonObject;
    try { answer = JSON.parse(text) as JsonObject; } catch { answer = { ok: false, code: 'bad_output', text: text.slice(0, 600) }; }
    const key = JSON.stringify(isObject(answer) ? answer['id'] ?? null : null);
    const wake = waiting.get(key);
    if (wake) { waiting.delete(key); wake(answer); }
  });
  const ended = new Promise<void>((done) => { child.once('exit', () => done()); child.once('error', () => done()); });
  void ended.then(() => { for (const [key, wake] of waiting) { waiting.delete(key); wake({ ok: false, code: 'canvas_core_exited', said: said.trim() }); } });
  const stop = (): void => { try { if (child.exitCode === null && child.signalCode === null && child.pid) process.kill(child.pid, 'SIGKILL'); } catch { return; } };
  let next = 0;
  return {
    evidence,
    send(line, what) {
      const id = ++next;
      const answer = new Promise<JsonObject>((done) => {
        if (child.exitCode !== null || child.signalCode !== null) return done({ ok: false, code: 'canvas_core_exited', said: said.trim() });
        waiting.set(JSON.stringify(id), done);
        child.stdin.write(`${JSON.stringify({ ...line, id })}\n`);
      });
      let timer: NodeJS.Timeout | undefined;
      // deadline: turns a core that never answers a line into a result that names the line.
      const late = new Promise<never>((_, fail) => { timer = setTimeout(() => { stop(); fail(Error(`INCONCLUSIVE: the canvas core gave no answer to ${what} in ${ANSWER_MS / 60_000} minutes`)); }, ANSWER_MS); });
      return Promise.race([answer, late]).finally(() => clearTimeout(timer));
    },
    async close() {
      stop();
      await ended;
      rmSync(tmp, { recursive: true, force: true });
    },
  };
}
