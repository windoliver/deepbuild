import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ID = '#3233.640994cd';
const root = fileURLToPath(new URL('../../../', import.meta.url));
const LIMIT_MS = 1;
const NODES = 500;
const ROWS = 249;
const UPDATES = 300;
const RUNS = 5;
const BUILD = ['cargo', 'build', '--locked', '--release', '-p', 'deep-panel-host', '-p', 'deep-app', '--features', 'deep-app/panel-check'];

const cores = Math.max(os.cpus().length, os.availableParallelism());
const kernelLoad = os.loadavg;
const PLANTED_LOAD = cores * 4 + 16;
os.loadavg = () => [PLANTED_LOAD, PLANTED_LOAD, PLANTED_LOAD];
syncBuiltinESMExports();
const { fingerprint, idleMark, idleSince, judgeLimit } = await import('../../../scripts/benchmark.mjs');

const PANEL = `import { View, div, v_flex } from "@deepbuild/panel";

export default class Rows extends View {
  init(_props, cx) {
    this.handles = Array.from({ length: ${ROWS} }, () => cx.focus_handle());
  }

  render() {
    let rows = v_flex().size_full().bg("#ffffff").child(div());
    for (const [at, handle] of this.handles.entries()) {
      rows = rows.child(div().id(\`row-\${at}\`).track_focus(handle).text_color("#595959").on_click(() => {}).child(\`Row \${at}\`));
    }
    return rows;
  }
}
`;

function build() {
  const target = process.env.CARGO_TARGET_DIR ?? join(root, 'target');
  const result = spawnSync(BUILD[0], BUILD.slice(1), {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 1 << 28,
    // deadline: a cold release build of deep-app and deep-panel-host must end this file inside the lane's 20 minutes
    timeout: 840_000,
  });
  assert.equal(result.status, 0, `BLOCKED: ${BUILD.join(' ')} failed: ${result.error?.message ?? (result.stderr ?? '').slice(-2000)}`);
  const built = { app: join(target, 'release', 'deep-app'), host: join(target, 'release', 'deep-panel-host') };
  for (const path of Object.values(built)) assert.ok(existsSync(path), `BLOCKED: the build left no ${path}`);
  return built;
}

function writePanel() {
  const dir = mkdtempSync(join(os.tmpdir(), 'deep-3233r-panel-'));
  writeFileSync(join(dir, 'gpui-shell.json'), JSON.stringify({ id: 'dev.deepbuild.t3233r.rows', name: 'rows', version: '1.0.0', entry: 'main.js' }));
  writeFileSync(join(dir, 'main.js'), PANEL);
  return dir;
}

function bench(app, host, panel) {
  const scratch = mkdtempSync(join(os.tmpdir(), 'deep-3233r-out-'));
  const out = join(scratch, 'bench.json');
  try {
    const start = os.loadavg()[0];
    const mark = idleMark();
    const began = performance.now();
    const ran = spawnSync(app, ['panel-bench', '--host', host, '--panel', panel, '--origin', 'agent_built', '--runs', '1', '--updates', String(UPDATES), '--out', out], {
      encoding: 'utf8',
      // deadline: a hung app or panel host must end this file well inside the lane's 20 minutes
      timeout: 300_000,
    });
    const spanMs = performance.now() - began;
    const idle = idleSince(mark);
    const end = os.loadavg()[0];
    assert.equal(ran.status, 0, `deep-app panel-bench exited ${ran.status ?? ran.signal}: ${(ran.stderr ?? '').trim().slice(-1500) || (ran.error?.message ?? '')}`);
    return { report: JSON.parse(readFileSync(out, 'utf8')), idle, load: { start, end }, spanMs };
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

const countNodes = (node) => 1 + (Array.isArray(node?.children) ? node.children.reduce((sum, child) => sum + countNodes(child), 0) : 0);

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const half = sorted.length / 2;
  return sorted.length % 2 ? sorted[Math.floor(half)] : (sorted[half - 1] + sorted[half]) / 2;
}

function rulesMs(report) {
  const rulesNs = report?.runs?.[0]?.rulesNs;
  assert.ok(
    Array.isArray(rulesNs) && rulesNs.length === UPDATES && rulesNs.every((ns) => Number.isFinite(ns) && ns > 0),
    `deep-app panel-bench timed no rules on each of its ${UPDATES} updates: rulesNs is ${JSON.stringify(rulesNs ?? null).slice(0, 300)}`,
  );
  return median(rulesNs) / 1e6;
}

test(`${ID} the three rules add under 1 ms to the check of a 500-node update, on a reference Mac, judged on each run's idle cores`, {
  // deadline: the release build, then one warm-up and five panel-bench runs of a few seconds each
  timeout: 1_020_000,
}, (t) => {
  const { app, host } = build();
  const panel = writePanel();
  t.after(() => rmSync(panel, { recursive: true, force: true }));
  const warm = bench(app, host, panel);
  assert.equal(countNodes(warm.report.tree), NODES, `the bench panel's tree holds ${countNodes(warm.report.tree)} nodes, not ${NODES}`);
  rulesMs(warm.report);
  const runs = [], loads = [], idle = [], spans = [];
  for (let k = 0; k < RUNS; k++) {
    const run = bench(app, host, panel);
    runs.push(rulesMs(run.report));
    loads.push(run.load);
    idle.push(run.idle);
    spans.push(run.spanMs);
  }
  const machine = fingerprint();
  const verdict = judgeLimit({ limit: LIMIT_MS, runs, fingerprint: machine, loads, idle });
  const fit = judgeLimit({ limit: LIMIT_MS, runs: runs.map(() => 0), fingerprint: machine, loads: runs.map(() => ({ start: 0, end: 0 })), idle }).status === 'PASS';
  const wholeCores = idle.every((reading) => Number.isFinite(reading) && reading >= 1000);
  const said = `the rules' median time per update over ${UPDATES} updates of a ${NODES}-node tree, per run: ${runs.map((ms) => ms.toFixed(4)).join(', ')} ms against ${LIMIT_MS} ms; cores idle over each run ${idle.map((reading) => (reading === null ? 'unread' : (reading / 1000).toFixed(2))).join(', ')}; runs lasted ${spans.map((ms) => ms.toFixed(0)).join(', ')} ms; planted one-minute load ${PLANTED_LOAD} on ${cores} cores, the kernel's ${kernelLoad()[0].toFixed(2)}; ${machine.model} (${machine.chip}, macOS ${machine.macosBuild}), power ${machine.power}, Low Power Mode ${machine.lowPowerMode}, thermal ${machine.thermalState}: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`;
  t.diagnostic(said);
  if (verdict.status === 'INCONCLUSIVE' && !(fit && wholeCores)) return t.skip(`INCONCLUSIVE: ${verdict.reason}; this is not a pass`);
  assert.equal(verdict.status, 'PASS', `${ID}: ${said}`);
});
