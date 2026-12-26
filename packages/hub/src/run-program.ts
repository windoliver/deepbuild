import { execFile } from 'node:child_process';

export type Ran = { code: number | null; out: string; err: string };
export function ran(program: string, args: string[], options: { timeout: number; env?: NodeJS.ProcessEnv; maxBuffer?: number; cwd?: string }, input?: string): Promise<Ran | null> {
  return new Promise((done) => {
    const child = execFile(program, args, { encoding: 'utf8', env: process.env, ...options }, (error, out, err) => {
      if (error && (error as NodeJS.ErrnoException).code === 'ENOENT') return done(null);
      done({ code: error ? (typeof error.code === 'number' ? error.code : null) : 0, out: String(out), err: String(err) });
    });
    if (input === undefined) return;
    child.stdin?.on('error', () => undefined);
    child.stdin?.end(input);
  });
}
