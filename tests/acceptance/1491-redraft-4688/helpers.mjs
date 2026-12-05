import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fingerprint, idleMark, idleSince, judgeLimit, references } from '../../../scripts/benchmark.mjs';

export const REPO = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
export const SHOWN = 'ready';
export const BUILD = ['build', '--release', '--locked', '-p', 'deep-panel-host', '-p', 'deep-app', '--features', 'deep-app/panel-check', '--message-format=json'];

let built = null;

export function binaries() {
  if (built) return built;
  const run = spawnSync('cargo', BUILD, {
    cwd: REPO,
    env: { ...process.env, RUSTC_WRAPPER: '' },
    encoding: 'utf8',
    maxBuffer: 1 << 30,
    // deadline: a release build that hangs ends as BLOCKED inside the lane's 20 minutes
    timeout: 600_000,
  });
  if (run.status !== 0) throw Error(`BLOCKED: cargo ${BUILD.join(' ')} exited ${run.status ?? run.signal}: ${(run.stderr ?? '').slice(-2000)}`);
  const found = {};
  for (const line of run.stdout.split('\n')) {
    if (!line.startsWith('{')) continue;
    const message = JSON.parse(line);
    if (message.reason === 'compiler-artifact' && message.executable && message.target?.kind?.includes('bin')) found[message.target.name] = message.executable;
  }
  if (!found['deep-app'] || !found['deep-panel-host']) throw Error(`BLOCKED: cargo built no deep-app or deep-panel-host binary: ${JSON.stringify(found)}`);
  built = { app: found['deep-app'], host: found['deep-panel-host'] };
  return built;
}

const GRID_443 = `import { View, div, v_flex, h_flex, Button, signal } from "@deepbuild/panel";

const shown = signal(${JSON.stringify(SHOWN)});

export default class Grid443 extends View {
  cell(row, column) {
    const cell = div().flex().items_center().justify_center().w(90).h(16).px(6).text_sm();
    return row === 0 && column === 0 ? cell.child(shown) : cell.child(\`\${row}:\${column}\`);
  }

  render(cx) {
    const rows = [];
    for (let row = 0; row < 40; row += 1) {
      const cells = [];
      for (let column = 0; column < 5; column += 1) cells.push(this.cell(row, column));
      rows.push(h_flex().gap(4).children(cells));
    }
    return v_flex().size_full().p(12).gap(2).children(rows).child(Button.new("refresh").px(10).py(4).child("Refresh"));
  }
}
`;

const GRID_4096 = `import { View, div, v_flex, h_flex, signal } from "@deepbuild/panel";

const shown = signal(${JSON.stringify(SHOWN)});

export default class Grid4096 extends View {
  cell(row, column) {
    const cell = div().w(100).h(4).text_sm();
    return row === 0 && column === 0 ? cell.child(shown) : cell.child(\`\${row}:\${column}\`);
  }

  render(cx) {
    const rows = [];
    for (let row = 0; row < 195; row += 1) {
      const cells = [];
      for (let column = 0; column < 10; column += 1) cells.push(this.cell(row, column));
      rows.push(h_flex().children(cells));
    }
    return v_flex().size_full().children(rows);
  }
}
`;

export const PANELS = { 443: GRID_443, 4096: GRID_4096 };

function scratch(t, prefix) {
  const dir = realpathSync(mkdtempSync(join(os.tmpdir(), prefix)));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

export function writePanel(t, nodes) {
  const dir = scratch(t, `deep-1491-panel-${nodes}-`);
  writeFileSync(join(dir, 'gpui-shell.json'), JSON.stringify({ id: `dev.deepbuild.signals.grid${nodes}`, name: `Grid ${nodes}`, version: '1.0.0', entry: 'main.js' }));
  writeFileSync(join(dir, 'main.js'), PANELS[nodes]);
  return dir;
}

export function plantedHost(t, host, planted) {
  if (host.includes("'")) throw Error(`BLOCKED: the host's path ${host} can't be quoted for its wrapper`);
  const dir = scratch(t, 'deep-1491-host-');
  const wrapper = join(dir, 'deep-panel-host');
  writeFileSync(wrapper, `#!/bin/sh\nexec '${host}' "$@" --planted ${planted}\n`);
  chmodSync(wrapper, 0o755);
  return wrapper;
}

export function bench({ app, host }, panel, { writes, updates = 1, planted }) {
  const dir = realpathSync(mkdtempSync(join(os.tmpdir(), 'deep-1491-bench-')));
  const out = join(dir, 'bench.json');
  try {
    const args = ['panel-bench', '--origin', 'agent_built', '--host', host, '--panel', panel, '--runs', '1', '--updates', String(updates), '--writes', String(writes), '--out', out, ...(planted ? ['--planted', planted] : [])];
    const run = spawnSync(app, args, {
      cwd: REPO,
      encoding: 'utf8',
      // deadline: a hung app or panel host ends this run inside the lane's 20 minutes
      timeout: 300_000,
    });
    if (run.status !== 0) throw Error(`BLOCKED: deep-app panel-bench exited ${run.status ?? run.signal}: ${(run.stderr ?? '').trim() || run.error?.message || ''}`);
    return JSON.parse(readFileSync(out, 'utf8'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function p99(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  return sorted[Math.ceil((sorted.length * 99) / 100) - 1];
}

export const ms = (nanos) => nanos / 1e6;

export function timedRuns(bins, panel, options, read) {
  bench(bins, panel, options);
  const timed = { runs: [], loads: [], idle: [], reports: [] };
  for (let run = 0; run < 5; run += 1) {
    const start = os.loadavg()[0];
    const mark = idleMark();
    const report = bench(bins, panel, options);
    timed.idle.push(idleSince(mark));
    timed.loads.push({ start, end: os.loadavg()[0] });
    timed.reports.push(report);
    timed.runs.push(read(report));
  }
  return timed;
}

export function fitReference(machine) {
  return references.some((reference) => ['model', 'chip', 'memoryBytes'].every((key) => machine?.[key] === reference[key]))
    && machine?.power === 'ac' && machine?.lowPowerMode === false && machine?.thermalState === 'nominal' && Boolean(machine?.macosBuild);
}

export function judge(limit, { runs, loads, idle }) {
  const machine = fingerprint();
  const verdict = judgeLimit({ limit, runs, fingerprint: machine, loads, idle });
  return { verdict, machine, fit: fitReference(machine), idleKept: idle.every((cores) => Number.isFinite(cores) && cores >= 1000) };
}

export function boundKeys(tree) {
  const keys = [];
  const walk = (node) => {
    if (node?.kind === 'text' && node.text === SHOWN) keys.push(node.key);
    for (const child of node?.children ?? []) walk(child);
  };
  walk(tree);
  return keys;
}

export function opFindings(report, writes, key) {
  const bytes = report.writes?.opBytes ?? [];
  const findings = [];
  if (bytes.length !== writes) findings.push(`${writes} writes sent ${bytes.length} ops across the boundary, not one each`);
  bytes.forEach((sent, write) => {
    const one = Buffer.byteLength(JSON.stringify({ op: { key, prop: 'text', value: `w${write}` } }));
    if (sent !== one) findings.push(`write ${write} sent ${sent} bytes across the boundary, where one op {key, prop, value} for node ${key} is ${one} bytes (the full tree's line is ${report.treeBytes} bytes)`);
  });
  return findings;
}

export function frameFindings(report, writes) {
  const nodes = report.nodes;
  const frames = report.writes?.frames ?? [];
  const boundary = report.writes?.boundaryNs ?? [];
  const findings = [];
  if (frames.length !== writes || boundary.length !== writes) findings.push(`the record holds ${frames.length} frames and ${boundary.length} boundary times for ${writes} ops, not one of each per op`);
  frames.forEach((frame, op) => {
    const missing = ['viewsRendered', 'elementsBuilt', 'cpuNs', 'frameNs'].filter((name) => !Number.isFinite(frame?.[name]));
    if (missing.length) findings.push(`the frame after op ${op} holds no ${missing.join(', ')} in the record`);
    else if (frame.elementsBuilt >= nodes) findings.push(`the frame after op ${op} built ${frame.elementsBuilt} elements and rendered ${frame.viewsRendered} views for one changed text: it rebuilt the panel's native tree of ${nodes} nodes`);
  });
  return findings;
}

export const shown = (findings) => `${findings.length} findings: ${findings.slice(0, 3).join('; ')}`;
