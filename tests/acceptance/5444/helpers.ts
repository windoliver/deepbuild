import { spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

export const CHECKOUT = realpathSync(process.env.DEEP5444_CHECKOUT || fileURLToPath(new URL('../../../', import.meta.url)));
export const CLI = join(CHECKOUT, 'packages/cli/dist/main.js');
export const NODE = process.execPath;
export const SECOND = 1000;

export function needBuild(): void {
  if (!existsSync(CLI)) throw Error(`BLOCKED: no built CLI at ${CLI}; run npm run build --workspaces first`);
}

export interface Home { tmp: string; home: string; work: string; bin: string }
const made: string[] = [];
const refusingStandIn = (bin: string, name: string) => `#!/bin/sh\nprintf '${name} %s\\n' "$*" >> '${bin}/calls.log'\nexit 1\n`;

export function disposableHome(): Home {
  const tmp = realpathSync(mkdtempSync('/tmp/dh5444-'));
  made.push(tmp);
  const home = join(tmp, 'h');
  const work = join(tmp, 'w');
  const bin = join(tmp, 'bin');
  for (const dir of [home, work, bin, join(tmp, 'tmp')]) mkdirSync(dir);
  for (const name of ['launchctl', 'systemctl', 'refusing-launcher', 'curl', 'wget', 'installer.sh', 'cargo', 'claude', 'codex']) {
    writeFileSync(join(bin, name), refusingStandIn(bin, name));
    chmodSync(join(bin, name), 0o755);
  }
  writeFileSync(join(tmp, 'confirm'), 'cancelled\n');
  return { tmp, home, work, bin };
}

export const standInCalls = (h: Home): string[] => (existsSync(join(h.bin, 'calls.log')) ? readFileSync(join(h.bin, 'calls.log'), 'utf8').split('\n').filter(Boolean) : []);

export function pathsUnder(dir: string): string[] {
  const found: string[] = [];
  const walk = (at: string) => {
    for (const entry of readdirSync(at, { withFileTypes: true })) {
      const full = join(at, entry.name);
      found.push(`~/${relative(dir, full)}${entry.isDirectory() ? '/' : ` ${statSync(full).size}`}`);
      if (entry.isDirectory()) walk(full);
    }
  };
  walk(dir);
  return found.sort();
}

export function cleanup(): void {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

function childEnv(h: Home): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(DEEP_|XDG_|CLAUDE|CODEX|GIT_|MCP_|ANTHROPIC_|OPENAI_|AWS_)/.test(key) || key === 'NODE_OPTIONS') continue;
    env[key] = value;
  }
  return {
    ...env,
    HOME: h.home,
    XDG_CONFIG_HOME: join(h.home, '.config'),
    XDG_CACHE_HOME: join(h.home, '.cache'),
    SHELL: '/bin/sh',
    PATH: `${h.bin}:${dirname(NODE)}:/usr/bin:/bin:/usr/sbin:/sbin`,
    LC_ALL: 'C',
    NO_COLOR: '1',
    TMPDIR: join(h.tmp, 'tmp'),
    DEEP_HUB_LAUNCHER: join(h.bin, 'refusing-launcher'),
    DEEP_HUB_TEST_INSTALLER: join(h.bin, 'installer.sh'),
    DEEP_HUB_TEST_CONFIRM: join(h.tmp, 'confirm'),
  };
}

export interface Ran { code: number | null; signal: NodeJS.Signals | null; stdout: string; stderr: string; timedOut: boolean }

export function deep(h: Home, args: readonly string[], timeoutMs = 60 * SECOND): Promise<Ran> {
  return new Promise((resolve) => {
    const child = spawn(NODE, [CLI, ...args], { cwd: h.work, env: childEnv(h), stdio: ['pipe', 'pipe', 'pipe'], detached: true });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    child.stdout.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr.setEncoding('utf8').on('data', (d: string) => (stderr += d));
    const timer = setTimeout(() => {
      timedOut = true;
      try { process.kill(-child.pid!, 'SIGKILL'); } catch { child.kill('SIGKILL'); }
    }, timeoutMs);
    child.on('error', (error) => { stderr += `\n[spawn failed: ${error.message}]`; });
    child.on('close', (code, signal) => { clearTimeout(timer); resolve({ code, signal, stdout, stderr, timedOut }); });
    child.stdin.on('error', () => undefined);
    child.stdin.end('');
  });
}

export async function deepInFreshHome(args: readonly string[]): Promise<{ r: Ran; created: string[]; called: string[] }> {
  const h = disposableHome();
  const r = await deep(h, args);
  return { r, created: pathsUnder(h.home), called: standInCalls(h) };
}

export const shown = (r: Ran) => `exit ${r.code}${r.signal ? ` (${r.signal})` : ''}${r.timedOut ? ', killed at the timeout' : ''}, stdout ${JSON.stringify(r.stdout.slice(0, 1500))}, stderr ${JSON.stringify(r.stderr.slice(0, 1500))}`;

export const listsGlobalCommands = (text: string): boolean => /^(Start here|Your work|For developers):\s*$/m.test(text) || text.includes('Usage: deep [--help | --version]');

export const occurrences = (text: string, phrase: string): number => text.split(phrase).length - 1;
