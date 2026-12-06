import { execFileSync, spawn } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const AC = { 1: '#4876.b156af50', 2: '#4876.b14a5e4f' } as const;

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const BUILD_COMMAND = 'cargo build -p deep-js-list';
const HERE = dirname(fileURLToPath(import.meta.url));
const SEEDED_BUG = join(REPO, 'packages/conformance/fixtures/gate/cases/seeded-bug');
const LEFT_OUT = ['.git', 'node_modules', 'target', 'tests'];
const BUILT_PACKAGES = ['cli', 'conformance', 'checks-command', 'supervisor', 'record', 'asks', 'hub'];

export type Helper = 'deep-hook' | 'deep-evidence' | 'deep-js-list';

export function needBuilt(helpers: Helper[]): void {
  const absent = helpers.filter((h) => !existsSync(join(REPO, 'target/debug', h)));
  if (absent.length) throw Error(`BLOCKED: ${absent.join(', ')} is not built under ${join(REPO, 'target/debug')}; run cargo build ${absent.map((h) => `-p ${h}`).join(' ')} first`);
  const unbuilt = BUILT_PACKAGES.filter((p) => !existsSync(join(REPO, 'packages', p, 'dist')));
  if (unbuilt.length) throw Error(`BLOCKED: packages ${unbuilt.join(', ')} are not built; run npm run build --workspaces --if-present first`);
}

const copies: string[] = [];

export function checkoutCopyWith(helpers: Helper[]): string {
  needBuilt(helpers);
  const copy = realpathSync(mkdtempSync(join(tmpdir(), 'a4876-')));
  copies.push(copy);
  for (const entry of readdirSync(REPO)) if (!LEFT_OUT.includes(entry)) execFileSync('/bin/cp', ['-cR', join(REPO, entry), join(copy, entry)]);
  const packages = readdirSync(join(copy, 'packages')).filter((name) => existsSync(join(copy, 'packages', name, 'package.json')));
  for (const name of packages) rmSync(join(copy, 'packages', name, 'dist', 'deep-js-list'), { force: true });
  mkdirSync(join(copy, 'node_modules', '@deepbuild'), { recursive: true });
  for (const name of readdirSync(join(REPO, 'node_modules')))
    if (name !== '@deepbuild' && name !== '.bin') symlinkSync(join(REPO, 'node_modules', name), join(copy, 'node_modules', name));
  for (const name of packages) symlinkSync(join(copy, 'packages', name), join(copy, 'node_modules', '@deepbuild', name));
  if (existsSync(join(REPO, 'node_modules', '.bin'))) symlinkSync(join(REPO, 'node_modules', '.bin'), join(copy, 'node_modules', '.bin'));
  mkdirSync(join(copy, 'target/debug'), { recursive: true });
  for (const helper of helpers) copyFileSync(join(REPO, 'target/debug', helper), join(copy, 'target/debug', helper));
  return copy;
}

export function removeCopies(): void {
  for (const copy of copies.splice(0)) rmSync(copy, { recursive: true, force: true });
}

export function seededBugFixCheckout(): string {
  const checkout = realpathSync(mkdtempSync(join(tmpdir(), 'a4876-cart-')));
  copies.push(checkout);
  cpSync(join(SEEDED_BUG, 'fix'), checkout, { recursive: true });
  return checkout;
}

export interface Ran { code: number | null; stdout: string; stderr: string }

function runNode(args: string[], cwd: string, timeoutMs: number): Promise<Ran> {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(GIT_|DEEP_|CLAUDE|VITEST|NODE_OPTIONS$)/.test(key)));
  return new Promise((resolve) => {
    const child = spawn(process.execPath, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => { stdout += chunk; });
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => { stderr += chunk; });
    const timer = setTimeout(() => child.kill('SIGTERM'), timeoutMs);
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, stdout, stderr }); });
  });
}

export interface CommandRunSeen { outcome: string; mask: string | null; evidence: string[]; failures: { message: string }[] }

export async function commandRunOfSeededBugFix(copy: string): Promise<CommandRunSeen> {
  const r = await runNode([join(HERE, 'command-run.mjs'), copy, seededBugFixCheckout()], copy, 300_000);
  const line = r.stdout.trim().split('\n').at(-1) ?? '';
  try { return JSON.parse(line) as CommandRunSeen; } catch { throw Error(`the command run printed no result (exit ${r.code}): ${r.stdout.slice(-1500)} ${r.stderr.slice(-1500)}`); }
}

export const runText = (run: CommandRunSeen): string => [`outcome ${run.outcome}`, `mask ${run.mask}`, ...run.evidence, ...run.failures.map((f) => f.message)].join('\n');

export interface Play { judgement: string; outcome: string; reasons: string; line: string }

export async function playSeededBug(copy: string): Promise<{ twin: Play; output: string }> {
  const r = await runNode([join(copy, 'packages/conformance/dist/bin.js'), 'gate', 'run', '--case', 'seeded-bug'], copy, 1_500_000);
  const output = `${r.stdout}\n${r.stderr}`.trim();
  const line = r.stdout.split('\n').find((l) => /^\S+ seeded-bug twin: /.test(l));
  if (!line) throw Error(`the kit printed no line for seeded-bug's twin (exit ${r.code}): ${output.slice(-3000)}`);
  const m = /^(\S+) seeded-bug twin: (\S+)(?: — (.*))?$/.exec(line)!;
  const twin = { judgement: m[1]!, outcome: m[2]!, reasons: m[3] ?? '', line };
  if (twin.judgement === 'BLOCKED' && twin.outcome === 'none') throw Error(`BLOCKED: the kit could not play seeded-bug's twin: ${line}`);
  return { twin, output };
}
