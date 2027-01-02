import { execFile } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

export const AC = { 1: 'AC1 #6639.2c28b3e7', 2: 'AC2 #6639.accf8ac8', 3: 'AC3 #6639.5c609940' } as const;

export function blocked(why: string): never {
  throw Error(`BLOCKED: ${why}`);
}

export interface ColdStart { made: Record<string, number>; pipelines: number; picture: string; raised: string[] }

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const PROBE = fileURLToPath(new URL('./probe/main.rs', import.meta.url));
const MANIFEST = `[package]
name = "acceptance-6639-probe"
version = "0.0.0"
edition = "2021"
publish = false

[workspace]

[dependencies]
deep-canvas = { path = "../../crates/deep-canvas" }
deep-canvas-scene3d = { path = "../../crates/deep-canvas-scene3d" }
deep-gpu = { path = "../../crates/deep-gpu" }
deep-scene3d-render = { path = "../../crates/deep-scene3d-render" }
serde_json = "1"
`;

const exec = promisify(execFile);
async function output(command: string, args: string[], cwd: string): Promise<string> {
  const env = { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0', CARGO_TERM_COLOR: 'never' };
  return (await exec(command, args, { cwd, env, maxBuffer: 1 << 28 })).stdout.trim();
}

async function mergeBaseTree(): Promise<string> {
  const base = await output('git', ['merge-base', 'HEAD', 'origin/main'], REPO);
  const kept = join(REPO, 'target', 'acceptance-6639-base');
  const tree = join(kept, base);
  if (existsSync(tree)) return tree;
  const unfinished = `${tree}.part`;
  rmSync(unfinished, { recursive: true, force: true });
  mkdirSync(unfinished, { recursive: true });
  const archive = join(kept, `${base}.tar`);
  await output('git', ['archive', '--format=tar', '-o', archive, base], REPO);
  await output('tar', ['-xf', archive, '-C', unfinished], REPO);
  rmSync(archive);
  renameSync(unfinished, tree);
  return tree;
}

async function wholeAnswer(program: string): Promise<string> {
  const ended = await exec(program).catch((crash: Error & { stdout: string }) => crash);
  if (ended instanceof Error && !ended.stdout.endsWith('}\n')) throw ended;
  return ended.stdout;
}

async function coldStartIn(tree: string): Promise<ColdStart> {
  const crate = join(tree, 'target', 'acceptance-6639-probe');
  mkdirSync(join(crate, 'src'), { recursive: true });
  writeFileSync(join(crate, 'Cargo.toml'), MANIFEST);
  copyFileSync(join(tree, 'Cargo.lock'), join(crate, 'Cargo.lock'));
  copyFileSync(PROBE, join(crate, 'src', 'main.rs'));
  await output('cargo', ['build', '--offline', '--target-dir', join(crate, 'target')], crate);
  const said = JSON.parse(await wholeAnswer(join(crate, 'target', 'debug', 'acceptance-6639-probe'))) as { no_gpu?: string; made: string[] } & Omit<ColdStart, 'made'>;
  if (said.no_gpu !== undefined) blocked(`this machine has no GPU to draw on: ${said.no_gpu}`);
  const made: Record<string, number> = {};
  for (const name of said.made) made[name] = (made[name] ?? 0) + 1;
  return { made, pipelines: said.pipelines, picture: said.picture, raised: said.raised };
}

let starts: Promise<{ base: ColdStart; change: ColdStart }> | undefined;
export function coldStarts(): Promise<{ base: ColdStart; change: ColdStart }> {
  starts ??= (async () => ({ change: await coldStartIn(REPO), base: await coldStartIn(await mergeBaseTree()) }))();
  return starts;
}
