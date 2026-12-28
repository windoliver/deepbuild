import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { REPO, type Hub } from '../29/h-d.ts';
import { checkFile, NODE, requirement, type Ran, World } from '../1331/helpers.ts';

export const AC = {
  model: '#4415.a2982afc',
  window: '#4415.08253b1a',
  moved: '#4415.dc9bed8e',
  crash: '#4415.c75a6e33',
} as const;

export const own = (n: number) => requirement('R1', `x${n} works`, checkFile(`own${n}`));

interface Inside { env(): NodeJS.ProcessEnv; startHub(): Promise<Hub> }
const inside = (w: World): Inside => w as unknown as Inside;

const childrenOf = (pid: number): Promise<number[]> => new Promise((resolve) => execFile('pgrep', ['-P', String(pid)], (_e, out) => resolve(out.split('\n').filter(Boolean).map(Number))));

export async function crashHub(w: World): Promise<void> {
  const kids = await childrenOf(w.hub.pid);
  for (const pid of [w.hub.pid, ...kids]) try { process.kill(pid, 'SIGKILL'); } catch { continue; }
}

export async function restartHub(w: World): Promise<void> {
  await w.hub.exit;
  w.hub = await inside(w).startHub();
}

export async function secondWorktree(w: World): Promise<string> {
  const at = join(w.tmp, 'second');
  await w.git(w.checkout, 'worktree', 'add', '-q', '--detach', at, 'origin/main');
  return at;
}

export function landFrom(w: World, dir: string): Promise<Ran> {
  return w.deep(['land', '--repo', dir, '--json']);
}

export function watchStatusIn(w: World, dir: string): Promise<{ code: number | null; out: string }> {
  return new Promise((resolve) => execFile(NODE, [join(REPO, 'scripts/main-watch.mjs'), 'status'], { cwd: dir, env: inside(w).env(), encoding: 'utf8' },
    (e, out, err) => resolve({ code: e ? (typeof e.code === 'number' ? e.code : 1) : 0, out: `${out}${err}` })));
}
