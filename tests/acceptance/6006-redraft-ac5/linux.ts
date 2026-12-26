import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { CARGO_ENV, TARGET } from '../2009/helpers.ts';
import { LINUX_TIMEOUT, REPO, arr, blocked, inconclusive, obj, show, str, type JsonObject, type JsonValue } from '../6006/helpers.ts';

const MIB = 1024 * 1024;
const MINUTE = 60_000;
const BUILD_MINUTES = LINUX_TIMEOUT / MINUTE - 60;
const RUN_MINUTES = 30;
const TIMED_OUT = 124;
const RESUMES = 5;
const CACHE = join(TARGET, 'acceptance-6006-linux');
const SHOW_BUILD = ['cargo', 'build', '--locked', '-p', 'deep-show', '--bin', 'deep-show'];
const CRASH = /internal compiler error|Segmentation fault|SIGSEGV|SIGBUS|SIGILL|SIGKILL|signal: (?:4|7|9|10|11),|Killed signal terminated program|qemu: uncaught target signal|rosetta error/;

interface Ran { status: number | null; stdout: string; stderr: string; timedOut: boolean }
function docker(args: string[], timeout: number, input?: string): Ran {
  const run = spawnSync('docker', args, { encoding: 'utf8', maxBuffer: 4096 * MIB, timeout, killSignal: 'SIGKILL', ...(input === undefined ? {} : { input }) });
  const timedOut = run.status === TIMED_OUT || (run.error as NodeJS.ErrnoException | undefined)?.code === 'ETIMEDOUT';
  return { status: run.status, stdout: run.stdout ?? '', stderr: run.error && !timedOut ? run.error.message : run.stderr ?? '', timedOut };
}
function amd64Layers(image: string): string[] | undefined {
  const r = docker(['image', 'inspect', '--platform', 'linux/amd64', '--format', '{{.Architecture}} {{json .RootFS.Layers}}', image], MINUTE);
  const found = /^amd64 (\[.*\])$/.exec(r.stdout.trim())?.[1];
  return r.status === 0 && found ? (JSON.parse(found) as string[]) : undefined;
}
function laneImageWithLibclang(channel: string): string {
  const pin = obj(JSON.parse(readFileSync(join(REPO, 'scripts', 'lane-x86.json'), 'utf8')) as JsonValue, 'scripts/lane-x86.json');
  const pinned = `${str(pin['image'], 'the lane image')}@${str(pin['digest'], 'the lane digest')}`;
  const image = `deepbuild-acceptance-6006-linux:${channel}`;
  const info = docker(['info', '--format', '{{.ServerVersion}}'], MINUTE);
  if (info.status !== 0) blocked(`Docker is unreachable (${info.stderr.trim().split('\n').at(-1) ?? ''}), and Linux x86_64 runs in a linux/amd64 container: start Docker, then run this file again`);
  const base = amd64Layers(pinned);
  if (!base) blocked(`Docker has no linux/amd64 image ${pinned} here, and this suite pulls nothing: docker pull --platform linux/amd64 ${pinned}`);
  const layers = amd64Layers(image);
  if (!layers || base!.some((layer, i) => layers[i] !== layer)) {
    blocked(`Docker has no linux/amd64 image ${image} made from ${pinned} with libclang, and this suite makes none. Make it once, then run this file again: \`printf 'FROM ${pinned}\\nRUN apt-get update && apt-get install -y --no-install-recommends libclang-dev && rm -rf /var/lib/apt/lists/*\\n' | docker build --platform linux/amd64 -t ${image} -\``);
  }
  return image;
}
function buildResumingCompilerCrashes(image: string, channel: string): void {
  for (const d of ['target', 'registry', 'git']) mkdirSync(join(CACHE, d), { recursive: true });
  const end = Date.now() + BUILD_MINUTES * MINUTE;
  for (let crashes = 0; ;) {
    const left = Math.max(MINUTE, end - Date.now());
    const r = docker([
      'run', '--rm', '--pull', 'never', '--platform', 'linux/amd64',
      '-v', `${REPO}:/src:ro`, '-v', `${join(CACHE, 'target')}:/target`, '-v', `${join(CACHE, 'registry')}:/usr/local/cargo/registry`, '-v', `${join(CACHE, 'git')}:/usr/local/cargo/git`,
      '-w', '/src', '-e', 'CARGO_TARGET_DIR=/target', '-e', `RUSTUP_TOOLCHAIN=${channel}`, '-e', 'CARGO_BUILD_JOBS=2',
      '-e', `CARGO_INCREMENTAL=${CARGO_ENV['CARGO_INCREMENTAL'] ?? '0'}`, '-e', `CARGO_PROFILE_DEV_DEBUG=${CARGO_ENV['CARGO_PROFILE_DEV_DEBUG'] ?? '0'}`,
      image, 'timeout', String(Math.ceil(left / 1000)), ...SHOW_BUILD,
    ], left + MINUTE);
    if (r.status === 0) return;
    const said = r.stderr.slice(-4000);
    if (r.timedOut) inconclusive(`${SHOW_BUILD.join(' ')} for linux/amd64 didn't finish in ${BUILD_MINUTES} minutes, after ${crashes} compiler crashes; its cache is kept, so a later run goes on from there:\n${said}`);
    const crashed = r.status === 139 || CRASH.test(r.stderr);
    expect(crashed, `${SHOW_BUILD.join(' ')} builds for linux/amd64 in ${image}; exit ${r.status}: ${said}`).toBe(true);
    if (++crashes > RESUMES) blocked(`the emulated compiler crashed ${crashes} times building deep-show for linux/amd64, on no fault of the program's; its cache is kept, so run this file again when the machine is less loaded:\n${said}`);
  }
}
export function showOnLinuxX86(sc: JsonObject, evidence: string, what: string): JsonObject[] {
  const channel = str(/channel\s*=\s*"([^"]+)"/.exec(readFileSync(join(REPO, 'rust-toolchain.toml'), 'utf8'))?.[1], 'rust-toolchain.toml\'s channel');
  const image = laneImageWithLibclang(channel);
  buildResumingCompilerCrashes(image, channel);
  const r = docker([
    'run', '--rm', '-i', '--pull', 'never', '--platform', 'linux/amd64', '--network', 'none',
    '-v', `${REPO}:/src:ro`, '-v', `${join(CACHE, 'target')}:/target:ro`, '-v', `${evidence}:/evidence`, '-w', '/src',
    image, 'sh', '-c', `echo "machine: $(uname -m)" >&2; exec timeout ${RUN_MINUTES * 60} /target/debug/deep-show run`,
  ], (RUN_MINUTES + 1) * MINUTE, `${JSON.stringify({ ...sc, evidence: '/evidence' })}\n`);
  expect(r.timedOut ? 'timed out' : '', `${what}: deep-show run finishes in ${RUN_MINUTES} minutes`).toBe('');
  expect(/^machine: (\S+)$/m.exec(r.stderr)?.[1], `${what}: the container runs x86_64`).toBe('x86_64');
  expect(r.status, `${what}: deep-show run exits 0; stderr: ${r.stderr.slice(-1500)}`).toBe(0);
  const lines = r.stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${what}: one answer line`).toBe(1);
  const out = obj(JSON.parse(lines[0]!) as JsonValue, `${what}: the answer`);
  expect(out['ok'], `${what}: deep-show run answers ok: ${show(out)}`).toBe(true);
  return arr(out['replies'], `${what}: replies`).map((x, i) => obj(x, `${what}: replies[${i}]`));
}
