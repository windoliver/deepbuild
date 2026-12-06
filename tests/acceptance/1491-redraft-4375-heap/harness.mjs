import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

export const root = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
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
  if (result.error || result.status !== 0) assert.fail(`BLOCKED: ${BUILD.slice(0, -1).join(' ')} failed: ${result.error?.message ?? String(result.stderr ?? '').trim().split('\n').slice(-3).join(' | ')}`);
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

export const excerpt = (value, length = 400) => String(JSON.stringify(value) ?? value).slice(0, length);

export function serveCheck(panel) {
  const app = appWithRuntime();
  const out = mkdtempSync(join(tmpdir(), 'deep-1491-out-'));
  const argv = [
    'panel-check', '--panel', panel.dir, '--origin', 'agent_built', '--window', WINDOW.join('x'),
    '--panel-area', AREA.join(','), '--updates', '1', '--out', join(out, 'report.json'), '--author-page', join(out, 'author-page.jsonl'), '--serve',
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
  return {
    stderr: () => stderr,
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

export function nodesOf(node) {
  return node && typeof node === 'object' ? [node, ...(node.children ?? []).flatMap(nodesOf)] : [];
}

export function showsText(tree, text) {
  return nodesOf(tree).some((node) => node.kind === 'text' && node.text === text);
}
