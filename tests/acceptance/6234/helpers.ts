import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { availableParallelism, homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url)).replace(/\/$/, '');
const NODE = process.execPath;
const SOURCE = /\.(?:[cm]?[jt]s|[jt]sx)$/;

export const redact = (text: string, ...roots: string[]): string =>
  [...roots, REPO].reduce((out, root) => out.split(root).join(root === REPO ? '<checkout>' : '<scratch>'), text).split(homedir()).join('~');

const gitEnv = (): NodeJS.ProcessEnv => ({ ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_'))), GIT_OPTIONAL_LOCKS: '0' });

function git(cwd: string, ...args: string[]): string {
  const r = spawnSync('git', ['-c', 'user.name=blind', '-c', 'user.email=blind@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd, env: gitEnv(), encoding: 'utf8', maxBuffer: 1 << 28 });
  if (r.status !== 0) throw Error(`BLOCKED: git ${args.join(' ')} failed in ${redact(cwd)}: ${redact(r.stderr ?? String(r.error))}`);
  return r.stdout;
}

export function listed(): string[] {
  return git(REPO, 'ls-files', '-z', '--cached', '--others', '--exclude-standard').split('\0').filter((path) => path && existsSync(join(REPO, path)));
}

export const isSuite = (path: string): boolean =>
  SOURCE.test(path) && (path.startsWith('tests/') || /(?:^|\/)tests?\//.test(path) || /\.test\.[cm]?[jt]sx?$/.test(path));

export function hardLinksIn(text: string): number[] {
  const exec = ['process', 'execPath'].join('\\.');
  const names = [exec];
  for (const m of text.matchAll(new RegExp(`(?<![\\w$])(?:const|let|var)\\s+([A-Za-z_$][\\w$]*)\\s*=\\s*${exec}(?![\\w$])`, 'g'))) names.push(m[1]!.replace(/\$/g, '\\$'));
  const call = new RegExp(`(?<![\\w$])link(?:Sync)?\\s*\\(\\s*(?:${names.join('|')})(?![\\w$])`);
  const found: number[] = [];
  text.split('\n').forEach((line, index) => {
    if (!/^\s*(?:\/\/|\/?\*)/.test(line) && call.test(line)) found.push(index + 1);
  });
  return found;
}

export function suiteText(link: 'hard' | 'symbolic'): string {
  const make = link === 'hard'
    ? `  try { ${['link', 'Sync'].join('')}(${['process', 'execPath'].join('.')}, node); } catch { copyFileSync(${['process', 'execPath'].join('.')}, node); }`
    : `  try { ${['sym', 'link', 'Sync'].join('')}(${['process', 'execPath'].join('.')}, node); } catch { copyFileSync(${['process', 'execPath'].join('.')}, node); }`;
  return [
    `import { chmodSync, copyFileSync, ${link === 'hard' ? 'linkSync' : 'symlinkSync'}, mkdtempSync } from 'node:fs';`,
    `import { tmpdir } from 'node:os';`,
    `import { join } from 'node:path';`,
    ``,
    `export function nodeInBin(): string {`,
    `  const bin = mkdtempSync(join(tmpdir(), 'suite-bin-'));`,
    `  const node = join(bin, 'node');`,
    make,
    `  chmodSync(node, 0o755);`,
    `  return node;`,
    `}`,
    ``,
  ].join('\n');
}

export interface Scratch { root: string; real: string[]; drop(): void }

export function scratch(plants: Record<string, string>): Scratch {
  const root = mkdtempSync(join(tmpdir(), 't6234-'));
  git(root, 'init', '-q', '-b', 'main');
  writeFileSync(join(root, '.git/info/exclude'), '/scripts/\n/node_modules\n');
  for (const path of listed().filter((p) => p.startsWith('scripts/'))) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    copyFileSync(join(REPO, path), join(root, path));
  }
  if (existsSync(join(REPO, 'node_modules'))) symlinkSync(join(REPO, 'node_modules'), join(root, 'node_modules'), 'dir');
  writeFileSync(join(root, 'package.json'), `${JSON.stringify({ name: 'scratch-root', private: true, type: 'module' })}\n`);
  const real = listed().filter(isSuite);
  for (const path of real) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    copyFileSync(join(REPO, path), join(root, path));
  }
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'the real tree');
  git(root, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  for (const [path, text] of Object.entries(plants)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'the planted suites');
  return { root, real, drop: () => rmSync(root, { recursive: true, force: true }) };
}

export interface Ran { command: string; status: number | null; signal: string | null; output: string }

export async function lintLane(root: string): Promise<Ran[]> {
  const { checks } = (await import('../../../scripts/lanes.mjs')) as unknown as { checks: { name: string; commands: string[][] }[] };
  const lane = checks.find((check) => check.name === 'lint');
  if (!lane) throw Error('BLOCKED: scripts/lanes.mjs has no lint lane');
  const commands = lane.commands.filter((command) => command[0] === NODE);
  const stub = mkdtempSync(join(tmpdir(), 't6234-bin-'));
  writeFileSync(join(stub, 'cargo'), '#!/bin/sh\necho "cargo is not run in this scratch copy" >&2\nexit 127\n');
  chmodSync(join(stub, 'cargo'), 0o755);
  const env = { ...gitEnv(), PATH: `${stub}:${dirname(NODE)}:${process.env.PATH ?? ''}` };
  const ran: Ran[] = [];
  const queue = [...commands];
  const one = (command: string[]): Promise<Ran> => new Promise((resolve) => {
    const child = spawn(command[0]!, command.slice(1), { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'], timeout: 900_000 });
    let output = '';
    child.stdout.setEncoding('utf8').on('data', (d: string) => (output += d));
    child.stderr.setEncoding('utf8').on('data', (d: string) => (output += d));
    child.on('error', (error) => (output += `\n${error.message}`));
    child.on('close', (status, signal) => resolve({ command: `node ${command.slice(1).join(' ')}`, status, signal, output: redact(output, root) }));
  });
  const worker = async (): Promise<void> => {
    for (let next = queue.shift(); next; next = queue.shift()) ran.push(await one(next));
  };
  try {
    await Promise.all(Array.from({ length: Math.max(1, Math.floor(availableParallelism() / 4)) }, worker));
  } finally {
    rmSync(stub, { recursive: true, force: true });
  }
  return ran;
}

export const failingLines = (ran: Ran): string[] =>
  ran.status === 0 ? [] : ran.output.split('\n').filter((line) => !/^\s*(?:PASS|NOTE|ok)\b/.test(line));

export const names = (ran: Ran, path: string): boolean => failingLines(ran).some((line) => line.includes(path));

export const shown = (runs: readonly Ran[]): string =>
  runs.map((r) => `${r.command}: exit ${r.status ?? r.signal}`).join('; ');

export const readReal = (path: string): string => readFileSync(join(REPO, path), 'utf8');
