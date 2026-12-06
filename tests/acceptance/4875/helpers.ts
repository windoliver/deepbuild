import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HOOKS = fileURLToPath(new URL('./ts-hooks.ts', import.meta.url));
const HUB_RUN = fileURLToPath(new URL('./hub-run.ts', import.meta.url));

export interface HomebrewLikeNode {
  root: string;
  prefix: string;
  keg: string;
  node: string;
  npmInstall: string;
  besideNpmInstall: string;
  besideKeg: string;
}

export interface HubRun {
  hub: string;
  outcome: string;
  testsRun: number;
  mask: string | null;
  evidence: string[];
  failures: string[];
  stdout: string;
  stderr: string;
}

export function homebrewLikeNode(): HomebrewLikeNode {
  if (process.platform !== 'darwin') throw Error('BLOCKED: a Homebrew-like Node layout under the Seatbelt sandbox needs macOS');
  const hubNode = realpathSync(process.execPath);
  const hubInstall = dirname(dirname(hubNode));
  const npmLink = join(dirname(process.execPath), 'npm');
  if (!existsSync(npmLink)) throw Error(`BLOCKED: no npm beside this Node (${process.execPath})`);
  const npmCli = realpathSync(npmLink);
  const npmPackage = dirname(dirname(npmCli));
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'deep-4875-')));
  const prefix = join(root, 'homebrew');
  const keg = join(prefix, 'Cellar', 'node', process.versions.node);
  mkdirSync(join(keg, 'bin'), { recursive: true });
  execFileSync('/bin/cp', ['-c', hubNode, join(keg, 'bin', 'node')]);
  const libs = existsSync(join(hubInstall, 'lib')) ? readdirSync(join(hubInstall, 'lib')).filter((name) => name.endsWith('.dylib')) : [];
  if (libs.length) mkdirSync(join(keg, 'lib'));
  for (const name of libs) execFileSync('/bin/cp', ['-c', join(hubInstall, 'lib', name), join(keg, 'lib', name)]);
  const npmInstall = join(prefix, 'lib', 'node_modules', 'npm');
  mkdirSync(dirname(npmInstall), { recursive: true });
  execFileSync('/bin/cp', ['-cR', npmPackage, npmInstall]);
  symlinkSync(join(npmInstall, 'bin', 'npm-cli.js'), join(keg, 'bin', 'npm'));
  symlinkSync(join(npmInstall, 'bin', 'npx-cli.js'), join(keg, 'bin', 'npx'));
  mkdirSync(join(prefix, 'bin'));
  symlinkSync(join(keg, 'bin', 'node'), join(prefix, 'bin', 'node'));
  const besideNpmInstall = join(prefix, 'lib', 'node_modules', 'other-tool');
  mkdirSync(besideNpmInstall);
  writeFileSync(join(besideNpmInstall, 'package.json'), '{ "name": "other-tool", "version": "1.0.0" }\n');
  writeFileSync(join(besideNpmInstall, 'secret.txt'), 'other-tool-secret\n');
  const besideKeg = join(prefix, 'Cellar', 'node', '0.0.1');
  mkdirSync(besideKeg);
  writeFileSync(join(besideKeg, 'secret.txt'), 'other-node-secret\n');
  return { root, prefix, keg, node: join(keg, 'bin', 'node'), npmInstall, besideNpmInstall, besideKeg };
}

export function npmProject(layout: HomebrewLikeNode, testFile: string): string {
  const checkout = join(layout.root, `checkout-${basename(mkdtempSync(join(layout.root, 'c-')))}`);
  mkdirSync(join(checkout, 'test'), { recursive: true });
  writeFileSync(join(checkout, 'package.json'), `${JSON.stringify({ name: 'unit', private: true, type: 'module', scripts: { test: 'node --test' } })}\n`);
  writeFileSync(join(checkout, 'test', 'a.test.mjs'), testFile);
  return checkout;
}

export function runCheckUnderNode(layout: HomebrewLikeNode, checkout: string, runner: string): Promise<HubRun> {
  const work = mkdtempSync(join(layout.root, 'hub-'));
  const proc = spawn(layout.node, ['--no-warnings', '--conditions=development', '--import', HOOKS, HUB_RUN, checkout, runner, work], { stdio: ['ignore', 'pipe', 'pipe'], env: process.env });
  let out = '';
  let err = '';
  proc.stdout.setEncoding('utf8').on('data', (chunk: string) => { out += chunk; });
  proc.stderr.setEncoding('utf8').on('data', (chunk: string) => { err = `${err}${chunk}`.slice(-4000); });
  return new Promise((done, fail) => proc.once('exit', (code) => {
    const line = out.split('\n').find((l) => l.startsWith('HUB-RUN '));
    if (line) done(JSON.parse(line.slice('HUB-RUN '.length)) as HubRun);
    else fail(Error(`the hub under ${layout.node} exited ${code} with no run: ${err}`));
  }));
}

export function removeLayout(layout: HomebrewLikeNode | undefined): void {
  if (layout) rmSync(layout.root, { recursive: true, force: true });
}
