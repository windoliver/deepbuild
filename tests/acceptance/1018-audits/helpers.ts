import { execFileSync } from 'node:child_process';
import { readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { open, settled, shownReading, startHub, stop, stopHub, writes, type ClaimRead, type Hub, type Reading, type RunRead, type Trees, type Worker } from '../1018/helpers.ts';

export const FIXED_CART = 'export interface Cart { items: number[]; discount: number }\nexport function total(cart: Cart): number {\n  return cart.items.reduce((a, b) => a + b, 0) - cart.discount;\n}\n';

export interface Audit { rate: number; seed: number }

export function withAudit(w: Trees, audit: Audit): Trees {
  const file = join(w.root, 'config.json');
  const config = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
  writeFileSync(file, `${JSON.stringify({ ...config, audit }, null, 2)}\n`);
  return w;
}

const gitIn = (cwd: string, args: string[]): string => execFileSync('git', ['-c', 'user.name=dh1018', '-c', 'user.email=dh1018@example.invalid', ...args], {
  cwd, encoding: 'utf8', env: Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_'))),
}).trim();

export function linkCommitted(w: Trees, link: string, target: string): Trees {
  symlinkSync(target, join(w.repo, link));
  gitIn(w.repo, ['add', link]);
  gitIn(w.repo, ['commit', '-q', '-m', `${link} links to ${target}`]);
  for (const tree of w.trees) gitIn(tree, ['merge', '-q', '--ff-only', 'main']);
  return { ...w, base: gitIn(w.repo, ['rev-parse', 'HEAD']) };
}

export async function scenario<T>(world: Trees, plant: string | undefined, steps: (hub: Hub, w: Trees) => Promise<T>): Promise<T> {
  const hub = await startHub(world, { plant });
  try {
    return await steps(hub, world);
  } finally {
    await stopHub(hub);
  }
}

export async function openAll(hub: Hub, w: Trees, prompt: string): Promise<Worker[]> {
  const workers: Worker[] = [];
  for (const tree of w.trees) workers.push(await open(hub, w, tree, prompt));
  return workers;
}

export async function claimsOneByOne(hub: Hub, w: Trees, workers: Worker[], files: Record<string, string>, timeoutMs?: number): Promise<Reading> {
  let reading: Reading | undefined;
  for (const [i, k] of workers.entries()) {
    await writes(k, files);
    await stop(k);
    reading = await settled(hub, w, workers.slice(0, i + 1), timeoutMs);
  }
  return reading!;
}

export const ownRuns = (r: Reading, c: ClaimRead, check: string): RunRead[] => r.runs.filter((x) => x.claim === c.claim && x.check === check);

export const latestText = (c: ClaimRead): string => `${JSON.stringify(c.verdicts.at(-1)?.data ?? null)}\n${c.line}`;

export const claimsShown = (r: Reading): string => shownReading(r).slice(0, 6000);
