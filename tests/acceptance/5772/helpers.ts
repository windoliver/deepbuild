import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import type { CommandCheck, CommandRun } from '../../../packages/checks-command/src/index.ts';
import { judge } from '../../../packages/conformance/src/index.ts';
import type { Used } from '../../../packages/supervisor/src/index.ts';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const TIMEOUT = 1_800_000;
export const AC = {
  1: 'AC1 #5772.29639f3f',
  2: 'AC2 #5772.430b3736',
  3: 'AC3 #5772.e387517d',
} as const;
export const PLANTS = {
  groupPeak: 'group-memory-peak',
  systemPressure: 'pressure-always-system',
  everySigkill: 'sigkill-always-memory',
} as const satisfies Record<string, NonNullable<CommandCheck['plant']>>;

const CONTEXT = 'colima-x64';
const IMAGE = 'deep183-linux-hub:bwrap';
const TRIPLE = 'x86_64-unknown-linux-musl';
const IN_CONTAINER = '/w';

export interface Scenario { memory_mb: NonNullable<CommandCheck['memory_mb']>; hold_mb?: number; plant?: NonNullable<CommandCheck['plant']> }
export interface GroupEvents { oom: number; oom_kill: number }
export interface Linux {
  run: CommandRun;
  used: Used | null;
  events: { before: GroupEvents; after: GroupEvents };
  group: { max: string; peak_mb: number };
  killed: { pid: number; mib: number } | null;
}

export const show = (r: Linux): string => JSON.stringify({
  outcome: r.run.outcome, cause: r.run.cause, exit: r.run.exit, mask: r.run.mask, failures: r.run.failures.map((f) => f.message),
  evidence: r.run.evidence, used: r.used, events: r.events, group: r.group, killed: r.killed,
}).slice(0, 3000);
export const verdictOf = (r: Linux): string => judge('run', r.run.outcome).verdict;
const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}; this is not a pass`); };

let built: string | undefined;
export function linuxTarget(): string {
  if (built) return built;
  const zig = [...(process.env.PATH ?? '').split(delimiter), '/opt/homebrew/bin', '/usr/local/bin'].map((d) => join(d, 'zig')).find((p) => existsSync(p));
  if (!zig) blocked(`no zig to link deep-supervisor and deep-evidence for ${TRIPLE}`);
  const tools = mkdtempSync(join(tmpdir(), 'dh5772-zig-'));
  try {
    writeFileSync(join(tools, 'cc'), `#!/bin/sh\nfor a in "$@"; do shift; case "$a" in --target=*) ;; *) set -- "$@" "$a";; esac; done\nexec '${zig}' cc -target x86_64-linux-musl "$@"\n`, { mode: 0o755 });
    writeFileSync(join(tools, 'ar'), `#!/bin/sh\nexec '${zig}' ar "$@"\n`, { mode: 0o755 });
    const cargo = spawnSync(join(REPO, 'scripts', 'lease'), ['cargo', 'build', '--release', '--locked', '-q', '-p', 'deep-supervisor', '-p', 'deep-evidence', '--target', TRIPLE], {
      cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 26, timeout: 1_200_000, killSignal: 'SIGKILL',
      env: {
        ...process.env, PATH: `/opt/homebrew/opt/rustup/bin${delimiter}${process.env.PATH ?? '/usr/bin:/bin'}`, DEEP_LEASE_WAIT: '60', RUSTC_WRAPPER: '',
        CARGO_TARGET_X86_64_UNKNOWN_LINUX_MUSL_LINKER: join(tools, 'cc'), CARGO_TARGET_X86_64_UNKNOWN_LINUX_MUSL_RUSTFLAGS: '-C link-self-contained=no',
        CC_x86_64_unknown_linux_musl: join(tools, 'cc'), AR_x86_64_unknown_linux_musl: join(tools, 'ar'),
      },
    });
    if (cargo.status !== 0) blocked(`scripts/lease cargo build -p deep-supervisor -p deep-evidence --target ${TRIPLE} exits ${String(cargo.status)}: ${(cargo.stderr ?? String(cargo.error)).slice(-2000)}`);
  } finally {
    rmSync(tools, { recursive: true, force: true });
  }
  return (built = join(process.env.CARGO_TARGET_DIR ?? join(REPO, 'target'), TRIPLE));
}

const docker = (args: string[], timeout = 120_000) => spawnSync('docker', ['--context', CONTEXT, ...args], { encoding: 'utf8', maxBuffer: 1 << 26, timeout, killSignal: 'SIGKILL' });

export function onLinux(scenario: Scenario): Linux {
  const image = docker(['image', 'inspect', '--format', '{{.Architecture}}', IMAGE]);
  if (image.status !== 0 || image.stdout.trim() !== 'amd64') blocked(`no linux/amd64 image ${IMAGE} in docker context ${CONTEXT}: ${(image.stderr || image.stdout || String(image.error)).slice(0, 600)}`);
  const target = linuxTarget();
  const held = mkdtempSync(join(tmpdir(), 'dh5772-cid-'));
  const cidfile = join(held, 'cid');
  try {
    const ran = docker([
      'run', '--rm', '--cidfile', cidfile, '--privileged', '--platform', 'linux/amd64', '--network', 'none', '--memory=256m',
      '-v', `${REPO}:${IN_CONTAINER}:ro`, '-v', `${join(target, 'release', 'deep-supervisor')}:${IN_CONTAINER}/packages/supervisor/dist/helper:ro`,
      '-v', `${target}:${IN_CONTAINER}/target:ro`,
      '--entrypoint', '/opt/deepbuild/runtime/bin/node', IMAGE, `${IN_CONTAINER}/tests/acceptance/5772/fixtures/linux-run.mjs`, JSON.stringify(scenario),
    ], 1_200_000);
    const last = (ran.stdout ?? '').trim().split('\n').pop() ?? '';
    if (ran.status !== 0 || !last.startsWith('{')) blocked(`the run in ${IMAGE} (docker context ${CONTEXT}, --memory=256m) exits ${String(ran.status)}: ${(ran.stderr ?? String(ran.error)).slice(-2000)} ${last.slice(0, 600)}`);
    return JSON.parse(last) as Linux;
  } finally {
    if (existsSync(cidfile)) docker(['rm', '-f', readFileSync(cidfile, 'utf8').trim()]);
    rmSync(held, { recursive: true, force: true });
  }
}

export function killedByItsGroup(r: Linux): void {
  if (r.group.max !== '268435456') blocked(`the container's group has memory.max ${r.group.max}, not 256 MiB`);
  if (!(r.events.after.oom_kill > r.events.before.oom_kill)) blocked(`the group's oom_kill count never rose (${r.events.before.oom_kill} to ${r.events.after.oom_kill}): the fixture was never killed by its group: ${show(r)}`);
}

export function killedByTheTest(r: Linux): void {
  if (r.killed === null || r.killed.mib !== 20) blocked(`the fixture never held 20 MiB for the test's SIGKILL: ${show(r)}`);
  if (r.events.after.oom_kill !== r.events.before.oom_kill) blocked(`the group's oom_kill count rose (${r.events.before.oom_kill} to ${r.events.after.oom_kill}) while the fixture held 20 MiB: ${show(r)}`);
  const exit = r.run.exit;
  if (!exit || !(exit.signal === 'SIGKILL' || exit.code === 137)) blocked(`the run didn't end on the test's SIGKILL: ${show(r)}`);
}

export function mustFail(what: string, judgement: () => void, names: string[]): void {
  let message: string | null = null;
  try {
    judgement();
  } catch (error) {
    message = error instanceof Error ? error.message : String(error);
    if (message.startsWith('BLOCKED:')) throw error;
  }
  expect(message, `${what}: the planted wrong program passed the criterion's test, so it proves nothing`).not.toBeNull();
  for (const n of names) expect(message, `${what}: the failure names ${n}`).toContain(n);
}
