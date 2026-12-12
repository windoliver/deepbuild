import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
const fixture = fileURLToPath(new URL('./fixtures/grid443/', import.meta.url));
const ID = '#358.b02d1647';
const BUDGET_MS = 4;
const NODES = 443;
const UPDATES = 200;

const plantedLoad = os.cpus().length + 1;
os.loadavg = () => [plantedLoad, plantedLoad, plantedLoad];
syncBuiltinESMExports();

const { fingerprint, idleMark, idleSince, judgeLimit, references } = await import(join(root, 'scripts/benchmark.mjs'));

function decisionRow() {
  const rows = readFileSync(join(root, 'docs/technical-design.md'), 'utf8').split('\n').filter((line) => line.startsWith('| Where agent-built panels run |'));
  assert.equal(rows.length, 1, `docs/technical-design.md's Decisions should hold one row "Where agent-built panels run", found ${rows.length}`);
  return rows[0];
}

function build() {
  const args = ['build', '--release', '--locked', '-p', 'deep-panel-host', '-p', 'deep-app', '--features', 'deep-app/panel-check'];
  // deadline: a cold release build of deep-app and deep-panel-host, inside the lane's cap
  const result = spawnSync('cargo', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28, timeout: 900_000 });
  if (result.status !== 0) throw Error(`BLOCKED: cargo ${args.join(' ')} failed: ${result.error?.message ?? (result.stderr ?? '').slice(-2000)}`);
  const target = join(process.env.CARGO_TARGET_DIR ?? join(root, 'target'), 'release');
  const bins = { app: join(target, 'deep-app'), host: join(target, 'deep-panel-host') };
  for (const path of Object.values(bins)) if (!existsSync(path)) throw Error(`BLOCKED: the build left no ${path}`);
  return bins;
}

const nodesOf = (tree) => 1 + (tree?.children ?? []).reduce((sum, child) => sum + nodesOf(child), 0);

function p99Ms(totalNs) {
  const sorted = [...totalNs].sort((a, b) => a - b);
  return sorted[Math.ceil(0.99 * sorted.length) - 1] / 1e6;
}

function bench(bins, scratch, k) {
  const panel = join(scratch, `panel-${k}`);
  cpSync(fixture, panel, { recursive: true });
  const out = join(scratch, `bench-${k}.json`);
  const args = ['panel-bench', '--host', bins.host, '--panel', panel, '--origin', 'agent_built', '--runs', '1', '--updates', String(UPDATES), '--out', out];
  const loadStart = os.loadavg()[0];
  const mark = idleMark();
  // deadline: one fresh host's warm-up and 200 updates take about a second; a minute means it hung
  const result = spawnSync(bins.app, args, { cwd: root, encoding: 'utf8', timeout: 60_000 });
  const idle = idleSince(mark);
  const loadEnd = os.loadavg()[0];
  if (result.status !== 0 || !existsSync(out)) throw Error(`BLOCKED: deep-app ${args.join(' ')} exited ${result.status ?? result.signal}: ${result.error?.message ?? (result.stderr ?? '').slice(-1500)}`);
  const report = JSON.parse(readFileSync(out, 'utf8'));
  const [run] = report.runs ?? [];
  assert.ok(Array.isArray(run?.totalNs) && run.totalNs.length === UPDATES, `panel-bench run ${k} timed ${run?.totalNs?.length} updates, not ${UPDATES}`);
  assert.equal(report.jit?.nativeEnabled, false, `the panel host of run ${k} had its JIT on: ${JSON.stringify(report.jit)}`);
  assert.equal(report.jit?.nativeEntries, 0, `the panel host of run ${k} entered native code: ${JSON.stringify(report.jit)}`);
  assert.notEqual(report.hostPid, report.appPid, `run ${k}'s panel ran in the app's own process ${report.appPid}`);
  assert.equal(nodesOf(report.tree), NODES, `run ${k}'s tree has ${nodesOf(report.tree)} nodes, not the benchmark's ${NODES}`);
  return { ms: p99Ms(run.totalNs), idle, load: { start: loadStart, end: loadEnd } };
}

const fitReference = (machine) => references.some((mac) => ['model', 'chip', 'memoryBytes'].every((key) => machine?.[key] === mac[key]))
  && machine.power === 'ac' && machine.lowPowerMode === false && machine.thermalState === 'nominal' && Boolean(machine.macosBuild);

// deadline: the release build plus six panel-bench runs, inside the lane's 20-minute cap
test(`${ID} the decision records the panel host's 443-node element-tree cost with the JIT off against the 4 ms per-update budget, and the host holds it`, { timeout: 1_140_000 }, (t) => {
  const row = decisionRow();
  assert.match(row, /443-node/, `the decision names no 443-node benchmark: ${row}`);
  assert.match(row, /gpui-shell/, `the decision doesn't name gpui-shell's benchmark: ${row}`);
  assert.match(row, /JIT off/, `the decision doesn't say the cost was taken with the JIT off: ${row}`);
  assert.match(row, /4 ms budget/, `the decision doesn't hold the cost against the 4 ms budget: ${row}`);
  const recorded = row.match(/(\d+(?:\.\d+)?) ms at worst P99/);
  assert.ok(recorded, `the decision records no cost "<n> ms at worst P99": ${row}`);
  assert.ok(Number(recorded[1]) <= BUDGET_MS, `the decision records ${recorded[1]} ms, over the ${BUDGET_MS} ms budget, yet keeps the panel host`);

  if (process.platform !== 'darwin') {
    t.skip(`INCONCLUSIVE: the panel host draws through macOS; this is ${process.platform}, no reference Mac`);
    return;
  }
  const bins = build();
  const scratch = mkdtempSync(join(os.tmpdir(), 'deep-358-cost-'));
  try {
    bench(bins, scratch, 0);
    const runs = [1, 2, 3, 4, 5].map((k) => bench(bins, scratch, k));
    const machine = fingerprint();
    const readings = runs.map(({ ms }) => ms);
    const idle = runs.map((run) => run.idle);
    const verdict = judgeLimit({ limit: BUDGET_MS, runs: readings, fingerprint: machine, loads: runs.map(({ load }) => load), idle });
    const shown = `worst P99 per run ${readings.map((ms) => ms.toFixed(3)).join(', ')} ms; idle ${JSON.stringify(idle)}; planted load ${plantedLoad}; ${verdict.reason ?? ''}`;
    if (verdict.status === 'BLOCKED') throw Error(`BLOCKED: ${verdict.reason}`);
    if (verdict.status === 'INCONCLUSIVE') {
      const fit = fitReference(machine) && idle.every((cores) => Number.isFinite(cores) && cores >= 1000);
      if (!fit) {
        t.skip(`INCONCLUSIVE: ${shown}`);
        return;
      }
    }
    assert.equal(verdict.status, 'PASS', `the 443-node update with the JIT off reads ${verdict.status} against the ${BUDGET_MS} ms budget on a fit reference Mac with every run's idle at a core or more: ${shown}`);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
});
