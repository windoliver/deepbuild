import { execFile, execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { availableParallelism, loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { TestContext } from 'vitest';
import { appFrame, encodePng } from './png.ts';
import type { ReportChange } from './subject.ts';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url)).replace(/\/$/, '');
export const CLI = join(REPO, 'packages/cli/dist/main.js');
const VIDEO = fileURLToPath(new URL('./fixtures/journey.webm', import.meta.url));

export const AC1 = 'AC1 #49.1686f16e';
export const AC2 = 'AC2 #49.eecfc4eb';
export const AC3 = 'AC3 #49.e4fe5f09';
export const AC4 = 'AC4 #49.d8a840c4';
export const AC5 = 'AC5 #49.401f5cdd';
export const AC6 = 'AC6 #49.e7d95c1d';
export const AC7 = 'AC7 #49.72d301c2';
export const AC8 = 'AC8 #49.befb8f7e';

export const USER = 'maya-q7';
export const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');
export const commitOf = (word: string): string => sha256(word).slice(0, 40);

const made: string[] = [];
export function tempDir(): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'dh49-')));
  made.push(dir);
  return dir;
}
export function removeTemps(): void {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

export interface Home { home: string; work: string }
export function homeNamed(): Home {
  const home = join(tempDir(), 'Users', USER);
  const work = join(home, 'shop');
  mkdirSync(join(home, '.deepbuild'), { recursive: true });
  mkdirSync(work, { recursive: true });
  writeFileSync(join(home, '.deepbuild', 'setup-finished.json'), '{}\n');
  return { home, work };
}

export interface Fixture { change: ReportChange; screenshots: Uint8Array[]; logText: string; evidenceDir: string }
export function changeWith(o: { home: Home; commit: string; verdict?: ReportChange['verdict']; screens?: number; message?: string; pageText?: string[]; checks?: ReportChange['checks'] }): Fixture {
  const evidenceDir = join(o.home.work, '.deepbuild-run', 'evidence');
  mkdirSync(evidenceDir, { recursive: true });
  const screenshots: Uint8Array[] = [];
  const evidence: ReportChange['evidence'] = [];
  const license = { name: 'Apache-2.0', allows: ['export', 'report', 'post'] as ('export' | 'report' | 'post')[] };
  for (let i = 0; i < (o.screens ?? 2); i++) {
    const png = encodePng(appFrame(320, 200, i + 1));
    screenshots.push(png);
    const path = join(evidenceDir, `step-${i + 1}.png`);
    writeFileSync(path, png);
    evidence.push({ sha256: sha256(png), kind: 'screenshot', path, origin: 'deepbuild', redaction: 'complete', license });
  }
  const video = readFileSync(VIDEO);
  const videoPath = join(evidenceDir, 'journey.webm');
  writeFileSync(videoPath, video);
  evidence.push({ sha256: sha256(video), kind: 'video', path: videoPath, origin: 'deepbuild', redaction: 'complete', license });
  const logText = `LOG-49 stack served tree ${o.commit} from ${o.home.work}\n`;
  const logPath = join(evidenceDir, 'stack.log');
  writeFileSync(logPath, logText);
  evidence.push({ sha256: sha256(logText), kind: 'log', path: logPath, origin: 'deepbuild', redaction: 'complete', license });
  const checks: ReportChange['checks'] = o.checks ?? [
    { id: 'cart-total-shown', oracle: 'code', outcome: o.verdict === 'PASS' ? 'passed' : 'failed', message: o.message ?? null, screenshot: evidence[0]!.sha256, box: { x: 40, y: 60, width: 120, height: 30 }, atMs: 1200 },
    { id: 'checkout-button-enabled', oracle: 'model', outcome: 'reading', message: null, screenshot: evidence[screenshots.length - 1]!.sha256, box: { x: 180, y: 140, width: 90, height: 24 }, atMs: 2400 },
  ];
  const change: ReportChange = {
    change: 'claim-49-cart', repo: 'acme/shop', commit: o.commit, verdict: o.verdict ?? 'FAIL',
    openItems: ['The total ignores the discount code'],
    maps: [{ change: 'src/total.ts', sentence: 'The cart total applies the discount code' }],
    checks, pageText: o.pageText ?? [], evidence,
    receipt: [`cart-total-shown: failed at 1200 ms, on a stack that served tree ${o.commit}`, `worktree ${o.home.work}`],
  };
  return { change, screenshots, logText, evidenceDir };
}
export function writeChange(dir: string, change: ReportChange): string {
  const file = join(dir, 'change.json');
  writeFileSync(file, JSON.stringify(change));
  return file;
}

export interface Ran { code: number | null; stdout: string; stderr: string; ms: number }
export function deep(cli: string, args: string[], home: string): Promise<Ran> {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) if (!/^(DEEP_|CLAUDE|CODEX|GH_|GITHUB_)/.test(key)) env[key] = value;
  Object.assign(env, { HOME: home, USER, LOGNAME: USER, XDG_CONFIG_HOME: join(home, '.config'), LC_ALL: 'C' });
  const started = performance.now();
  return new Promise((resolve) => {
    execFile(process.execPath, [cli, ...args], { cwd: home, env, encoding: 'utf8', timeout: 120_000, maxBuffer: 64 << 20 }, (error, stdout, stderr) => {
      resolve({ code: error ? (typeof error.code === 'number' ? error.code : 1) : 0, stdout, stderr, ms: performance.now() - started });
    });
  });
}

export async function withHome<T>(home: string, body: () => Promise<T>): Promise<T> {
  const before = process.env.HOME;
  process.env.HOME = home;
  try { return await body(); } finally { process.env.HOME = before; }
}

export function outsideCode(markdown: string): string {
  const kept: string[] = [];
  let fence: { char: string; length: number } | null = null;
  for (const line of markdown.split('\n')) {
    const open = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      if (open && open[1]![0] === fence.char && open[1]!.length >= fence.length && !open[2]!.trim()) fence = null;
      kept.push('');
      continue;
    }
    if (open && !(open[1]![0] === '`' && open[2]!.includes('`'))) { fence = { char: open[1]![0]!, length: open[1]!.length }; kept.push(''); continue; }
    if (/^( {4,}|\t)/.test(line) && (kept.length === 0 || kept.at(-1)!.trim() === '')) { kept.push(''); continue; }
    kept.push(line);
  }
  return kept.join('\n').replace(/<(pre|code)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ').split(/\n\s*\n/).map(withoutCodeSpans).join('\n\n');
}
function withoutCodeSpans(paragraph: string): string {
  let out = '';
  for (let at = 0; at < paragraph.length;) {
    if (paragraph[at] === '\\' && at + 1 < paragraph.length) { out += paragraph.slice(at, at + 2); at += 2; continue; }
    if (paragraph[at] !== '`') { out += paragraph[at]; at++; continue; }
    let n = 0;
    while (paragraph[at + n] === '`') n++;
    let close = -1;
    for (let k = at + n; k < paragraph.length;) {
      if (paragraph[k] !== '`') { k++; continue; }
      let m = 0;
      while (paragraph[k + m] === '`') m++;
      if (m === n) { close = k; break; }
      k += m;
    }
    if (close < 0) { out += paragraph.slice(at, at + n); at += n; continue; }
    out += ' ';
    at = close + n;
  }
  return out;
}
export function noticesOf(markdown: string, quoted: { logins: string[]; issues: number[]; hosts: string[] }): string[] {
  return notices(markdown).filter((n) => quoted.logins.some((l) => n === `a mention @${l}`) || quoted.issues.some((i) => n === `an issue link #${i}`) || quoted.hosts.some((h) => n.startsWith('a link') && n.includes(h)));
}
function notices(markdown: string): string[] {
  const text = outsideCode(markdown);
  const found: string[] = [];
  for (const m of text.matchAll(/(?:^|[^\w`])@([A-Za-z0-9][A-Za-z0-9-]*)/g)) found.push(`a mention @${m[1]}`);
  for (const m of text.matchAll(/(?:^|[^\w&])#(\d+)\b/g)) found.push(`an issue link #${m[1]}`);
  for (const m of text.matchAll(/(?:https?:\/\/|www\.)[^\s<>)]+/g)) found.push(`a link ${m[0]}`);
  for (const m of text.matchAll(/<a\s[^>]*>|\]\([^)]*\)/gi)) found.push(`a link ${m[0]}`);
  return found;
}

const REFERENCE_MACS = [{ model: 'Mac15,7', chip: 'Apple M3 Pro', gib: 36 }, { model: 'Mac15,12', chip: 'Apple M3', gib: 16 }];
const sh = (cmd: string, ...args: string[]): string => execFileSync(cmd, args, { encoding: 'utf8' }).trim();
export interface Load { one: number; cores: number }
export const load = (): Load => ({ one: loadavg()[0]!, cores: availableParallelism() });
function environmentProblem(loads: Load[]): string | null {
  if (process.platform !== 'darwin') return `platform ${process.platform}`;
  let model: string, chip: string, gib: number, power: string, therm: string;
  try {
    model = sh('sysctl', '-n', 'hw.model');
    chip = sh('sysctl', '-n', 'machdep.cpu.brand_string');
    gib = Math.round(Number(sh('sysctl', '-n', 'hw.memsize')) / 2 ** 30);
    power = sh('pmset', '-g');
    therm = sh('pmset', '-g', 'therm');
  } catch (e) {
    return `machine unreadable: ${(e as Error).message}`;
  }
  if (!REFERENCE_MACS.some((m) => m.model === model && m.chip === chip && m.gib === gib)) return `not a reference Mac: ${model} / ${chip} / ${gib} GiB`;
  const lpm = /^\s*lowpowermode\s+(\d)/m.exec(power);
  if (!lpm) return 'Low Power Mode state unknown';
  if (lpm[1] !== '0') return 'Low Power Mode is on';
  if ([...therm.matchAll(/_Limit\s*=\s*(\d+)/g)].some((m) => Number(m[1]) < 100) || !/No thermal warning level/.test(therm)) return `thermal state not nominal: ${therm.replace(/\s+/g, ' ')}`;
  const worst = loads.reduce((a, b) => (b.one / b.cores > a.one / a.cores ? b : a), loads[0] ?? { one: 0, cores: 1 });
  if (worst.one > worst.cores) return `heavy contention: 1-minute load ${worst.one.toFixed(1)} on ${worst.cores} cores`;
  return null;
}
export function inconclusiveIfOffReference(ctx: TestContext, loads: Load[], what: string): void {
  const problem = environmentProblem(loads);
  if (!problem) return;
  console.log(`INCONCLUSIVE (${problem}): ${what}`);
  ctx.skip(`INCONCLUSIVE (${problem}): ${what}`);
}
export function judge(name: string, runs: number[], limit: number, unit: string): { verdict: 'PASS' | 'FAIL' | 'INCONCLUSIVE'; text: string } {
  const spread = (Math.max(...runs) - Math.min(...runs)) / Math.max(Math.min(...runs), 1e-9);
  const margin = Math.max(0.05, spread);
  const text = `${name}: ${runs.map((r) => r.toFixed(1)).join(', ')} ${unit} against under ${limit} ${unit} (margin ${(margin * 100).toFixed(0)}%)`;
  if (runs.every((r) => r < limit)) return { verdict: 'PASS', text };
  if (runs.every((r) => r > limit * (1 + margin))) return { verdict: 'FAIL', text };
  return { verdict: 'INCONCLUSIVE', text };
}
export const median = (xs: readonly number[]): number => [...xs].sort((a, b) => a - b)[Math.floor((xs.length - 1) / 2)]!;

const gitHere = (...args: string[]) => execFileSync('git', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 256 << 20 }).trim();
export interface BaseCli { label: string; cli: string | null }
export function mergeBaseCli(): BaseCli {
  let sha: string;
  try { sha = gitHere('merge-base', 'HEAD', 'origin/main'); } catch (e) { throw Error(`BLOCKED: no merge base with origin/main to compare with: ${(e as Error).message.split('\n')[0]}`); }
  const label = `the merge base ${sha.slice(0, 12)}`;
  const index = spawnSync('git', ['show', `${sha}:packages/github/src/index.ts`], { cwd: REPO, encoding: 'utf8' }).stdout ?? '';
  if (!/\bwriteReport\b/.test(index)) return { label: `${label}, which has no deep report`, cli: null };
  const dir = join(tmpdir(), `dh49-base-${sha.slice(0, 12)}`);
  if (existsSync(join(dir, '.built'))) return { label, cli: join(dir, 'packages/cli/dist/main.js') };
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  execFileSync('/bin/sh', ['-c', `git -C '${REPO}' archive ${sha} | tar -x -C '${dir}'`], { stdio: 'pipe' });
  mkdirSync(join(dir, 'node_modules/@deepbuild'), { recursive: true });
  for (const entry of readdirSync(join(REPO, 'node_modules'))) if (entry !== '@deepbuild') symlinkSync(join(REPO, 'node_modules', entry), join(dir, 'node_modules', entry));
  for (const pkg of readdirSync(join(dir, 'packages'))) {
    const file = join(dir, 'packages', pkg, 'package.json');
    const name = existsSync(file) ? String((JSON.parse(readFileSync(file, 'utf8')) as { name?: string }).name ?? '') : '';
    if (name.startsWith('@deepbuild/')) symlinkSync(join(dir, 'packages', pkg), join(dir, 'node_modules/@deepbuild', name.slice('@deepbuild/'.length)));
  }
  const built = spawnSync('npm', ['run', 'build', '--workspaces'], { cwd: dir, encoding: 'utf8', timeout: 1_800_000 });
  if (built.status !== 0) throw Error(`BLOCKED: building ${label}: ${(built.stderr ?? '').slice(-2000)}`);
  writeFileSync(join(dir, '.built'), `${sha}\n`);
  return { label, cli: join(dir, 'packages/cli/dist/main.js') };
}
