import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { chmodSync, existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

export const root = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
export const BASE = 'ebd6c3edf7369aa18b9ef4215ec4387420135ec3';
export const WINDOW = [1512, 982];
export const AREA = [40, 40, 1400, 900];
export const tag = () => randomBytes(4).toString('hex');

const env = () => { const copy = { ...process.env }; delete copy.CI; return copy; };
const release = (name) => join(process.env.CARGO_TARGET_DIR ?? join(root, 'target'), 'release', name);

export function readRecord() {
  return JSON.parse(readFileSync(join(root, 'docs/spikes/358/record.json'), 'utf8'));
}

let built;
export function binaries() {
  assert.equal(process.platform, 'darwin', `the panel host draws through macOS's text system; this is ${process.platform}`);
  if (built) return built;
  const [command, ...args] = readRecord().build;
  const result = spawnSync(command, args, { cwd: root, env: env(), encoding: 'utf8', maxBuffer: 1 << 28 });
  assert.equal(result.status, 0, `BLOCKED: ${[command, ...args].join(' ')} failed: ${result.error?.message ?? result.stderr.slice(-2000)}`);
  built = { app: release('deep-app'), host: release('deep-panel-host') };
  for (const path of Object.values(built)) assert.ok(existsSync(path), `BLOCKED: the build left no ${path}`);
  return built;
}

export function hostPlanting(host, planted) {
  const dir = mkdtempSync(join(tmpdir(), 'deep-1491-plant-'));
  const wrapper = join(dir, 'deep-panel-host');
  writeFileSync(wrapper, `#!/bin/sh\nexec ${JSON.stringify(host)} "$@" --planted ${planted}\n`);
  chmodSync(wrapper, 0o755);
  return wrapper;
}

export function writePanel(name, source) {
  const id = `dev.deepbuild.t1491.${name}.${tag()}`;
  const dir = mkdtempSync(join(tmpdir(), 'deep-1491-'));
  writeFileSync(join(dir, 'gpui-shell.json'), JSON.stringify({ id, name, version: '1.0.0', entry: 'main.js' }));
  writeFileSync(join(dir, 'main.js'), source);
  return { id, dir };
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
  const port = readFileSync(join(root, 'tests/acceptance/1491/fixtures/grid443/main.js'), 'utf8');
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

const isReply = (line) => !('op' in line) && !('frame' in line) && !('move' in line) && !('released' in line);

export async function startHost(host, panel, planted) {
  const child = spawn(host, ['serve', '--panel', panel.dir, ...(planted ? ['--planted', planted] : [])], { cwd: root, env: env(), stdio: ['pipe', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', (data) => { stderr += data; });
  const lines = [];
  const watchers = [];
  let closed = false;
  createInterface({ input: child.stdout }).on('line', (text) => {
    try { lines.push({ text, line: JSON.parse(text) }); } catch { lines.push({ text, line: { unreadable: text } }); }
    for (const watcher of watchers.splice(0)) watcher();
  });
  child.on('close', () => { closed = true; for (const watcher of watchers.splice(0)) watcher(); });
  const waitFrom = (from, ms) => new Promise((resolve, reject) => {
    const look = () => {
      const at = lines.findIndex((entry, index) => index >= from && isReply(entry.line));
      if (at >= 0) { clearTimeout(timer); resolve({ reply: lines[at].line, between: lines.slice(from, at) }); return; }
      if (closed) { clearTimeout(timer); reject(Error(`the panel host exited: ${stderr.trim().slice(-1500)}`)); return; }
      watchers.push(look);
    };
    // deadline: a host that never answers ends the test instead of hanging it
    const timer = setTimeout(() => reject(Error(`the panel host said nothing in ${ms} ms: ${stderr.trim().slice(-800)}`)), ms);
    look();
  });
  const session = {
    child, lines, stderr: () => stderr,
    send: (command, ms = 60_000) => {
      const from = lines.length;
      child.stdin.write(`${JSON.stringify(command)}\n`);
      return waitFrom(from, ms);
    },
    stop: () => { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); },
  };
  try {
    await waitFrom(0, 180_000);
  } catch (error) {
    session.stop();
    throw error;
  }
  return session;
}

export function serveCheck({ app, host }, panel, { planted } = {}) {
  const out = mkdtempSync(join(tmpdir(), 'deep-1491-out-'));
  const page = join(out, 'author-page.jsonl');
  const argv = [
    'panel-check', '--host', host, '--panel', panel.dir, '--origin', 'agent_built', '--window', WINDOW.join('x'),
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
    if (waiting.length) waiting.shift()(value); else early.push(value);
  });
  const next = (ms) => new Promise((resolve) => {
    if (early.length) { resolve(early.shift()); return; }
    if (child.exitCode !== null || child.signalCode !== null) { resolve(null); return; }
    const deliver = (value) => { clearTimeout(timer); resolve(value); };
    // deadline: a reply that never comes turns into a null reply, not a hang
    const timer = setTimeout(() => { waiting.splice(waiting.indexOf(deliver), 1); resolve(null); }, ms);
    waiting.push(deliver);
  });
  const pageLines = () => (existsSync(page) ? readFileSync(page, 'utf8').split('\n').filter((line) => line.trim()).map((line) => { try { return JSON.parse(line); } catch { return { unreadable: line }; } }) : []);
  return {
    child, next, exited, pageLines, stderr: () => stderr,
    ready: async () => {
      const ready = await next(180_000);
      assert.ok(ready?.ready, `deep-app panel-check --serve never said ready: ${stderr.trim().slice(-1500)}`);
      return ready;
    },
    send: (command, ms = 60_000) => { child.stdin.write(`${JSON.stringify(command)}\n`); return next(ms); },
    finish: async () => {
      child.stdin.end();
      // deadline: a check that won't exit after its stdin closed is stopped by its own PID, so the test can't hang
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

export function countNodes(node) {
  return nodesOf(node).length;
}

export function textNode(tree, predicate) {
  return nodesOf(tree).find((node) => node.kind === 'text' && predicate(node.text ?? ''));
}

export function firstDifferingKey(applied, full) {
  const walk = (a, b, key) => {
    const here = b?.key ?? a?.key ?? key;
    if (!a || !b || a.kind !== b.kind || a.text !== b.text || a.key !== b.key || (a.children ?? []).length !== (b.children ?? []).length) return here ?? '(unkeyed root)';
    for (let index = 0; index < a.children.length; index += 1) {
      const found = walk(a.children[index], b.children[index], here);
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

export function runBench({ app, host }, panel, { writes, planted } = {}) {
  const scratch = mkdtempSync(join(tmpdir(), 'deep-1491-bench-'));
  const out = join(scratch, 'bench.json');
  try {
    const argv = readRecord().bench.map((part) => (part === '{app}' ? app : part === '{host}' ? host : part));
    const result = spawnSync(argv[0], [
      ...argv.slice(1), '--origin', 'agent_built', '--host', host, '--panel', panel.dir, '--runs', '1', '--updates', '1',
      '--writes', String(writes), '--out', out, ...(planted ? ['--planted', planted] : []),
    ], {
      cwd: root, env: env(), encoding: 'utf8',
      // deadline: a hung app or host must end this file well inside the lane's time
      timeout: 600_000,
    });
    assert.equal(result.status, 0, `deep-app panel-bench --writes exited ${result.status ?? result.signal}: ${(result.stderr ?? '').trim().slice(-1500) || (result.error?.message ?? '')}`);
    return JSON.parse(readFileSync(out, 'utf8'));
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

export function fiveRuns(take) {
  const runs = [], loads = [];
  for (let run = 0; run < 5; run += 1) {
    const start = loadavg()[0];
    runs.push(take());
    loads.push({ start, end: loadavg()[0] });
  }
  return { runs, loads };
}
