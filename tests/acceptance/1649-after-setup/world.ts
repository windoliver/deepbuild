import { execFile } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SECOND = 1000;
export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const CLI = join(REPO, 'packages/cli/dist/main.js');

export type Line = Record<string, unknown>;
export interface World { tmp: string; home: string; bin: string; codex: string }
export interface Ran { code: number | null; stdout: string; stderr: string }

const made: string[] = [];

const newestFacts = (agent: string): string => {
  const versions = (JSON.parse(readFileSync(join(REPO, 'adapters', `${agent}.facts.json`), 'utf8')) as { versions: string[] }).versions;
  return versions.filter((v) => !v.includes('-')).at(-1) ?? versions.at(-1)!;
};

const writeProgram = (file: string, text: string): void => {
  writeFileSync(file, text);
  chmodSync(file, 0o755);
};

export const tilde = (text: string): string => text.split(homedir()).join('~');

export function makeWorld(): World {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'dh1649-')));
  made.push(tmp);
  const home = join(tmp, 'h');
  const bin = join(tmp, 'bin');
  mkdirSync(join(home, '.claude'), { recursive: true });
  mkdirSync(bin);
  symlinkSync(process.execPath, join(bin, 'node'));
  for (const name of ['launchctl', 'systemctl', 'loginctl']) writeProgram(join(bin, name), '#!/bin/sh\nexit 0\n');
  writeProgram(join(bin, 'claude'), `#!/bin/sh\nif [ "$1" = --version ]; then echo '${newestFacts('claude-code')} (Claude Code)'; fi\nexit 0\n`);
  writeProgram(join(bin, 'login-sh'), '#!/bin/sh\nif [ "$1" = -l ]; then shift; fi\nexec /bin/sh "$@"\n');
  writeFileSync(join(tmp, 'confirm'), 'confirmed\n');
  return { tmp, home, bin, codex: join(home, '.codex') };
}

export function removeWorlds(): void {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

const childEnv = (w: World): NodeJS.ProcessEnv => {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) if (!/^(DEEP_|XDG_|CLAUDE|CODEX|ANTHROPIC|OPENAI|GIT_|OTEL_|NODE_OPTIONS)/.test(key)) env[key] = value;
  return {
    ...env,
    HOME: w.home,
    XDG_CONFIG_HOME: join(w.home, '.config'),
    XDG_CACHE_HOME: join(w.home, '.cache'),
    SHELL: join(w.bin, 'login-sh'),
    PATH: `${w.bin}:/usr/bin:/bin`,
    LC_ALL: 'C',
    DEEP_HUB_TEST_CONFIRM: join(w.tmp, 'confirm'),
  };
};

export const deep = (w: World, args: string[], timeoutMs = 240 * SECOND): Promise<Ran> => new Promise((done) => {
  execFile(process.execPath, [CLI, ...args], { cwd: w.home, env: childEnv(w), timeout: timeoutMs, encoding: 'utf8', maxBuffer: 1 << 26 }, (error, stdout, stderr) => {
    done({ code: error ? (typeof error.code === 'number' ? error.code : null) : 0, stdout: String(stdout), stderr: String(stderr) });
  });
});

export const shown = (r: Ran): string => tilde(`exit ${r.code}, stdout ${JSON.stringify(r.stdout.slice(0, 2000))}, stderr ${JSON.stringify(r.stderr.slice(0, 2000))}`);

export async function setUpWithoutCodex(w: World): Promise<Ran> {
  if (!existsSync(CLI)) throw Error(`BLOCKED: ${tilde(CLI)} isn't built; run npm run build --workspaces`);
  const r = await deep(w, ['setup']);
  const settings = join(w.home, '.claude', 'settings.json');
  if (!existsSync(settings) || !readFileSync(settings, 'utf8').includes('deep-hook')) throw Error(`BLOCKED: deep setup wrote no DeepBuild entries into Claude Code's settings: ${shown(r)}`);
  return r;
}

export function addCodexBinary(w: World, appearedAt: Date): string {
  const file = join(w.bin, 'codex');
  writeProgram(file, `#!/bin/sh\nif [ "$1" = --version ]; then echo 'codex-cli ${newestFacts('codex')}'; fi\nexit 0\n`);
  utimesSync(file, appearedAt, appearedAt);
  return file;
}

export function writeCodexSession(w: World, at: Date, id: string): string {
  const day = at.toISOString().slice(0, 10).split('-');
  const dir = join(w.codex, 'sessions', ...day);
  mkdirSync(dir, { recursive: true });
  const name = `rollout-${at.toISOString().slice(0, 19).replace(/:/g, '-')}-${id}.jsonl`;
  const file = join(dir, name);
  const lines = [
    { timestamp: at.toISOString(), type: 'session_meta', payload: { id, timestamp: at.toISOString(), cwd: w.home, originator: 'codex_cli_rs', cli_version: newestFacts('codex') } },
    { timestamp: at.toISOString(), type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'list the files here' }] } },
  ];
  writeFileSync(file, lines.map((l) => JSON.stringify(l)).join('\n') + '\n');
  utimesSync(file, at, at);
  return name;
}

export async function doctorItems(w: World): Promise<{ ran: Ran; items: Line[] }> {
  const ran = await deep(w, ['doctor', '--json']);
  const items = ran.stdout.split('\n').flatMap((raw) => {
    try {
      const parsed = JSON.parse(raw) as unknown;
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? [parsed as Line] : [];
    } catch {
      return [];
    }
  });
  if (!items.length) throw Error(`BLOCKED: deep doctor --json printed no items: ${shown(ran)}`);
  return { ran, items };
}

export const codexItemsOf = (items: Line[]): Line[] => items.filter((i) => i.agent === 'codex' || String(i.item).startsWith('codex.'));
