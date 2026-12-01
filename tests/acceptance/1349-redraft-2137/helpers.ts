import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { blocked, MIN, NODE, own, REPO, said } from '../1349/helpers.ts';

const CACHE = join(process.env.CARGO_TARGET_DIR ? dirname(process.env.CARGO_TARGET_DIR) : REPO, 'target', 'da1349-redraft-2137');

interface Ran { code: number | null; stdout: string; stderr: string }

function runFor(command: string, args: readonly string[], timeoutMs: number): Promise<Ran> {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd: REPO, env: { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' }, stdio: ['ignore', 'pipe', 'pipe'] });
    own(child.pid);
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (d: string) => { stdout = (stdout + d).slice(-20_000); });
    child.stderr.setEncoding('utf8').on('data', (d: string) => { stderr = (stderr + d).slice(-20_000); });
    // deadline: it only ends a hung build at timeoutMs, which then reads BLOCKED; the close event is the wait
    const timer = setTimeout(() => { try { child.kill('SIGKILL'); } catch { return; } }, timeoutMs);
    child.on('error', (e) => { stderr += `\n[spawn failed: ${e.message}]`; });
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, stdout, stderr }); });
  });
}

function checkoutCommit(): string {
  const r = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: REPO, encoding: 'utf8' });
  if (r.status !== 0) blocked(`git rev-parse HEAD in the checkout failed: ${r.stderr}`);
  return r.stdout.trim();
}

const planted = new Map<string, Promise<string>>();

export function plantedRuntime(plant: 'system-git' | `hub:${string}`): Promise<string> {
  let built = planted.get(plant);
  if (!built) {
    built = (async () => {
      if (process.platform !== 'darwin') blocked(`the app's runtime folder and its replica are macOS's only; this is ${process.platform}`);
      if (!existsSync(join(REPO, 'scripts/app-runtime.mjs'))) blocked("no scripts/app-runtime.mjs, so the planted runtime folder can't be built");
      const out = join(CACHE, checkoutCommit().slice(0, 12), `runtime-${plant.replace(':', '-')}`);
      const done = join(out, '.da1349-redraft-built');
      if (existsSync(done)) return out;
      rmSync(out, { recursive: true, force: true });
      mkdirSync(dirname(out), { recursive: true });
      const args = [join(REPO, 'scripts/app-runtime.mjs'), '--out', out, '--plant', plant];
      const made = await runFor(NODE, args, 120 * MIN);
      if (made.code !== 0 || !existsSync(join(out, 'bin', 'deep'))) {
        blocked(`the planted runtime folder couldn't be built: node scripts/app-runtime.mjs --out ${out} --plant ${plant}: exit ${made.code}, stdout ${said(made.stdout.slice(-1200), 1300)}, stderr ${said(made.stderr.slice(-1200), 1300)}`);
      }
      writeFileSync(done, `${new Date().toISOString()}\n`);
      return out;
    })();
    planted.set(plant, built);
  }
  return built;
}

export function gitSubcommand(call: string): string | undefined {
  const words = call.split(/\s+/).slice(1);
  for (let i = 0; i < words.length; i++) {
    if (['-C', '-c', '--git-dir', '--work-tree', '--namespace'].includes(words[i]!)) { i++; continue; }
    if (!words[i]!.startsWith('-')) return words[i];
  }
  return undefined;
}
