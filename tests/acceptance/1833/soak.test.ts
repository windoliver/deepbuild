import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AC, inconclusive } from './helpers.ts';

const RUNNER = fileURLToPath(new URL('../../../benchmarks/hub-soak.mjs', import.meta.url));
const FULL_MS = 8 * 3_600_000;
const DURATION_MS = Number(process.env.DEEP_1833_SOAK_MS ?? FULL_MS);
const SAMPLE_MS = Math.max(2_000, Math.round(DURATION_MS / 2_400));
const PLANT_MS = 80_000;
const METRICS = ['openFiles', 'rssBytes', 'children'] as const;

type Metrics = Record<(typeof METRICS)[number], number>;
interface Report { baseline: Metrics; last: Metrics; verdict: string; reasons: string[] }
interface Soaked { code: number | null; report: Report | null; out: string; root: string }

function soak(durationMs: number, sampleMs: number, plant?: string): Promise<Soaked> {
  const root = realpathSync(mkdtempSync('/tmp/soak-1833-'));
  const { DEEP_HUB_PLANT: _, ...env } = process.env;
  const child = spawn(process.execPath, [RUNNER, '--sessions', '30', '--duration', String(durationMs), '--sample', String(sampleMs), '--root', root], {
    env: plant ? { ...env, DEEP_HUB_PLANT: plant } : env, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  child.stdout.setEncoding('utf8').on('data', (d: string) => { out += d; });
  child.stderr.setEncoding('utf8').on('data', (d: string) => { out += d; });
  return new Promise((resolve) => child.on('close', (code) => {
    const line = out.split('\n').reverse().find((l) => /^\{.*"verdict"/.test(l.trim()));
    resolve({ code, report: line ? JSON.parse(line) as Report : null, out, root });
  }));
}

function mostSessionsOpen(root: string): number {
  const ledger = join(root, '.deepbuild', 'ledger.db');
  if (!existsSync(ledger)) return 0;
  const db = new DatabaseSync(ledger, { readOnly: true });
  try {
    const rows = db.prepare("SELECT kind, session_id FROM events WHERE kind IN ('session.start', 'session.end') AND session_id IS NOT NULL ORDER BY log_pos").all() as { kind: string; session_id: string }[];
    const open = new Set<string>();
    let most = 0;
    for (const r of rows) {
      if (r.kind === 'session.start') open.add(r.session_id);
      else open.delete(r.session_id);
      most = Math.max(most, open.size);
    }
    return most;
  } finally {
    db.close();
  }
}

describe(`${AC[6]} the hub holds steady over a full 8-hour soak with 30 sessions`, () => {
  it(`${AC[6]} over a full 8-hour soak with 30 sessions the hub's open files, memory and child processes stay within 10% of their level at hour one`, async () => {
    const run = await soak(DURATION_MS, SAMPLE_MS);
    try {
      if (!run.report) expect.fail(`${AC[6]} the soak printed no report: ${run.out.slice(-4000)}`);
      const r = run.report;
      for (const m of METRICS) expect(r.last[m], `${AC[6]} ${m} went from ${r.baseline[m]} at hour one to ${r.last[m]}`).toBeLessThanOrEqual(r.baseline[m] * 1.1);
      expect(r.reasons).toEqual([]);
      expect(r.verdict).toBe('PASS');
      expect(run.code).toBe(0);
      expect(mostSessionsOpen(run.root), `${AC[6]} the soak must hold 30 sessions open at once`).toBeGreaterThanOrEqual(30);
      if (DURATION_MS < FULL_MS) inconclusive(`the soak ran ${DURATION_MS} ms (DEEP_1833_SOAK_MS), shorter than the criterion's 8 hours, ${FULL_MS} ms`);
    } finally {
      rmSync(run.root, { recursive: true, force: true });
    }
  }, DURATION_MS + 600_000);

  it(`${AC[6]} (wrong program) a hub that leaks one file per session fails the soak, naming openFiles and its count`, async () => {
    const run = await soak(PLANT_MS, 2_000, 'leak-file-per-session');
    try {
      if (!run.report) expect.fail(`the planted soak printed no report: ${run.out.slice(-4000)}`);
      const r = run.report;
      expect(r.verdict).toBe('FAIL');
      expect(run.code).not.toBe(0);
      const named = r.reasons.filter((reason) => reason.includes('openFiles'));
      expect(named).toHaveLength(1);
      expect(named[0]!.match(/\d+/g) ?? []).toContain(String(r.last.openFiles));
    } finally {
      rmSync(run.root, { recursive: true, force: true });
    }
  }, PLANT_MS + 300_000);
});
