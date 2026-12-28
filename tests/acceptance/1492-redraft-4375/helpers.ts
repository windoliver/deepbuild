import { spawn, spawnSync, type ChildProcessByStdio } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import type { Readable, Writable } from 'node:stream';
import { fileURLToPath } from 'node:url';

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const sleep = (ms: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms); });
export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type Line = { [key: string]: Json };
export type TreeNode = { kind: string; text?: string; children?: TreeNode[] };

let built: string | undefined;
export function appWithRuntime(): string {
  if (built) return built;
  const r = spawnSync('cargo', ['build', '--release', '--locked', '-p', 'deep-panel-runtime', '-p', 'deep-app', '--features', 'deep-app/panel-check', '--message-format=json'], { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 30 });
  if (r.status !== 0) throw new Error(`BLOCKED: cargo build --release --locked -p deep-panel-runtime -p deep-app --features deep-app/panel-check failed: ${(r.stderr ?? '').trim().split('\n').slice(-3).join(' | ')}`);
  const found = r.stdout.split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l) as { reason?: string; executable?: string; target?: { name: string; kind: string[] } })
    .find((m) => m.reason === 'compiler-artifact' && m.executable && m.target?.name === 'deep-app' && m.target.kind.includes('bin'));
  if (!found?.executable) throw new Error('BLOCKED: cargo built no deep-app binary');
  return (built = found.executable);
}

export interface Drawn { id: string; before: string; after: string; dir: string }

export function writeTimerPanel(changeAt: number): Drawn {
  const tag = () => randomBytes(5).toString('hex');
  const before = `before-${tag()}`, after = `after-${tag()}`;
  const dir = mkdtempSync(join(tmpdir(), 'deep-1492-'));
  writeFileSync(join(dir, 'main.js'), `import { View, div } from "@deepbuild/panel";

export default class Idle extends View {
  init(_props, cx) {
    this.ticks = 0;
    cx.timer.every(1000, () => { this.ticks += 1; cx.notify(); });
  }

  render() {
    const changed = ${changeAt} > 0 && this.ticks >= ${changeAt};
    return div().size_full().child(changed ? ${JSON.stringify(after)} : ${JSON.stringify(before)});
  }
}
`);
  return { id: dir, before, after, dir };
}

export interface Served {
  child: ChildProcessByStdio<Writable, Readable, null>;
  lines: { at: number; line: Line }[];
  send(command: Line, ms?: number): Promise<Line>;
  stop(): void;
}

export function childPids(pid: number): number[] {
  return spawnSync('pgrep', ['-P', String(pid)], { encoding: 'utf8' }).stdout.split('\n').filter(Boolean).map(Number);
}

export async function serveInApp(dir: string, planted?: string): Promise<Served> {
  const out = mkdtempSync(join(tmpdir(), 'deep-1492-out-'));
  const argv = ['panel-check', '--panel', dir, '--origin', 'agent_built', '--window', '1512x982', '--panel-area', '40,40,1400,900', '--updates', '1', '--out', join(out, 'report.json'), '--serve', ...(planted ? ['--planted', planted] : [])];
  const child = spawn(appWithRuntime(), argv, { cwd: REPO, stdio: ['pipe', 'pipe', 'inherit'] });
  const lines: Served['lines'] = [];
  const watchers: (() => void)[] = [];
  createInterface({ input: child.stdout }).on('line', (text) => {
    try { lines.push({ at: Date.now(), line: JSON.parse(text) as Line }); } catch { return; }
    for (const watcher of watchers.splice(0)) watcher();
  });
  const waitFor = (from: number, ms: number): Promise<Line> => new Promise((resolve, reject) => {
    const look = (): boolean => {
      const hit = lines.slice(from).find((l) => !('frame' in l.line));
      if (hit) { resolve(hit.line); return true; }
      return false;
    };
    if (look()) return;
    const timer = setTimeout(() => reject(new Error(`deep-app panel-check said nothing in ${ms} ms; it wrote ${JSON.stringify(lines.slice(from).map((l) => l.line)).slice(0, 600)}`)), ms);
    const again = (): void => { if (look()) clearTimeout(timer); else watchers.push(again); };
    watchers.push(again);
  });
  const served: Served = {
    child, lines,
    send: (command, ms = 30_000) => {
      const from = lines.length;
      child.stdin.write(`${JSON.stringify(command)}\n`);
      return waitFor(from, ms);
    },
    stop: () => { child.kill('SIGTERM'); },
  };
  const ready = await waitFor(0, 180_000);
  if (ready['ready'] !== true) throw new Error(`deep-app panel-check --serve never said ready: ${JSON.stringify(ready)}`);
  if ((ready['hostPid'] ?? null) !== null) throw new Error(`a second process ${JSON.stringify(ready['hostPid'])} runs the panel`);
  if (childPids(child.pid!).length) throw new Error('the app started a second process for the panel');
  return served;
}

export const frames = (served: Served, since = 0): { at: number; frame: { panel: string; hash: string; tree: TreeNode } }[] =>
  served.lines.filter((l) => l.at >= since && typeof l.line['frame'] === 'object' && l.line['frame'] !== null)
    .map((l) => ({ at: l.at, frame: l.line['frame'] as unknown as { panel: string; hash: string; tree: TreeNode } }));

export const textsOf = (node: TreeNode | undefined): string[] => [...(node?.text !== undefined ? [node.text] : []), ...(node?.children ?? []).flatMap(textsOf)];
export const str = (value: Json | undefined): string => (typeof value === 'string' ? value : '');
export const int = (value: Json | undefined): number => (typeof value === 'number' ? value : Number.NaN);
