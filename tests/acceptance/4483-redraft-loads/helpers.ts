import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { afterAll, expect } from 'vitest';

export const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = resolve(HERE, '..', '..', '..');
export const AC1 = 'AC1 #4483.0b77cdca';
export const WAIT_MINUTES = '60';
export const TIMEOUT = 7_200_000;

export const tilde = (text: string): string => text.split(homedir()).join('~');

export function builtHelper(): string {
  const args = ['cargo', 'build', '--release', '--locked', '-p', 'deep-supervisor'];
  const r = spawnSync(join(REPO, 'scripts', 'lease'), args, { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 28, env: { ...process.env, DEEP_LEASE_WAIT: process.env['DEEP_LEASE_WAIT'] ?? WAIT_MINUTES } });
  expect(r.status, tilde(`the supervisor's helper builds: scripts/lease ${args.join(' ')}: ${(r.stderr ?? '').slice(-2500)}`)).toBe(0);
  return join(resolve(REPO, process.env['CARGO_TARGET_DIR'] ?? 'target'), 'release', 'deep-supervisor');
}

const made: string[] = [];
const started: ChildProcess[] = [];
afterAll(() => {
  for (const child of started.splice(0)) child.kill('SIGKILL');
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

export function scratchDir(): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-4483-loads-')));
  made.push(dir);
  return dir;
}

export const hex = (text: string): string => Buffer.from(text, 'utf8').toString('hex');

export interface Holder { pid: number }

export async function processHoldingFileOpen(path: string, env: NodeJS.ProcessEnv): Promise<Holder> {
  const code = "const fs = require('node:fs'); fs.openSync(process.argv[1], 'w'); process.stdout.write('ready\\n'); process.stdin.resume();";
  const child = spawn(process.execPath, ['-e', code, path], { detached: true, stdio: ['pipe', 'pipe', 'ignore'], env });
  started.push(child);
  const [chunk] = (await once(child.stdout!, 'data')) as [Buffer];
  expect(String(chunk).trim(), 'the process holding the file open started').toBe('ready');
  return { pid: child.pid! };
}

export interface HelperServe {
  ask(line: string): Promise<string[]>;
  close(): void;
}

export function serveHelper(argv: readonly string[]): HelperServe {
  const child = spawn(argv[0]!, [...argv.slice(1)], { stdio: ['pipe', 'pipe', 'pipe'] });
  started.push(child);
  const lines = createInterface({ input: child.stdout! });
  const waiting: ((line: string) => void)[] = [];
  const queued: string[] = [];
  let stderr = '';
  child.stderr!.setEncoding('utf8').on('data', (text: string) => { stderr += text; });
  lines.on('line', (line) => {
    const take = waiting.shift();
    if (take) take(line);
    else queued.push(line);
  });
  const closed = new Promise<string>((done) => child.on('close', (code, signal) => done(`the helper ended (${code ?? signal}): ${stderr.slice(-1000)}`)));
  const nextLine = (): Promise<string> => {
    const ready = queued.shift();
    if (ready !== undefined) return Promise.resolve(ready);
    return Promise.race([new Promise<string>((done) => waiting.push(done)), closed.then((why) => Promise.reject(Error(why)))]);
  };
  return {
    async ask(line) {
      child.stdin!.write(`${line}\n`);
      const head = await nextLine();
      if (!head.startsWith('OK ')) return [head];
      const body: string[] = [];
      for (let k = Number(head.slice(3)); k > 0; k--) body.push(await nextLine());
      return [head, ...body];
    },
    close() {
      child.stdin!.end();
    },
  };
}
