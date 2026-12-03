import { spawn, type ChildProcessByStdio } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import type { Readable, Writable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { Digest, type DigestState } from './digest.js';

interface Continued { state: DigestState; sha256: string }
interface Waiting { resolve: (line: string) => void; reject: (error: Error) => void }
interface Pipe { ref(): void; unref(): void }
const BATCH = 1 << 20;

function helper(): string {
  const program = process.platform === 'win32' ? 'deep-evidence.exe' : 'deep-evidence';
  const shipped = fileURLToPath(new URL(`./${program}`, import.meta.url));
  if (existsSync(shipped)) return shipped;
  const repo = fileURLToPath(new URL('../../../', import.meta.url));
  try {
    const pkg = createRequire(join(repo, 'package.json')).resolve(`@deepbuild/deep-hook-${process.platform}-${process.arch}/package.json`);
    const platform = join(dirname(pkg), 'bin', program);
    if (existsSync(platform)) return platform;
  } catch { }
  const built = ['release', 'debug'].map((p) => join(repo, 'target', p, program)).filter((p) => existsSync(p));
  if (!built.length) throw Error(`no deep-evidence is built under ${join(repo, 'target')}; run cargo build -p deep-evidence first`);
  return built.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0]!;
}

let running: { child: ChildProcessByStdio<Writable, Readable, null>; waiting: Waiting[] } | undefined;

function ask(header: string, tail: Uint8Array, data: Uint8Array): Promise<string> {
  if (!running) {
    const child = spawn(helper(), [], { stdio: ['pipe', 'pipe', 'inherit'] });
    const started = { child, waiting: [] as Waiting[] };
    let buffer = '';
    const stop = (error: Error): void => {
      if (running === started) running = undefined;
      for (const w of started.waiting.splice(0)) w.reject(error);
    };
    child.stdout.setEncoding('latin1').on('data', (chunk: string) => {
      buffer += chunk;
      for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
        const line = buffer.slice(0, i);
        buffer = buffer.slice(i + 1);
        started.waiting.shift()?.resolve(line);
      }
      if (!started.waiting.length) (child.stdout as unknown as Pipe).unref();
    });
    child.on('error', stop);
    child.on('exit', (code, signal) => stop(Error(`deep-evidence exited ${code ?? signal}`)));
    child.stdin.on('error', () => undefined);
    child.unref();
    (child.stdin as unknown as Pipe).unref();
    running = started;
  }
  const { child, waiting } = running;
  return new Promise((resolve, reject) => {
    waiting.push({ resolve, reject });
    (child.stdout as unknown as Pipe).ref();
    child.stdin.write(`${header} ${tail.length} ${data.length}\n`);
    child.stdin.write(tail);
    child.stdin.write(data);
  });
}

async function extend(state: DigestState, data: Uint8Array): Promise<Continued> {
  const words = state.words.map((w) => w.toString(16)).join(',');
  const answer = await ask(`sha ${words} ${state.bytes}`, Buffer.from(state.tail, 'base64'), data);
  const [hex, bytes, tail, sha256] = answer.split(' ');
  if (!hex || hex === 'error') throw Error(answer.slice(6) || 'deep-evidence gave no answer');
  return { state: { words: hex.split(',').map((w) => parseInt(w, 16)), bytes: Number(bytes), tail: Buffer.from(tail!, 'hex').toString('base64') }, sha256: sha256! };
}

let queue = Promise.resolve();
/** Continue a verified prefix while holding at most one batch of incoming chunks and the helper's SHA state. */
export function continueDigest(state: DigestState | undefined, bytes: AsyncIterable<Uint8Array>): Promise<Continued> {
  const run = queue.then(async () => {
    let at = new Digest(state).state();
    let done: Continued | undefined;
    let held: Uint8Array[] = [], size = 0;
    const flush = async () => { done = await extend(at, Buffer.concat(held, size)); at = done.state; held = []; size = 0; };
    for await (const chunk of bytes) {
      held.push(chunk); size += chunk.length;
      if (size >= BATCH) await flush();
    }
    if (size || !done) await flush();
    return done!;
  });
  queue = run.then(() => undefined, () => undefined);
  return run;
}
