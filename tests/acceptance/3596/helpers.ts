import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { childEnv, run } from '../26/helpers.ts';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const CLI = join(REPO, 'packages/cli/dist/main.js');
export const NODE = process.execPath;
export const DESIGN = join(REPO, 'docs/technical-design.md');
const LAUNCHER = fileURLToPath(new URL('./fixtures/launcher.mjs', import.meta.url));

export const AC1 = '#3596.7f33b7ec';
export const AC2 = '#3596.8908dd07';
export const AC3 = '#3596.043917ae';
export const AC4 = '#3596.5b3043ec';
export const AC5 = '#3596.52b5aa54';
export const AC6 = '#3596.12a6dd91';

export const CANVAS_TARGET = 'DEEP_DOCTOR_CANVAS_TARGET';
export const PLANT_CANVAS = 'canvas-missing-never-fails';
export const PLANT_SERVICE = 'service-never-fails';
export const PLANT_FIRST_COMMAND = 'first-command-sets-up-over-hooks';
export const CHECKOUT_WORDS = 'the hub runs from this checkout; moving or deleting the folder stops it';

export interface Binary { item: string; binary: string }
export const GPU: Binary = { item: 'canvas.gpu', binary: 'deep-gpu' };
export const HEADLESS: Binary = { item: 'canvas.headless', binary: 'deep-canvas-render' };
export const VERDICT = 'canvas.verdict';

export interface Ran { code: number | null; stdout: string; stderr: string }
export interface Item { item: string; agent: string; code: string; level: string; evidence: string; fix: string }

const parsedLine = (raw: string): Record<string, unknown> | undefined => {
  try {
    const value = JSON.parse(raw) as unknown;
    return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
  } catch {
    return undefined;
  }
};
export const itemsOf = (r: Ran): Item[] => r.stdout.split('\n').flatMap((raw) => {
  const line = parsedLine(raw);
  return line && typeof line.item === 'string' && typeof line.level === 'string' ? [line as unknown as Item] : [];
});
export const shown = (r: Ran): string => `exit ${r.code}, stdout ${JSON.stringify(r.stdout.slice(0, 3000))}, stderr ${JSON.stringify(r.stderr.slice(0, 1500))}`;
export const itemShown = (i: Item): string => `${i.item} ${i.level} (${i.code}): ${i.evidence}; fix: ${i.fix}`;
const itemsShown = (r: Ran, prefix: string): string => JSON.stringify(itemsOf(r).filter((i) => i.item.startsWith(prefix)).map(itemShown));

export function blockedUnlessPlanted(id: string, plant: string, r: Ran): void {
  if (/names no planted program/.test(r.stderr)) throw Error(`${id} BLOCKED: DEEP_HUB_PLANT=${plant} names no planted program at this commit, so the planted program can't be run: ${shown(r)}`);
}

export const doctorIn = (home: string, cwd: string, env: Record<string, string | undefined> = {}): Promise<Ran> =>
  run(NODE, [CLI, 'doctor', '--json'], { env: childEnv(home, env), cwd, timeoutMs: 600_000 });
export const helpIn = (home: string, cwd: string): Promise<Ran> => run(NODE, [CLI, '--help'], { env: childEnv(home), cwd, timeoutMs: 60_000 });

export function canvasTarget(parent: string, built: readonly Binary[]): string {
  const target = mkdtempSync(join(parent, 'target-'));
  for (const { binary } of built) {
    mkdirSync(join(target, 'debug'), { recursive: true });
    writeFileSync(join(target, 'debug', binary), '#!/bin/sh\ncat > /dev/null\nexit 1\n');
    chmodSync(join(target, 'debug', binary), 0o755);
  }
  return target;
}

const BUILD_COMMAND = /`cargo build\b[^`]*`/;
function oneItem(id: string, r: Ran, name: string, out: string[]): Item | undefined {
  const found = itemsOf(r).filter((i) => i.item === name);
  if (found.length !== 1) out.push(`${id} deep doctor --json must list ${name} once, and listed it ${found.length} times: ${shown(r)}`);
  return found.length === 1 ? found[0] : undefined;
}

export function notCheckedProblems(id: string, r: Ran): string[] {
  const out: string[] = [];
  for (const name of [GPU.item, HEADLESS.item, VERDICT]) {
    const i = oneItem(id, r, name, out);
    if (!i) continue;
    if (i.code !== 'not_checked' || i.level !== 'skip') out.push(`${id} with neither deep-gpu nor deep-canvas-render built and no doc.patched in the record, ${name} must read not_checked at level skip: ${itemShown(i)}`);
    if (!BUILD_COMMAND.test(i.fix)) out.push(`${id} ${name}'s fix must be the build command, \`cargo build ...\`: ${i.fix}`);
  }
  return out;
}

export function missingBinaryProblems(id: string, r: Ran, missing: readonly Binary[], because: string): string[] {
  const out: string[] = [];
  for (const { item, binary } of missing) {
    const i = oneItem(id, r, item, out);
    if (!i) continue;
    if (i.level !== 'fail') out.push(`${id} ${because}, ${item} must fail for the missing ${binary}: ${itemShown(i)}`);
    if (!i.evidence.includes(binary)) out.push(`${id} ${because}, ${item} must name the missing binary, ${binary}: ${itemShown(i)}`);
  }
  const verdict = oneItem(id, r, VERDICT, out);
  if (verdict && verdict.level !== 'fail') out.push(`${id} ${because}, ${VERDICT} must fail: ${itemShown(verdict)}; the canvas items: ${itemsShown(r, 'canvas.')}`);
  return out;
}

export function exitRuleProblems(id: string, r: Ran): string[] {
  const items = itemsOf(r);
  if (!items.length) return [`${id} deep doctor --json must list its items: ${shown(r)}`];
  const failed = items.filter((i) => i.level === 'fail').map((i) => i.item);
  const unchecked = items.filter((i) => i.code === 'not_checked').map((i) => i.item);
  const want = failed.length ? 1 : unchecked.length ? 3 : 0;
  if (r.code === want) return [];
  const warned = items.filter((i) => i.level === 'warn').map((i) => i.item);
  return [`${id} deep doctor must exit ${want} with failed [${failed.join(', ')}], not checked [${unchecked.join(', ')}] and warnings [${warned.join(', ')}], which change neither: ${shown(r)}`];
}

export function listedCommands(help: Ran): Map<string, Set<string>> {
  const listed = new Map<string, Set<string>>();
  for (const raw of help.stdout.split('\n')) {
    const line = /^deep ([a-z-]+(?: \| [a-z-]+)*)(.*)$/.exec(raw.trim());
    if (!line) continue;
    const syntax = line[2]!.split(/\s{2,}/)[0]!.replace(/<[^>]*>/g, ' ').replace(/"[^"]*"/g, ' ');
    const words = syntax.split(/[\s|[\]]+/).filter((word) => /^[a-z][a-z-]*$/.test(word));
    for (const name of line[1]!.split(' | ')) listed.set(name, new Set([...(listed.get(name) ?? []), ...words]));
  }
  return listed;
}
export function blockedUnlessHelpLists(id: string, help: Ran): Map<string, Set<string>> {
  const listed = listedCommands(help);
  if (help.code !== 0 || !listed.size) throw Error(`${id} BLOCKED: deep --help must list its commands before a fix can be read against it: ${shown(help)}`);
  return listed;
}

export function fixCommandProblems(id: string, i: Item, listed: Map<string, Set<string>>): string[] {
  const inBackticks = [...i.fix.matchAll(/`deep ([a-z][a-z-]*)(?: ([a-z][a-z-]*))?[^`]*`/g)].map((m) => ({ name: m[1]!, word: m[2] }));
  const inWords = [...i.fix.replace(/`[^`]*`/g, ' ').matchAll(/(?<![\w./~-])deep ([a-z][a-z-]*)/g)].map((m) => ({ name: m[1]!, word: undefined as string | undefined }));
  const named = [...inBackticks, ...inWords];
  if (!named.length) return [`${id} ${i.item}'s fix must name a command deep --help lists, and names none: ${i.fix}`];
  const unlisted = named.filter(({ name, word }) => {
    const words = listed.get(name);
    return !words || (word !== undefined && words.size > 0 && !words.has(word));
  });
  return unlisted.map(({ name, word }) => `${id} ${i.item}'s fix names \`deep ${name}${word ? ` ${word}` : ''}\`, which deep --help doesn't list: ${i.fix}`);
}

export function serviceItem(id: string, r: Ran): { item: Item | undefined; problems: string[] } {
  const problems: string[] = [];
  return { item: oneItem(id, r, 'hub.service', problems), problems };
}

export const serviceFile = (home: string): string => (process.platform === 'darwin'
  ? join(home, 'Library', 'LaunchAgents', 'com.deepbuild.hub.plist')
  : join(home, '.config', 'systemd', 'user', 'deepbuild-hub.service'));
const xml = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const quoted = (s: string): string => `"${s.replace(/(["\\])/g, '\\$1')}"`;

export function writeService(home: string, program: readonly string[]): string {
  const file = serviceFile(home);
  const env = { PATH: '/usr/bin:/bin', HOME: home };
  const log = join(home, '.deepbuild', 'logs', 'hub.log');
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, process.platform === 'darwin'
    ? `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>com.deepbuild.hub</string>
  <key>ProgramArguments</key>
  <array>
    ${program.map((s) => `<string>${xml(s)}</string>`).join('\n    ')}
  </array>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <dict>
    <key>SuccessfulExit</key>
    <false/>
  </dict>
  <key>EnvironmentVariables</key>
  <dict>
    ${Object.entries(env).map(([k, v]) => `<key>${xml(k)}</key>\n    <string>${xml(v)}</string>`).join('\n    ')}
  </dict>
  <key>StandardOutPath</key>
  <string>${xml(log)}</string>
  <key>StandardErrorPath</key>
  <string>${xml(log)}</string>
</dict>
</plist>
`
    : `[Unit]\nDescription=DeepBuild hub\n\n[Service]\nExecStart=${program.map(quoted).join(' ')}\nEnvironment=${Object.entries(env).map(([k, v]) => quoted(`${k}=${v}`)).join(' ')}\nRestart=on-failure\n\n[Install]\nWantedBy=default.target\n`);
  return file;
}

export function checkoutProgram(dir: string, home: string): string[] {
  const script = join(dir, 'packages', 'cli', 'dist', 'main.js');
  mkdirSync(dirname(script), { recursive: true });
  writeFileSync(script, 'process.exit(0);\n');
  const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: dir, env: childEnv(home, { GIT_CONFIG_NOSYSTEM: '1' }), stdio: ['ignore', 'pipe', 'pipe'] });
  git('init', '-q', '-b', 'main');
  git('add', '-A');
  git('commit', '-q', '-m', 'A checkout of DeepBuild');
  return [NODE, script, 'hub', 'run'];
}

export function promotedProgram(home: string): string[] {
  const versions = join(home, '.deepbuild', 'versions');
  const commit = '3596'.repeat(10);
  const program = join(versions, commit, 'bin', 'deep');
  mkdirSync(dirname(program), { recursive: true });
  writeFileSync(program, `#!/bin/sh\nexec ${JSON.stringify(NODE)} -e "process.exit(0)"\n`);
  chmodSync(program, 0o755);
  writeFileSync(join(versions, commit, 'build.json'), `${JSON.stringify({ commit, built_by: 'tests/acceptance/3596', kind: 'good' }, null, 2)}\n`);
  symlinkSync(commit, join(versions, 'current'));
  return [join(versions, 'current', 'bin', 'deep'), 'hub', 'run'];
}
export const everPromoted = (home: string): boolean => existsSync(join(home, '.deepbuild', 'versions'));

export interface LaunchedHome { bin: string; root: string; env: Record<string, string> }
export function useLauncher(h: LaunchedHome): void {
  const launcher = join(h.bin, 'launcher');
  writeFileSync(launcher, `#!/bin/sh\nprintf 'launcher %s\\n' "$*" >> '${join(h.bin, 'calls.log')}'\nexec '${NODE}' '${LAUNCHER}' '${join(h.bin, 'launchd')}' "$@"\n`);
  chmodSync(launcher, 0o755);
  h.env.DEEP_HUB_LAUNCHER = launcher;
}
export const serviceCalls = (h: LaunchedHome): string[] => (existsSync(join(h.bin, 'calls.log')) ? readFileSync(join(h.bin, 'calls.log'), 'utf8').split('\n').filter(Boolean) : []);

export const FINISHED = 'setup-finished.json';
export const STOPPED = 'setup-stopped.json';
export const HOOKS_RECORD = 'claude-hooks.json';
export const holds = (h: LaunchedHome, name: string): boolean => existsSync(join(h.root, name));
export const setupRecords = (h: LaunchedHome): string[] => [FINISHED, STOPPED].filter((name) => holds(h, name));

export function designLines(): string[] {
  return readFileSync(DESIGN, 'utf8').split('\n').map((line) => line.replace(/\s+/g, ' '));
}
