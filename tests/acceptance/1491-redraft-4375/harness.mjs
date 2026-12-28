import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { idleMark, idleSince } from '../../../scripts/benchmark.mjs';

export const root = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
export const here = realpathSync(fileURLToPath(new URL('./', import.meta.url)));
export const BASE = 'ebd6c3edf7369aa18b9ef4215ec4387420135ec3';
export const FULL_TREE_P99_MS = 2.103708;
export const WINDOW = [1512, 982];
export const AREA = [40, 40, 1400, 900];
export const tag = () => randomBytes(4).toString('hex');

const env = () => { const copy = { ...process.env }; delete copy.CI; return copy; };
const BUILD = ['cargo', 'build', '--release', '--locked', '-p', 'deep-panel-runtime', '-p', 'deep-app', '--features', 'deep-app/panel-check', '--message-format=json'];

let built;
export function appWithRuntime() {
  assert.equal(process.platform, 'darwin', `the app lays panels out through macOS's text system; this is ${process.platform}`);
  if (built) return built;
  const result = spawnSync(BUILD[0], BUILD.slice(1), { cwd: root, env: env(), encoding: 'utf8', maxBuffer: 1 << 30 });
  if (result.error || result.status !== 0) assert.fail(`BLOCKED: ${BUILD.slice(0, -1).join(' ')} failed: ${result.error?.message ?? result.stderr.trim().split('\n').slice(-3).join(' | ')}`);
  const artifact = result.stdout.split('\n').filter((line) => line.startsWith('{')).map((line) => JSON.parse(line))
    .find((message) => message.reason === 'compiler-artifact' && message.target?.name === 'deep-app' && message.executable);
  if (!artifact) assert.fail('BLOCKED: cargo built no deep-app executable');
  built = artifact.executable;
  return built;
}

export function childPids(pid) {
  return spawnSync('pgrep', ['-P', String(pid)], { encoding: 'utf8' }).stdout.split('\n').filter(Boolean).map(Number);
}

export function writePanel(name, source) {
  const dir = mkdtempSync(join(tmpdir(), `deep-1491-${name}-`));
  writeFileSync(join(dir, 'main.js'), source);
  return { id: dir, dir };
}

export const removePanel = (panel) => rmSync(panel.dir, { recursive: true, force: true });

export function nodesOfGrid(cells, columns) {
  return 3 + Math.ceil(cells / columns) + 2 * cells;
}

export function boundGridSource({ cells, columns, bound }) {
  return `import { View, div, v_flex, h_flex, Button, signal } from "@deepbuild/panel";

export default class Grid extends View {
  init() {
    this.cells = ${cells};
    this.columns = ${columns};
    this.bound = ${JSON.stringify(bound)}.map((initial) => signal(initial));
  }

  cell(index) {
    const row = Math.floor(index / this.columns);
    const column = index % this.columns;
    const text = index < this.bound.length ? this.bound[index] : \`\${row}:\${column}\`;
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
      .child(text);
  }

  row(row) {
    const cells = [];
    for (let index = row * this.columns; index < Math.min(this.cells, (row + 1) * this.columns); index += 1) {
      cells.push(this.cell(index));
    }
    return h_flex().gap(6).py(2).children(cells);
  }

  render(cx) {
    const rows = [];
    for (let row = 0; row * this.columns < this.cells; row += 1) {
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

export function grid443(bound = [`b-${tag()}`]) {
  const port = readFileSync(join(here, 'fixtures/grid443/main.js'), 'utf8');
  assert.ok(port.includes('["bound"].map('), 'fixtures/grid443/main.js no longer binds the one text it names "bound"');
  return { ...writePanel('grid443', port.replace('["bound"].map(', `${JSON.stringify(bound)}.map(`)), bound, nodes: nodesOfGrid(200, 5) };
}

export function grid4096(bound = [`b-${tag()}`]) {
  return { ...writePanel('grid4096', boundGridSource({ cells: 1949, columns: 10, bound })), bound, nodes: nodesOfGrid(1949, 10) };
}

export function valueReadSource(prefix, initial) {
  return `import { View, div, v_flex, signal } from "@deepbuild/panel";

export default class Reads extends View {
  init() {
    this.count = signal(${JSON.stringify(initial)});
  }

  render(cx) {
    return v_flex().size_full().p(12).child(div().child(${JSON.stringify(prefix)} + this.count.value)).child(div().child("steady"));
  }
}
`;
}

export function heapSource(mebibytes, initial) {
  return `import { View, div, signal } from "@deepbuild/panel";

export default class Heavy extends View {
  init() {
    this.label = signal(${JSON.stringify(initial)});
  }

  render(cx) {
    const held = [];
    for (let chunk = 0; chunk < ${mebibytes / 8}; chunk += 1) held.push(String.fromCharCode(97 + (chunk % 26)).repeat(8 << 20));
    return div().size_full().child(this.label).child("held " + held.length);
  }
}
`;
}

export function serveCheck(panel, { planted } = {}) {
  const app = appWithRuntime();
  const out = mkdtempSync(join(tmpdir(), 'deep-1491-out-'));
  const page = join(out, 'author-page.jsonl');
  const argv = [
    'panel-check', '--panel', panel.dir, '--origin', 'agent_built', '--window', WINDOW.join('x'),
    '--panel-area', AREA.join(','), '--updates', '1', '--out', join(out, 'report.json'), '--author-page', page, '--serve',
    ...(planted ? ['--planted', planted] : []),
  ];
  const child = spawn(app, argv, { cwd: root, env: env(), stdio: ['pipe', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', (data) => { stderr += data; });
  const waiting = [], early = [];
  const exited = new Promise((resolve) => child.on('close', (status, signal) => { resolve(status ?? signal); for (const each of waiting.splice(0)) each(null); }));
  createInterface({ input: child.stdout }).on('line', (text) => {
    let value;
    try { value = JSON.parse(text); } catch { return; }
    if (value && typeof value === 'object' && 'frame' in value) return;
    if (waiting.length) waiting.shift()(value); else early.push(value);
  });
  const next = (ms) => new Promise((resolve) => {
    if (early.length) { resolve(early.shift()); return; }
    if (child.exitCode !== null || child.signalCode !== null) { resolve(null); return; }
    const deliver = (value) => { clearTimeout(timer); resolve(value); };
    const timer = setTimeout(() => { waiting.splice(waiting.indexOf(deliver), 1); resolve(null); }, ms);
    waiting.push(deliver);
  });
  const pageLines = () => (existsSync(page) ? readFileSync(page, 'utf8').split('\n').filter((line) => line.trim()).map((line) => { try { return JSON.parse(line); } catch { return { unreadable: line }; } }) : []);
  return {
    child, next, exited, pageLines, stderr: () => stderr,
    ready: async () => {
      const ready = await next(180_000);
      assert.ok(ready?.ready, `deep-app panel-check --serve never said ready: ${stderr.trim().slice(-1500)}`);
      assert.equal(ready.hostPid ?? null, null, `a second process ${ready.hostPid} runs the panel`);
      assert.deepEqual(childPids(child.pid), [], 'the app started a second process for the panel');
      return ready;
    },
    send: (command, ms = 60_000) => { child.stdin.write(`${JSON.stringify(command)}\n`); return next(ms); },
    finish: async () => {
      child.stdin.end();
      const stop = setTimeout(() => { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); }, 60_000);
      const status = await exited;
      clearTimeout(stop);
      rmSync(out, { recursive: true, force: true });
      return status;
    },
  };
}

export function withoutBounds(node) {
  if (!node || typeof node !== 'object') return node;
  const { bounds, children, ...rest } = node;
  return { ...rest, children: (children ?? []).map(withoutBounds) };
}

export function nodesOf(node) {
  return node ? [node, ...(node.children ?? []).flatMap(nodesOf)] : [];
}

export function textNode(tree, predicate) {
  return nodesOf(tree).find((node) => node.kind === 'text' && predicate(node.text ?? ''));
}

export function firstDifferingKey(applied, full) {
  const walk = (a, b, key) => {
    const at = b?.key ?? a?.key ?? key;
    if (!a || !b || a.kind !== b.kind || a.text !== b.text || a.key !== b.key || (a.children ?? []).length !== (b.children ?? []).length) return at ?? '(unkeyed root)';
    for (let index = 0; index < a.children.length; index += 1) {
      const found = walk(a.children[index], b.children[index], at);
      if (found) return found;
    }
    return null;
  };
  return walk(applied, full, null);
}

export function p99(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  return sorted[Math.ceil((sorted.length * 99) / 100) - 1];
}

export function runBench(panel, { writes, planted } = {}) {
  const app = appWithRuntime();
  const scratch = mkdtempSync(join(tmpdir(), 'deep-1491-bench-'));
  const out = join(scratch, 'bench.json');
  try {
    const result = spawnSync(app, [
      'panel-bench', '--origin', 'agent_built', '--panel', panel.dir, '--runs', '1', '--updates', '1',
      '--writes', String(writes), '--out', out, ...(planted ? ['--planted', planted] : []),
    ], { cwd: root, env: env(), encoding: 'utf8', timeout: 600_000 });
    assert.equal(result.status, 0, `deep-app panel-bench --writes exited ${result.status ?? result.signal}: ${(result.stderr ?? '').trim().slice(-1500) || (result.error?.message ?? '')}`);
    return JSON.parse(readFileSync(out, 'utf8'));
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

export function fiveRuns(take) {
  const runs = [], loads = [], idle = [];
  for (let run = 0; run < 5; run += 1) {
    const start = loadavg()[0], mark = idleMark();
    runs.push(take());
    idle.push(idleSince(mark));
    loads.push({ start, end: loadavg()[0] });
  }
  return { runs, loads, idle };
}
