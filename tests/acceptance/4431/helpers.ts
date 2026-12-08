import { spawnSync } from 'node:child_process';
import { cpus, loadavg } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';

export const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');

export const ROWS = 1_000;
export const EVENTS = 1_000;
export const ROWS_PER_EVENT = 2;
export const BUDGET_US = 200;
export const REFERENCE_MACS = ['Mac15,7', 'Mac15,12', 'Mac17,10', 'Mac18,1'];

export const PLANT = {
  rebuildsEveryRow: 'list-rebuilds-every-row',
  rowsScanEvents: 'rows-scan-events',
} as const;

export interface EventReading {
  k: number;
  kind: string;
  row: string;
  us: number;
  rebuilt: number;
  scanned: number;
  deltas: string[];
  wrong: string | null;
}

export interface EventsReport {
  profile: 'debug' | 'release';
  plant: string | null;
  rows: number;
  first_deltas: number;
  first_rebuilt: number;
  events: EventReading[];
  differs: string[];
}

const runs = new Map<string, EventsReport>();

export function eventsReport(o: { release?: boolean; plant?: string } = {}): EventsReport {
  const key = JSON.stringify(o);
  const known = runs.get(key);
  if (known) return known;
  const args = ['test', '--locked', ...(o.release ? ['--release'] : ['--features', 'env-plants']), '-p', 'deep-app', '--test', 'acceptance_4431'];
  const env: NodeJS.ProcessEnv = { ...process.env };
  delete env['DEEP_HUB_PLANT'];
  if (o.plant) env['DEEP_HUB_PLANT'] = o.plant;
  const run = spawnSync('cargo', args, { cwd: REPO, env, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 5_400_000, killSignal: 'SIGKILL' });
  if (run.error) expect.fail(`cargo ${args.join(' ')} could not run: ${run.error.message}`);
  const errors = (run.stderr ?? '').split('\n').filter((l) => /^error|cannot find|no function|not found in|no variant|unresolved|panicked/.test(l)).slice(0, 24).join('\n');
  expect(run.status, `cargo ${args.join(' ')}${o.plant ? ` with DEEP_HUB_PLANT=${o.plant}` : ''} builds and runs the 1,000-row events report:\n${errors || (run.stderr ?? '').slice(-3000)}`).toBe(0);
  const line = run.stdout.split('\n').filter((l) => l.startsWith('{')).at(-1);
  expect(line, `the report printed one JSON line: ${run.stdout.slice(-1000)}`).toBeDefined();
  const report = JSON.parse(line!) as EventsReport;
  runs.set(key, report);
  return report;
}

export interface Judged { claim: 'PASS' | 'FAIL'; findings: string[] }

export function judgeEvents(r: EventsReport): Judged {
  const findings: string[] = [];
  const over = r.events.filter((e) => e.rebuilt > ROWS_PER_EVENT);
  if (over.length) {
    const most = over.reduce((a, b) => (b.rebuilt > a.rebuilt ? b : a));
    findings.push(`${over.length} of ${r.events.length} events rebuilt more than ${ROWS_PER_EVENT} rows; event ${most.k} (${most.kind} for ${most.row}) rebuilt ${most.rebuilt} rows`);
  }
  const wide = r.events.filter((e) => e.deltas.length > ROWS_PER_EVENT);
  if (wide.length) findings.push(`${wide.length} events patched more than ${ROWS_PER_EVENT} rows; event ${wide[0]!.k} patched ${wide[0]!.deltas.length}: ${wide[0]!.deltas.slice(0, 4).join(', ')}`);
  const scans = r.events.filter((e) => e.scanned > 0);
  if (scans.length) {
    const total = scans.reduce((s, e) => s + e.scanned, 0);
    findings.push(`${scans.length} of ${r.events.length} events scanned view.events, ${total} scans in all; event ${scans[0]!.k} (${scans[0]!.kind} for ${scans[0]!.row}) scanned it ${scans[0]!.scanned} times`);
  }
  const unnamed = r.events.filter((e) => !e.deltas.some((d) => d.endsWith(` ${e.row}`)));
  if (unnamed.length) findings.push(`${unnamed.length} events patched no delta naming the row they changed; event ${unnamed[0]!.k} (${unnamed[0]!.kind} for ${unnamed[0]!.row}) gave [${unnamed[0]!.deltas.join(', ')}]`);
  const wrong = r.events.filter((e) => e.wrong !== null);
  if (wrong.length) findings.push(`${wrong.length} events left the list showing the wrong thing; event ${wrong[0]!.k}: ${wrong[0]!.wrong}`);
  return { claim: findings.length ? 'FAIL' : 'PASS', findings };
}

export function p95(xs: number[]): number {
  const sorted = [...xs].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(0.95 * sorted.length) - 1)]!;
}

export function machineModel(): string {
  const run = spawnSync('sysctl', ['-n', 'hw.model'], { encoding: 'utf8' });
  return run.status === 0 ? run.stdout.trim() : `unknown (${process.platform})`;
}

export interface Machine { model: string; load: number; cores: number }

export function machine(): Machine {
  return { model: machineModel(), load: loadavg()[0]!, cores: cpus().length };
}

export type Verdict = { claim: 'PASS' | 'FAIL' | 'INCONCLUSIVE'; reading: string };

export function budgetVerdict(us: number[], m: Machine): Verdict {
  const p = p95(us);
  const reading = `fold + list patch p95 ${p.toFixed(1)} µs over ${us.length} events (budget ${BUDGET_US} µs) on ${m.model}, one-minute load ${m.load.toFixed(2)} on ${m.cores} cores`;
  if (!REFERENCE_MACS.includes(m.model)) return { claim: 'INCONCLUSIVE', reading: `${reading}; not a reference Mac` };
  if (p < BUDGET_US) return { claim: 'PASS', reading };
  if (m.load >= m.cores / 2) return { claim: 'INCONCLUSIVE', reading: `${reading}; the machine is loaded` };
  return { claim: 'FAIL', reading };
}
