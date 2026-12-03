import { spawn } from 'node:child_process';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { it } from 'vitest';

const AC = '#4579.e133b830';
const RUNNER = fileURLToPath(new URL('../../../benchmarks/hub-soak.mjs', import.meta.url));
const DRIFT = 0.05;
const BOUND_MS = 90 * 60_000;

interface Reading { rssBytes: number }
interface Report { baseline?: Reading; last?: Reading; verdict?: string; reasons?: string[] }
interface Soak { code: number | null; report: Report | undefined; out: string }

function soakOf100000Events(plant?: string): Promise<Soak> {
  const root = realpathSync(mkdtempSync('/tmp/soak-4579-'));
  const { DEEP_HUB_PLANT: _, ...env } = process.env;
  const child = spawn(process.execPath, [RUNNER, '--sessions', '30', '--events', '100000', '--root', root], {
    env: plant ? { ...env, DEEP_HUB_PLANT: plant } : env, stdio: ['ignore', 'pipe', 'pipe'],
  });
  const bound = setTimeout(() => child.kill('SIGTERM'), BOUND_MS);
  let out = '';
  child.stdout.setEncoding('utf8').on('data', (d: string) => { out += d; });
  child.stderr.setEncoding('utf8').on('data', (d: string) => { out += d; });
  return new Promise((resolve) => child.on('close', (code) => {
    clearTimeout(bound);
    rmSync(root, { recursive: true, force: true });
    const reports = out.split('\n').filter((line) => line.trim().startsWith('{')).flatMap((line) => {
      try { return [JSON.parse(line) as Report]; } catch { return []; }
    }).filter((value) => 'verdict' in value);
    resolve({ code, report: reports.at(-1), out: out.slice(-4000) });
  }));
}

it.concurrent(`${AC} node benchmarks/hub-soak.mjs --sessions 30 --events 100000 prints a JSON line whose rssBytes at the end is less than 5% above its reading once 20,000 events were sent, with verdict PASS`, async ({ expect }) => {
  const run = await soakOf100000Events();
  expect(run.report, `the soak prints a JSON line with a verdict within ${BOUND_MS / 60_000} minutes:\n${run.out}`).toBeDefined();
  const report = run.report!;
  expect(report.baseline?.rssBytes, `the JSON line's baseline holds the rssBytes read once 20,000 events were sent: ${JSON.stringify(report)}`).toBeTypeOf('number');
  expect(report.last?.rssBytes, `the JSON line's last holds the rssBytes read at the end: ${JSON.stringify(report)}`).toBeTypeOf('number');
  expect(report.last!.rssBytes, `rssBytes at the end is less than 5% above the reading at 20,000 events: ${JSON.stringify(report)}`).toBeLessThan(report.baseline!.rssBytes * (1 + DRIFT));
  expect(report.verdict, JSON.stringify(report)).toBe('PASS');
}, BOUND_MS + 120_000);

it.concurrent(`${AC} with DEEP_HUB_PLANT=keeps-every-hook, a hub that keeps every hook request it handles in memory, the same soak's verdict is FAIL`, async ({ expect }) => {
  const run = await soakOf100000Events('keeps-every-hook');
  expect(run.report, `the planted soak prints a JSON line with a verdict within ${BOUND_MS / 60_000} minutes:\n${run.out}`).toBeDefined();
  expect(run.report!.verdict, `the planted hub's soak reads FAIL: ${JSON.stringify(run.report)}`).toBe('FAIL');
}, BOUND_MS + 120_000);
