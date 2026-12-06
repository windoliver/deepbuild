import { execFileSync, spawn } from 'node:child_process';
import { chmodSync, constants, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const RUN_CHECK = fileURLToPath(new URL('./run-check.mjs', import.meta.url));

export interface Layout { prefix: string; keg: string; node: string; npmReal: string; neighbour: string }
export interface Checked { hub: string; outcome: string; testsRun: number; mask: string | null; failures: { test: string; message: string }[]; stdout: string; stderr: string }

const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}`); };

export function homebrewLikeLayout(): Layout {
  if (process.platform !== 'darwin') blocked(`the seatbelt sandbox runs only on macOS, not ${process.platform}`);
  for (const pkg of ['asks', 'checks-command', 'record', 'supervisor']) if (!existsSync(join(REPO, 'packages', pkg, 'dist/index.js'))) blocked(`packages/${pkg}/dist is not built (npm run build --workspaces)`);
  for (const helper of ['deep-evidence', 'deep-js-list']) if (!['release', 'debug'].some((profile) => existsSync(join(REPO, 'target', profile, helper)))) blocked(`no ${helper} is built under target/ (cargo build -p ${helper}), which the run's evidence needs`);
  const exec = realpathSync(process.execPath);
  const install = dirname(dirname(exec));
  let npmFrom = '';
  try { npmFrom = dirname(dirname(realpathSync(join(dirname(process.execPath), 'npm')))); } catch { blocked(`no npm beside ${process.execPath}`); }
  if (JSON.parse(readFileSync(join(npmFrom, 'package.json'), 'utf8')).name !== 'npm') blocked(`${npmFrom} is not npm's package`);
  const prefix = realpathSync(mkdtempSync(join(tmpdir(), 'deep-4875-brew-')));
  const keg = join(prefix, 'Cellar', 'node', process.versions.node);
  mkdirSync(join(keg, 'bin'), { recursive: true });
  const node = join(keg, 'bin', 'node');
  copyFileSync(exec, node, constants.COPYFILE_FICLONE);
  chmodSync(node, 0o755);
  const libs = existsSync(join(install, 'lib')) ? readdirSync(join(install, 'lib')).filter((f) => f.endsWith('.dylib')) : [];
  if (libs.length) mkdirSync(join(keg, 'lib'));
  for (const lib of libs) copyFileSync(join(install, 'lib', lib), join(keg, 'lib', lib), constants.COPYFILE_FICLONE);
  const modules = join(prefix, 'lib', 'node_modules');
  mkdirSync(modules, { recursive: true });
  execFileSync('/bin/cp', ['-cR', npmFrom, join(modules, 'npm')]);
  symlinkSync(join(modules, 'npm', 'bin', 'npm-cli.js'), join(keg, 'bin', 'npm'));
  symlinkSync(join(modules, 'npm', 'bin', 'npx-cli.js'), join(keg, 'bin', 'npx'));
  mkdirSync(join(modules, 'neighbour'));
  writeFileSync(join(modules, 'neighbour', 'package.json'), '{ "name": "neighbour", "version": "1.0.0" }\n');
  const neighbour = join(modules, 'neighbour', 'secret.txt');
  writeFileSync(neighbour, 'a neighbour of npm\n');
  const npmReal = realpathSync(join(keg, 'bin', 'npm'));
  if (npmReal.startsWith(`${keg}${sep}`)) blocked(`npm's real file ${npmReal} is inside the Node install ${keg}`);
  let version = '';
  try { version = execFileSync(node, [join(keg, 'bin', 'npm'), '--version'], { encoding: 'utf8', env: { PATH: `${join(keg, 'bin')}:/usr/bin:/bin`, HOME: prefix } }).trim(); } catch (error) { blocked(`the layout's Node can't run its npm outside the sandbox: ${String(error)}`); }
  if (!/^\d+\.\d+\.\d+/.test(version)) blocked(`the layout's npm printed ${JSON.stringify(version)} for --version`);
  return { prefix, keg, node, npmReal, neighbour };
}

export function nodeTestProject(tests: Record<string, string>): string {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'deep-4875-checkout-')));
  writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'cart', private: true, type: 'module', scripts: { test: 'node --test' } }));
  mkdirSync(join(root, 'test'));
  for (const [name, text] of Object.entries(tests)) writeFileSync(join(root, 'test', name), text);
  return root;
}

export function runCheckUnder(layout: Layout, checkout: string, runner: string): Promise<Checked> {
  return new Promise((done, fail) => {
    const child = spawn(layout.node, [RUN_CHECK, checkout, runner], { cwd: REPO, env: process.env, stdio: ['ignore', 'pipe', 'pipe'] });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    child.stdout.on('data', (c: Buffer) => out.push(c));
    child.stderr.on('data', (c: Buffer) => err.push(c));
    child.on('error', fail);
    child.on('close', (code) => {
      const text = Buffer.concat(out).toString('utf8');
      try { done(JSON.parse(text) as Checked); } catch { fail(Error(`the hub under ${layout.node} exited ${code} with no result:\n${text}\n${Buffer.concat(err).toString('utf8')}`)); }
    });
  });
}
