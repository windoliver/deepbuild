import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { onTestFinished } from 'vitest';

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const LANE = join(REPO, 'scripts', 'import-lane.mjs');
const FIXTURE = 'parity/io/import-settings.scene';
export const EXITS_WITHIN = 60_000;
export const WAIT = 150_000;
export const TEST_LIMIT = 420_000;

export type JsonObject = { [key: string]: unknown };

export interface World { dir: string; home: string; store: string; suite: string }

export function world(name: string, profile: string | null, importer: (dir: string) => string): World {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), `deep-6398-${name}-`)));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  const home = join(dir, 'home');
  mkdirSync(home);
  const gltf = join(dir, 'import-settings.json');
  copyFileSync(join(REPO, 'parity', 'io', 'import-settings.json'), gltf);
  writeFileSync(join(dir, 'import-settings.import.json'), '{}');
  const suite = join(dir, 'suite.json');
  writeFileSync(suite, JSON.stringify({
    lanes: { import: { runner: ['node', 'scripts/import-lane.mjs'], importer: importer(dir) } },
    fixtures: [{ name: FIXTURE, lanes: ['import'], backends: [], owner: 'you', ...(profile ? { profile } : {}), gltf, comparisons: ['counts'], twins: [] }],
    waivers: [], expected_failures: [],
  }));
  return { dir, home, store: join(dir, 'store'), suite };
}

export function alive(pid: number): boolean {
  const ps = spawnSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8' });
  const stat = (ps.stdout ?? '').trim();
  return stat !== '' && !stat.startsWith('Z');
}

export function readNumber(file: string): number | null {
  if (!existsSync(file)) return null;
  const n = Number(readFileSync(file, 'utf8').trim());
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function reap(pidFile: string): void {
  onTestFinished(() => {
    const pid = readNumber(pidFile);
    if (pid !== null && alive(pid)) {
      try { process.kill(pid, 'SIGKILL'); } catch {}
    }
  });
}

export interface Ran { ended: boolean; exitAt: number; stdout: string; stderr: string; answers: JsonObject[] }

export async function runLane(at: World, env: Record<string, string>): Promise<Ran> {
  const request = { lane: 'import', fixture: FIXTURE, twin: null, suite: at.suite, store: at.store, commit: 'a'.repeat(40), planted: null, base: null };
  const lane = spawn(process.execPath, [LANE], { cwd: REPO, stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, HOME: at.home, ...env } });
  onTestFinished(() => { if (lane.exitCode === null && lane.signalCode === null) lane.kill('SIGKILL'); });
  let stdout = '';
  let stderr = '';
  lane.stdout.setEncoding('utf8').on('data', (d: string) => { stdout += d; });
  lane.stderr.setEncoding('utf8').on('data', (d: string) => { stderr += d; });
  lane.stdin.on('error', () => {});
  lane.stdin.end(`${JSON.stringify(request)}\n`);
  let timer: NodeJS.Timeout | undefined;
  const ended = await new Promise<boolean>((done) => {
    timer = setTimeout(() => done(false), WAIT); // deadline: bounds the wait for the lane to exit, so a lane held by its process fails at the assertion on ended
    lane.on('close', () => done(true));
  });
  clearTimeout(timer);
  const exitAt = Date.now();
  const answers = stdout.split('\n').filter((line) => line.trim()).map((line) => {
    try { return JSON.parse(line) as JsonObject; } catch { return { unparsed: line }; }
  });
  return { ended, exitAt, stdout, stderr, answers };
}

export const said = (ran: Ran): string => `stdout: ${ran.stdout.slice(-1500)} stderr: ${ran.stderr.slice(-1500)}`;
export const reading = (ran: Ran): unknown[] => ran.answers.map((a) => [a['verdict'], a['reason']]);
