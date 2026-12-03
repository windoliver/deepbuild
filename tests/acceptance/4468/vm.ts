import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { homedir } from 'node:os';
import { join } from 'node:path';

const CONFIG = join(homedir(), '.lima', 'deep-ubuntu', 'ssh.config');
const HOST = 'lima-deep-ubuntu';

export interface Ran { code: number | null; stdout: string; stderr: string }

export const quoted = (s: string): string => `'${s.replace(/'/g, `'\\''`)}'`;

export function onVm(args: string[], script: string, timeoutMs = 60_000): Ran {
  const r = spawnSync('ssh', ['-F', CONFIG, '-o', 'ControlMaster=no', '-o', 'ControlPath=none', '--', HOST, ['/bin/sh', '-s', '--', ...args].map(quoted).join(' ')], { input: `{\n${script}\n}\n`, encoding: 'utf8', timeout: timeoutMs });
  return { code: r.status, stdout: r.stdout ?? '', stderr: `${r.stderr ?? ''}${r.error ? String(r.error) : ''}` };
}

export function reachVm(): void {
  const r = onVm([], 'command -v flock >/dev/null && command -v systemd-run >/dev/null && systemctl --user is-system-running >/dev/null 2>&1; s=$?; [ $s -le 1 ] && sudo -n true && echo ready', 30_000);
  if (r.stdout.trim() !== 'ready') throw Error(`BLOCKED: deep-ubuntu isn't reachable with flock, systemd --user and passwordless sudo through ~/.lima/deep-ubuntu/ssh.config: ${r.stderr.trim().slice(-300)}`);
}

export const freshId = (): string => randomBytes(5).toString('hex');
