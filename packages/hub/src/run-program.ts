import { execFile, type ChildProcess } from 'node:child_process';

export type Ran = { code: number | null; out: string; err: string };
const END_MS = 3000;
const running = new Set<ChildProcess>();
let ending = false;
export function ran(program: string, args: string[], options: { timeout: number; env?: NodeJS.ProcessEnv; maxBuffer?: number; cwd?: string }, input?: string): Promise<Ran | null> {
  return new Promise((done) => {
    if (ending) return done(null);
    const child = execFile(program, args, { encoding: 'utf8', env: process.env, ...options }, (error, out, err) => {
      running.delete(child);
      if (error && (error as NodeJS.ErrnoException).code === 'ENOENT') return done(null);
      done({ code: error ? (typeof error.code === 'number' ? error.code : null) : 0, out: String(out), err: String(err) });
    });
    running.add(child);
    if (input === undefined) return;
    child.stdin?.on('error', () => undefined);
    child.stdin?.end(input);
  });
}
const ended = (child: ChildProcess): boolean => child.exitCode !== null || child.signalCode !== null;
export async function endRunning(): Promise<void> {
  ending = true;
  const children = [...running];
  const exits = children.map((child) => new Promise<void>((done) => { if (ended(child)) return done(); child.once('exit', () => done()); child.once('close', () => done()); }));
  for (const child of children) child.kill('SIGTERM');
  let timer: NodeJS.Timeout | undefined;
  await Promise.race([Promise.all(exits), new Promise<void>((done) => { timer = setTimeout(done, END_MS); })]);
  clearTimeout(timer);
  for (const child of children) if (!ended(child)) child.kill('SIGKILL');
  await Promise.all(exits);
}
