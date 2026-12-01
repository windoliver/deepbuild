import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('../../../', import.meta.url));
export const BUDGET_MS = 4;
export const ROWS = 40;
export const COLUMNS = 5;
export const NODES = 443;
export const RUNS = 5;
export const UPDATES = 200;

export function readRecord() {
  return JSON.parse(readFileSync(join(root, 'docs/spikes/358/record.json'), 'utf8'));
}

export function readDecisionRow() {
  const text = readFileSync(join(root, 'docs/technical-design.md'), 'utf8');
  const line = text.split('\n').find((row) => /^\|\s*Where agent-built panels run\s*\|/.test(row));
  if (!line) return null;
  const cells = line.split('|').slice(1, -1).map((cell) => cell.trim());
  return { decision: cells[1] ?? '', revisit: cells[2] ?? '' };
}

export function p99(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  return sorted[Math.ceil((sorted.length * 99) / 100) - 1];
}

export function median(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  const half = sorted.length / 2;
  return sorted.length % 2 ? sorted[Math.floor(half)] : (sorted[half - 1] + sorted[half]) / 2;
}

export const nanosToMs = (nanos) => nanos / 1e6;

export function countNodes(node) {
  return 1 + (node?.children ?? []).reduce((sum, child) => sum + countNodes(child), 0);
}

export function shapeOf(node) {
  return {
    kind: node?.kind,
    ...(node?.text !== undefined ? { text: node.text } : {}),
    children: (node?.children ?? []).map(shapeOf),
  };
}

export function gpuiShellBenchmarkTree() {
  const text = (value) => ({ kind: 'text', text: value, children: [] });
  const rows = Array.from({ length: ROWS }, (_, row) => ({
    kind: 'h_flex',
    children: Array.from({ length: COLUMNS }, (_, column) => ({ kind: 'div', children: [text(`${row}:${column}`)] })),
  }));
  return { kind: 'v_flex', children: [...rows, { kind: 'Button', children: [text('Refresh')] }] };
}

export function judgeRuns(runsMs, limit = BUDGET_MS) {
  const margin = Math.max(0.05, (Math.max(...runsMs) - Math.min(...runsMs)) / limit);
  if (runsMs.every((run) => run <= limit)) return 'PASS';
  if (runsMs.every((run) => run > limit * (1 + margin))) return 'FAIL';
  return 'INCONCLUSIVE';
}

export function verdictOfDecision(decision) {
  const keeps = /panel host stays|keeps? the panel host|the panel host is kept/i.test(decision);
  const misses = /(?:doesn't|does not|don't|do not) fit|misses|over the 4 ms|exceeds the 4 ms/i.test(decision);
  if (keeps && !misses) return 'fits';
  if (misses && !keeps) return 'misses';
  return 'silent';
}

export function statedWorstP99Ms(decision) {
  const found = decision.match(/(\d+(?:\.\d+)?)\s*ms (?:at )?(?:worst |the worst )?P99/i);
  return found ? Number(found[1]) : null;
}

export function statedMedianMs(decision) {
  const found = decision.match(/median (?:near |of |about )?(\d+(?:\.\d+)?)\s*ms/i);
  return found ? Number(found[1]) : null;
}

export function gridPanelSource() {
  return `import { View, div, v_flex, h_flex, Button } from "@deepbuild/panel";

export default class Grid extends View {
  init() {
    this.rows = ${ROWS};
    this.columns = ${COLUMNS};
  }

  cell(row, column) {
    return div()
      .flex()
      .items_center()
      .justify_center()
      .w(90)
      .h(24)
      .px(6)
      .rounded(4)
      .bg(\`#f8f8f8\`)
      .text_color(\`#111111\`)
      .text_sm()
      .child(\`\${row}:\${column}\`);
  }

  row(row) {
    const cells = [];
    for (let column = 0; column < this.columns; column += 1) {
      cells.push(this.cell(row, column));
    }
    return h_flex().gap(6).py(2).children(cells);
  }

  render(cx) {
    const rows = [];
    for (let row = 0; row < this.rows; row += 1) {
      rows.push(this.row(row));
    }
    return v_flex()
      .size_full()
      .p(12)
      .gap(4)
      .bg(\`#ffffff\`)
      .children(rows)
      .child(Button.new("refresh").px(10).py(4).rounded(6).bg(\`#2563eb\`).child("Refresh"));
  }
}
`;
}

export function onePanelSource(spinMs) {
  return `import { View, div } from "@deepbuild/panel";

export default class One extends View {
  render(cx) {
    const until = Date.now() + ${spinMs};
    while (Date.now() < until) {}
    return div().child("one");
  }
}
`;
}

export function writePanel(name, source) {
  const dir = mkdtempSync(join(tmpdir(), 'deep-358-b02d-'));
  writeFileSync(join(dir, 'gpui-shell.json'), JSON.stringify({ id: `dev.deepbuild.bench.${name}`, name, version: '1.0.0', entry: 'main.js' }));
  writeFileSync(join(dir, 'main.js'), source);
  return dir;
}

export function binaries() {
  const record = readRecord();
  const target = process.env.CARGO_TARGET_DIR ?? join(root, 'target');
  const app = join(target, 'release', record.app.bin);
  const host = join(target, 'release', record.host.bin);
  const missing = [app, host].filter((path) => !existsSync(path));
  if (missing.length) {
    throw Error(`BLOCKED: ${missing.map((path) => path.replace(root, '')).join(' and ')} missing; build them with ${record.build.join(' ')}`);
  }
  return { app, host, bench: record.bench };
}

export function runBench(panel, { runs = RUNS, updates = UPDATES } = {}) {
  const { app, host, bench } = binaries();
  const scratch = mkdtempSync(join(tmpdir(), 'deep-358-b02d-out-'));
  const out = join(scratch, 'bench.json');
  try {
    const argv = bench.map((part) => (part === '{app}' ? app : part === '{host}' ? host : part));
    const result = spawnSync(argv[0], [...argv.slice(1), '--origin', 'agent_built', '--host', host, '--panel', panel, '--runs', String(runs), '--updates', String(updates), '--out', out], {
      encoding: 'utf8',
      // deadline: a hung app or host must end this file well inside the lane's 20 minutes
      timeout: 300_000,
    });
    if (result.status !== 0) {
      throw Error(`panel-bench exited ${result.status ?? result.signal}: ${(result.stderr ?? '').trim() || (result.error?.message ?? '')}`);
    }
    return JSON.parse(readFileSync(out, 'utf8'));
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

export function removePanel(dir) {
  rmSync(dir, { recursive: true, force: true });
}
