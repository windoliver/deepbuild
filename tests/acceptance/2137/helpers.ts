import { spawnSync } from 'node:child_process';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url)).replace(/\/$/, '');
export const NODE = process.execPath;
export const MINUTE = 60_000;

const tempDirs: string[] = [];
export function tempDir(tag: string): string {
  const dir = realpathSync(mkdtempSync(`/tmp/da2137-${tag}-`));
  tempDirs.push(dir);
  return dir;
}
export function removeTempDirs(): void {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
}

export interface Ran { code: number | null; signal: NodeJS.Signals | null; stdout: string; stderr: string }
export function runToEnd(command: string, args: readonly string[], o: { cwd?: string; env?: NodeJS.ProcessEnv; timeoutMs?: number } = {}): Ran {
  const r = spawnSync(command, args, { cwd: o.cwd ?? REPO, env: o.env ?? process.env, encoding: 'utf8', maxBuffer: 1 << 28, timeout: o.timeoutMs ?? 2 * MINUTE });
  return { code: r.status, signal: r.signal, stdout: r.stdout ?? '', stderr: `${r.stderr ?? ''}${r.error ? `\n${r.error.message}` : ''}` };
}

export function homesAsTilde(text: string, ...homes: string[]): string {
  return [...homes, homedir()].filter(Boolean).reduce((out, home) => out.replaceAll(home, '~'), text);
}
export function shown(r: Ran, ...homes: string[]): string {
  return homesAsTilde(`exit ${r.code}${r.signal ? ` (${r.signal})` : ''}, stdout ${JSON.stringify(r.stdout.slice(-1500))}, stderr ${JSON.stringify(r.stderr.slice(-1500))}`, ...homes);
}

export function envWithoutAgentSettings(extra: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) if (!/^(DEEP_|CLAUDE|CODEX|XDG_|OTEL_|ANTHROPIC_|OPENAI_)/.test(key) && key !== 'NODE_OPTIONS') env[key] = value;
  for (const [key, value] of Object.entries(extra)) {
    if (value === undefined) delete env[key];
    else env[key] = value;
  }
  return env;
}
