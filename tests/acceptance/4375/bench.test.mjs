import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { judgeLimit, fingerprint, idleMark, idleSince } from '../../../scripts/benchmark.mjs';
import { COLUMNS, NODES, ROWS, gridPanel, heldArrayLine, writePanel } from './panels.mjs';
import { blocked, machine, nodeCount, peakRssBytes, percentile, runJson, runtimeBinary, scratch, signedWithoutJit, textsOf } from './runtime.mjs';

const TODAY_P95_MS = 1.93;
const TODAY_MACHINE = 'Mac17,10';
const PANEL_RSS_LIMIT = 4 * 1024 * 1024;
const RUNS = 5;
const WARMUP = 64;
const UPDATES = 200;

function bench(binary, panel, { panels = 1, updates = UPDATES } = {}) {
  const out = join(scratch('bench'), 'bench.json');
  const argv = [binary, 'bench', '--panel', panel, '--panels', String(panels), '--warmup', String(WARMUP), '--updates', String(updates), '--out', out];
  return { argv, out };
}

function benchReport(binary, panel, options) {
  const { argv, out } = bench(binary, panel, options);
  const ran = runJson(argv, out);
  assert.equal(ran.status, 0, `${argv.slice(1).join(' ')} exited ${ran.status}: ${ran.stderr.slice(-800)}`);
  assert.ok(ran.output, `bench wrote no JSON to --out: ${ran.stderr.slice(-400)}`);
  return ran.output;
}

function perPanelRss(binary, panel) {
  const one = peakRssBytes(bench(binary, panel, { panels: 1, updates: 20 }).argv);
  const nine = peakRssBytes(bench(binary, panel, { panels: 9, updates: 20 }).argv);
  return { one, nine, perPanel: (nine - one) / 8 };
}

function assertGridTree(report) {
  assert.equal(nodeCount(report.tree), NODES, `the typed tree holds ${nodeCount(report.tree)} nodes, not gpui-shell's ${NODES}`);
  assert.equal(report.nodes, NODES);
  assert.ok(Number.isSafeInteger(report.treeBytes) && report.treeBytes > 0, `treeBytes is ${report.treeBytes}`);
  const texts = new Set(textsOf(report.tree));
  for (let row = 0; row < ROWS; row += 1) for (let column = 0; column < COLUMNS; column += 1) assert.ok(texts.has(`${row}:${column}`), `cell ${row}:${column} is missing from the tree`);
  assert.ok(texts.has('Refresh'), 'the Refresh button is missing from the tree');
}

test('#4375.520d20a5 the runtime, signed with the hardened runtime and no JIT entitlement, updates the 443-node panel to a typed tree at or under 1.93 ms p95 on Mac17,10', (t) => {
  const binary = signedWithoutJit(runtimeBinary());
  const panel = writePanel(gridPanel());
  const runs = [];
  const loads = [], idle = [];
  for (let run = 0; run < RUNS; run += 1) {
    const start = machine().load, mark = idleMark();
    const report = benchReport(binary, panel);
    idle.push(idleSince(mark));
    loads.push({ start, end: machine().load });
    assertGridTree(report);
    assert.equal(report.updateNs.length, UPDATES);
    assert.ok(report.updateNs.every((ns) => Number.isFinite(ns) && ns > 0), 'an update time is zero or missing');
    runs.push(percentile(report.updateNs, 95) / 1e6);
  }
  const box = fingerprint();
  const result = judgeLimit({ limit: TODAY_P95_MS, runs, fingerprint: box, loads, idle });
  t.diagnostic(`p95 per run ${runs.map((ms) => ms.toFixed(3)).join(', ')} ms against ${TODAY_P95_MS} ms on ${box.model}, loads ${JSON.stringify(loads)} on ${machine().cores} cores: ${result.status}`);
  if (result.status === 'BLOCKED') blocked(result.reason);
  if (box.model !== TODAY_MACHINE) return t.skip(`INCONCLUSIVE: today's 1.93 ms was read on ${TODAY_MACHINE}, this is ${box.model}; this is not a pass`);
  if (result.status === 'INCONCLUSIVE') return t.skip(`INCONCLUSIVE: ${result.reason}; this is not a pass`);
  assert.equal(result.status, 'PASS', `p95 ${runs.map((ms) => ms.toFixed(3)).join(', ')} ms is over today's panel host's ${TODAY_P95_MS} ms: ${result.reason}`);
});

test('#4375.520d20a5 planted: a panel ten times the grid reads at least four times the 443-node p95, so the update time is the script\'s', () => {
  const binary = runtimeBinary();
  const small = benchReport(binary, writePanel(gridPanel()));
  const large = benchReport(binary, writePanel(gridPanel({ rows: ROWS * 10 })));
  assert.equal(nodeCount(large.tree), ROWS * 10 * (1 + COLUMNS * 2) + 3);
  const [p95Small, p95Large] = [percentile(small.updateNs, 95), percentile(large.updateNs, 95)];
  assert.ok(p95Large >= p95Small * 4, `the 4,403-node p95 ${(p95Large / 1e6).toFixed(3)} ms isn't four times the 443-node ${(p95Small / 1e6).toFixed(3)} ms`);
});

test('#4375.520d20a5 each 443-node panel adds at most 4 MB of peak RSS, nine panels against one in the same process', (t) => {
  const reading = perPanelRss(runtimeBinary(), writePanel(gridPanel()));
  t.diagnostic(`peak RSS one panel ${reading.one} B, nine panels ${reading.nine} B, ${Math.round(reading.perPanel)} B a panel`);
  assert.ok(reading.perPanel <= PANEL_RSS_LIMIT, `a panel adds ${Math.round(reading.perPanel)} bytes of peak RSS, over ${PANEL_RSS_LIMIT}`);
});

test('#4375.520d20a5 planted: a panel that holds 6 MB of numbers is refused or reads over 4 MB a panel', () => {
  const binary = runtimeBinary();
  const panel = writePanel(gridPanel({ extra: heldArrayLine }));
  const { argv, out } = bench(binary, panel, { panels: 1, updates: 20 });
  const ran = runJson(argv, out);
  if (ran.status !== 0) return;
  const reading = perPanelRss(binary, panel);
  assert.ok(reading.perPanel > PANEL_RSS_LIMIT, `a panel holding 6 MB reads ${Math.round(reading.perPanel)} bytes a panel: the reading misses the panel's memory`);
});

test('#4375.520d20a5 planted: under the same signing a program that maps a JIT page is refused, so the runtime\'s run proves none was mapped', () => {
  const dir = scratch('jit');
  const source = join(dir, 'maps-jit.c');
  writeFileSync(source, '#include <sys/mman.h>\nint main(void){void*p=mmap(0,16384,PROT_READ|PROT_WRITE|PROT_EXEC,MAP_PRIVATE|MAP_ANON|MAP_JIT,-1,0);return p==MAP_FAILED?3:0;}\n');
  const compiled = spawnSync('cc', ['-o', join(dir, 'maps-jit'), source], { encoding: 'utf8' });
  if (compiled.status !== 0) blocked(`cc failed: ${compiled.stderr}`);
  const signed = signedWithoutJit(join(dir, 'maps-jit'));
  assert.equal(spawnSync(signed).status, 3, 'a hardened program with no JIT entitlement mapped a JIT page');
});
