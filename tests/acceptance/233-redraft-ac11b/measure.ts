import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));

interface Bench { fingerprint: () => unknown; idleMark: () => unknown; idleSince: (mark: unknown) => number | null }
type Line = { [key: string]: any };

const [bin, outDir, mathFile, handFile, packsJson] = process.argv.slice(2);
const look = JSON.parse(readFileSync(join(REPO, 'crates', 'deep-canvas-marks', 'looks', 'clean.json'), 'utf8')) as unknown;
const packs = JSON.parse(packsJson!) as unknown;

const budgetCall = (doc: string, withPacks: boolean): Line => ({
  call: 'frame_budget', look, writer: 'agent:alpha', doc, render: { seconds: 5, pixels: [1920, 1080] }, fps: 60, ...(withPacks ? { packs } : {}),
});

function p95s(reply: Line | undefined): { runs: number[]; others: Line[] } | string {
  const runs: Line[] = reply?.['limits']?.['gpu']?.['runs'] ?? [];
  if (reply?.['code'] !== undefined || runs.length !== 5) return `frame_budget answered no five GPU runs: ${JSON.stringify(reply).slice(0, 1500)}`;
  return {
    runs: runs.map((r) => (typeof r['p95_ms'] === 'number' ? r['p95_ms'] : NaN)),
    others: runs.map((r) => (typeof r['gpu_others'] === 'number' ? { share: r['gpu_others'] } : { unread: 'frame_budget reported no gpu_others for the run' })),
  };
}

const bench = (await import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href)) as Bench;
const start = loadavg()[0]!;
const mark = bench.idleMark();
const r = spawnSync(bin!, ['run'], {
  cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 3_600_000, killSignal: 'SIGKILL',
  input: `${JSON.stringify({ out: outDir, calls: [budgetCall(handFile!, false), budgetCall(mathFile!, true)] })}\n`,
});
const idle = bench.idleSince(mark);
const end = loadavg()[0]!;
const last = (r.stdout ?? '').trim().split('\n').reverse().find((l) => l.startsWith('{'));
const answer = (() => { try { return JSON.parse(last ?? '') as Line; } catch { return undefined; } })();
const hand = p95s(answer?.['replies']?.[0]);
const math = p95s(answer?.['replies']?.[1]);
const bad = r.status !== 0 || answer?.['ok'] !== true ? `deep-gpu run exited ${String(r.status)}: ${(r.stdout ?? '').slice(-1500)} ${(r.stderr ?? '').slice(-1500)}`
  : typeof hand === 'string' ? `the expansion by hand: ${hand}` : typeof math === 'string' ? `the math@1 document: ${math}` : null;
process.stdout.write(`${JSON.stringify({
  bad,
  hand: typeof hand === 'string' ? null : hand,
  math: typeof math === 'string' ? null : math,
  idle: Array.from({ length: 5 }, () => idle),
  loads: Array.from({ length: 5 }, () => ({ start, end })),
  fingerprint: bench.fingerprint(),
})}\n`);
