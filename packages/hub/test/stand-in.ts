import { spawn, type ChildProcess } from 'node:child_process';
import { afterAll } from 'vitest';

const procs: ChildProcess[] = [];
afterAll(() => { for (const p of procs) p.kill('SIGTERM'); });

export function idleAgent(): ChildProcess {
  const agent = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
  procs.push(agent);
  return agent;
}
