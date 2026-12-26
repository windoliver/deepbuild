import { spawn, type ChildProcessByStdio } from 'node:child_process';
import type { Readable, Writable } from 'node:stream';
import { workerData, type MessagePort } from 'node:worker_threads';

interface Job { header: string; size: number; input?: SharedArrayBuffer }
const { program, rules, signal, port } = workerData as { program: string; rules: string; signal: Int32Array; port: MessagePort };
let input: SharedArrayBuffer = workerData.input;
let output: SharedArrayBuffer = workerData.output;
let outputView = new Uint8Array(output);
let grown = false;
let child: ChildProcessByStdio<Writable, Readable, null> | undefined;
let expecting: ('rules' | 'answer')[] = [];
let head: Buffer[] = [];
let line: string | undefined;
let length = 0;
let got = 0;

function answer(message: { line?: string; length?: number; error?: string }): void {
  port.postMessage({ ...message, ...(grown && { output }) });
  grown = false;
  Atomics.store(signal, 0, 1);
  Atomics.notify(signal, 0);
}

function finished(done: string): void {
  if (expecting.shift() === 'rules') {
    if (done.startsWith('error')) stop(`deep-evidence refused the pattern rules: ${done.slice(6)}`);
    return;
  }
  if (done.startsWith('error')) answer({ error: done.slice(6) });
  else answer({ line: done, length });
}

function read(chunk: Buffer): void {
  for (let at = 0; ;) {
    if (line === undefined) {
      const newline = chunk.indexOf(10, at);
      if (newline < 0) { if (at < chunk.length) head.push(chunk.subarray(at)); return; }
      head.push(chunk.subarray(at, newline));
      at = newline + 1;
      line = Buffer.concat(head).toString('latin1');
      head = [];
      length = line.startsWith('error') ? 0 : Number(line.slice(0, line.indexOf(' ') >>> 0));
      got = 0;
      if (length > output.byteLength) {
        output = new SharedArrayBuffer(Math.max(length, 2 * output.byteLength));
        outputView = new Uint8Array(output);
        grown = true;
      }
    }
    const take = Math.min(length - got, chunk.length - at);
    outputView.set(chunk.subarray(at, at + take), got);
    got += take;
    at += take;
    if (got < length) return;
    const done = line;
    line = undefined;
    finished(done);
  }
}

function stop(reason: string): void {
  const pending = expecting.includes('answer');
  child?.kill();
  child = undefined;
  expecting = [];
  [head, line] = [[], undefined];
  if (pending) answer({ error: reason });
}

function start(): ChildProcessByStdio<Writable, Readable, null> {
  const started = spawn(program, [], { stdio: ['pipe', 'pipe', 'inherit'] });
  const gone = (reason: string) => { if (child === started) stop(reason); };
  started.on('error', (error) => gone(error.message));
  started.on('exit', (code, killed) => gone(`deep-evidence exited ${code ?? killed}`));
  started.stdin.on('error', () => undefined);
  started.stdout.on('data', read);
  started.stdin.write(`rules ${Buffer.byteLength(rules)}\n${rules}`);
  expecting.push('rules');
  return child = started;
}

port.on('message', (job: Job | 'stuck') => {
  if (job === 'stuck') { child?.kill('SIGKILL'); port.close(); return; }
  if (job.input) input = job.input;
  const helper = child ?? start();
  expecting.push('answer');
  helper.stdin.write(job.header);
  helper.stdin.write(Buffer.from(input, 0, job.size));
});
start();
