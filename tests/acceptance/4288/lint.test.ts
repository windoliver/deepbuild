import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { AC3, MINUTE, NODE, REPO, baseBytes, blocked, cleanup, isolatedEnv, ownedDir, plantedFailure, requireCheckout, run, shown, writePlanted } from './helpers.ts';

afterAll(cleanup);

interface Planted { file: string; line: number; text: string }

const PLANTED: Planted[] = [
  { file: 'scripts/dh4288-equal.mjs', line: 3, text: "import { fileURLToPath } from 'node:url';\n\nif (process.argv[1] === fileURLToPath(import.meta.url)) console.log('started');\n" },
  { file: 'scripts/dh4288-file-url.mjs', line: 2, text: "import { join } from 'node:path';\nif (import.meta.url === `file://${process.argv[1]}`) console.log(join('started'));\n" },
  { file: 'scripts/dh4288-resolved.mjs', line: 4, text: "import { resolve } from 'node:path';\nimport { fileURLToPath } from 'node:url';\n\nif (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) console.log('started');\n" },
];

const REAL_PATH = ['lanes.mjs', 'reach.mjs', 'issue-time.mjs', 'studied-names.mjs', 'search-reading.mjs', 'advisories.mjs', 'color-literal-guard.mjs'];

const NAIVE_LINT = `import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
const at = process.argv.indexOf('--root');
const root = at === -1 ? process.cwd() : process.argv[at + 1];
const found = [];
for (const name of readdirSync(join(root, 'scripts')).filter((name) => name.endsWith('.mjs')).sort()) {
  readFileSync(join(root, 'scripts', name), 'utf8').split('\\n').forEach((line, index) => {
    if (line.includes('process.argv[1] === fileURLToPath(import.meta.url)')) found.push(\`FAIL main guard: scripts/\${name}:\${index + 1} compares process.argv[1] with its own path unresolved\`);
  });
}
for (const line of found) console.log(line);
if (!found.length) console.log('PASS main guard');
process.exit(found.length ? 1 : 0);
`;

const env = (dir: string): NodeJS.ProcessEnv => isolatedEnv(dir, { HOME: join(dir, 'home'), TMPDIR: join(dir, 'tmp'), PATH: `${join(dir, 'bin')}:/usr/bin:/bin:/usr/sbin:/sbin` });

function scratch(): string {
  requireCheckout();
  const dir = ownedDir('dh4288-lint-');
  for (const name of ['home', 'tmp', 'bin']) mkdirSync(join(dir, name));
  symlinkSync(NODE, join(dir, 'bin', 'node'));
  return dir;
}

function checkout(root: string, files: Array<{ file: string; text: string }>, home: string): string {
  for (const { file, text } of files) writePlanted(join(root, file), text);
  mkdirSync(join(root, 'packages', 'jobs'), { recursive: true });
  const git = (args: string[]): void => {
    const done = spawnSync('git', ['-c', 'user.name=dh4288', '-c', 'user.email=dh4288@example.test', ...args], { cwd: root, env: isolatedEnv(root, { HOME: home }), encoding: 'utf8' });
    if (done.status !== 0) blocked(`git ${args[0]} failed in the test's checkout: ${done.stderr.trim()}; put git on PATH`);
  };
  git(['init', '-q', '-b', 'main']);
  git(['add', '-A']);
  git(['commit', '-q', '-m', 'Scripts with a main-module guard']);
  return root;
}

function lintLaneCommands(cwd: string, dir: string): string[][] {
  const listed = spawnSync(NODE, ['--input-type=module', '-e', "const { checks } = await import(process.argv[1]); console.log(JSON.stringify(checks.find((c) => c.name === 'lint')?.commands ?? null));", join(cwd, 'scripts', 'lanes.mjs')], { cwd, env: env(dir), encoding: 'utf8' });
  const commands = listed.status === 0 ? JSON.parse(listed.stdout) as string[][] | null : null;
  if (!commands) return blocked(`scripts/lanes.mjs's lint lane can't be read: ${shown(listed.stderr)}`);
  return commands.filter(([program, script]) => program === NODE && /^scripts\/[\w.-]+\.mjs$/.test(script ?? '')).map((command) => command.slice(1));
}

interface Lint { args: string[]; status: number | null; output: string }

async function runLint(args: readonly string[], cwd: string, root: string, dir: string): Promise<Lint> {
  const ran = await run(NODE, [...args, '--root', root], env(dir), cwd);
  return { args: [...args], status: ran.status, output: `${ran.stdout}${ran.stderr}` };
}

const names = (output: string, { file, line }: { file: string; line: number }): boolean => new RegExp(`${file.replaceAll('.', '\\.')}:${line}(?!\\d)`).test(output);
const mentions = (output: string, file: string): boolean => output.includes(file);

let found: { lint: string[]; planted: string; real: string; dir: string } | null = null;

async function theGuardLint(): Promise<{ lint: string[]; planted: string; real: string; dir: string }> {
  if (found) return found;
  const dir = scratch();
  const planted = checkout(join(dir, 'planted'), PLANTED, join(dir, 'home'));
  const real = checkout(join(dir, 'real-path'), REAL_PATH.map((name) => ({ file: `scripts/${name}`, text: baseBytes(`scripts/${name}`) })), join(dir, 'home'));
  const commands = lintLaneCommands(REPO, dir);
  const runs = await Promise.all(commands.map((args) => runLint(args, REPO, planted, dir)));
  const naming = runs.filter(({ output }) => PLANTED.some((one) => names(output, one)));
  if (!naming.length) throw Error(`${AC3} no command of the lint lane in scripts/lanes.mjs, run with --root on a checkout of the three planted scripts, names any of them by file and line: the lane runs ${commands.map((c) => c.join(' ')).join(', ')}`);
  const lint = naming.sort((a, b) => PLANTED.filter((one) => names(b.output, one)).length - PLANTED.filter((one) => names(a.output, one)).length)[0]!.args;
  return (found = { lint, planted, real, dir });
}

async function theLintRefusesThePlantedAndPassesTheSeven(cwd = REPO): Promise<void> {
  const { lint, planted, real, dir } = await theGuardLint();
  const onPlanted = await runLint(lint, cwd, planted, dir);
  const said = shown(onPlanted.output, 1500);
  for (const one of PLANTED) expect(names(onPlanted.output, one), `${AC3} node ${lint.join(' ')} --root <planted> names ${one.file}:${one.line}, the line of its guard: ${said}`).toBe(true);
  expect(onPlanted.status, `${AC3} node ${lint.join(' ')} fails the checkout of the three planted scripts: ${said}`).not.toBe(0);
  const onReal = await runLint(lint, cwd, real, dir);
  const named = REAL_PATH.filter((name) => mentions(onReal.output, `scripts/${name}`));
  expect(named, `${AC3} node ${lint.join(' ')} names none of the seven scripts that compare the real path: ${shown(onReal.output, 1500)}`).toEqual([]);
  expect(onReal.status, `${AC3} node ${lint.join(' ')} passes the checkout of the seven scripts that compare the real path: ${shown(onReal.output, 1500)}`).toBe(0);
}

describe(`${AC3} a lint in the lint lane refuses a main-module guard that compares process.argv[1] unresolved`, () => {
  it(`${AC3} the lint fails the three planted scripts, naming each file and the line of its guard, and passes the seven that compare the real path today`, () => theLintRefusesThePlantedAndPassesTheSeven(), 4 * MINUTE);

  it(`${AC3} (wrong program) a lint that knows only the process.argv[1] === fileURLToPath(import.meta.url) form fails, naming the file:// and resolve() scripts it missed`, async () => {
    const right = await plantedFailure(() => theLintRefusesThePlantedAndPassesTheSeven());
    if (right) blocked(`the right program fails this criterion itself, so its wrong program proves nothing: ${right.slice(0, 400)}`);
    const { lint, dir } = await theGuardLint();
    const copy = join(dir, 'naive');
    cpSync(join(REPO, 'scripts'), join(copy, 'scripts'), { recursive: true });
    symlinkSync(join(REPO, 'node_modules'), join(copy, 'node_modules'));
    writeFileSync(join(copy, lint[0]!), NAIVE_LINT);
    const failure = await plantedFailure(() => theLintRefusesThePlantedAndPassesTheSeven(copy));
    expect(failure).toMatch(/names scripts\/dh4288-file-url\.mjs:2/);
  }, 6 * MINUTE);
});
