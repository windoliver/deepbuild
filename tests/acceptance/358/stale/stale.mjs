import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { randomInt } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { decodePng } from '../validate.mjs';

export const root = realpathSync(fileURLToPath(new URL('../../../../', import.meta.url)));
export const WINDOW = [1512, 982];
export const SCALE = 2;

const env = () => { const copy = { ...process.env }; delete copy.DISPLAY; delete copy.WAYLAND_DISPLAY; delete copy.CI; return copy; };
const release = (name) => join(process.env.CARGO_TARGET_DIR ?? join(root, 'target'), 'release', name);

let built;
export function binaries() {
  assert.equal(process.platform, 'darwin', `the headless check draws through macOS's text system; this is ${process.platform}`);
  if (built) return built;
  const result = spawnSync('cargo', ['build', '--release', '--locked', '-p', 'deep-panel-host', '-p', 'deep-app', '--features', 'deep-app/panel-check'], { cwd: root, env: env(), encoding: 'utf8', maxBuffer: 1 << 28 });
  assert.equal(result.status, 0, `BLOCKED: the build failed: ${result.error?.message ?? result.stderr.slice(-2000)}`);
  built = { app: release('deep-app'), host: release('deep-panel-host') };
  for (const path of Object.values(built)) assert.ok(existsSync(path), `BLOCKED: the build left no ${path}`);
  return built;
}

const jitter = ([r, g, b]) => [r, g, b].map((value) => Math.min(255, Math.max(0, value + randomInt(-5, 6))));
const hex = (rgb) => `#${rgb.map((value) => value.toString(16).padStart(2, '0')).join('')}`;

export function stalePanel() {
  const a = randomInt(11, 40), b = randomInt(11, 40);
  const fills = [[250, 196, 196], [196, 250, 196], [196, 204, 250], [250, 246, 184]].map(jitter);
  const area = [100 + randomInt(0, 60), 100 + randomInt(0, 60), 500, 400];
  const id = `com.example.stale358.p${randomInt(100000, 999999)}`;
  const dir = mkdtempSync(join(tmpdir(), 'deep-358-stale-'));
  writeFileSync(join(dir, 'gpui-shell.json'), JSON.stringify({ id, name: 'Stale', version: '1.0.0', entry: 'main.js' }));
  writeFileSync(join(dir, 'main.js'), `import { View, div } from "@deepbuild/panel";

const FILLS = ${JSON.stringify(fills.map(hex))};

export default class Stale extends View {
  init() { this.n = 0; }
  render() {
    this.n += 1;
    const a = ${a};
    const b = ${b};
    if (this.n === 5) throw new Error("stale358 " + (a * b * 7));
    return div().size_full().bg(FILLS[(this.n - 1) % 4]).text_color("#111111").child("update " + this.n + " of " + (a * b));
  }
}
`);
  return { id, dir, area, fills, scale: SCALE, error: `stale358 ${a * b * 7}`, text: (n) => `update ${n} of ${a * b}` };
}

export function serve({ app, host }, want, out, { planted } = {}) {
  const page = join(out, 'author-page.jsonl');
  const argv = [
    'panel-check', '--host', host, '--panel', want.dir, '--origin', 'agent_built', '--window', WINDOW.join('x'), '--scale', String(SCALE),
    '--panel-area', want.area.join(','), '--updates', '1', '--out', join(out, 'report.json'), '--author-page', page, '--serve', ...(planted ? ['--planted', planted] : []),
  ];
  const child = spawn(app, argv, { cwd: root, env: env(), stdio: ['pipe', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', (data) => { stderr += data; });
  const lines = createInterface({ input: child.stdout });
  const waiting = [], early = [];
  const exited = new Promise((resolve) => child.on('close', (status, signal) => { resolve(status ?? signal); for (const each of waiting.splice(0)) each(null); }));
  lines.on('line', (line) => {
    let value;
    try { value = JSON.parse(line); } catch { return; }
    if (waiting.length) waiting.shift()(value); else early.push(value);
  });
  const next = (ms) => new Promise((resolve) => {
    if (early.length) { resolve(early.shift()); return; }
    const deliver = (value) => { clearTimeout(timer); resolve(value); };
    // deadline: a reply that never comes turns into a null reply, not a hang
    const timer = setTimeout(() => { waiting.splice(waiting.indexOf(deliver), 1); resolve(null); }, ms);
    waiting.push(deliver);
  });
  return {
    child, next, exited, page, stderr: () => stderr,
    send: (command, ms = 60_000) => { child.stdin.write(`${JSON.stringify(command)}\n`); return next(ms); },
    finish: async () => {
      child.stdin.end();
      // deadline: a check that won't exit after its stdin closed is stopped by its own PID, so the test can't hang
      const stop = setTimeout(() => { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); }, 60_000);
      const status = await exited;
      clearTimeout(stop);
      return status;
    },
  };
}

const pngAt = (path) => (existsSync(path) ? decodePng(readFileSync(path)) : null);

export async function drive(bins, want, { planted } = {}) {
  const out = mkdtempSync(join(tmpdir(), 'deep-358-stale-out-'));
  const session = serve(bins, want, out, { planted });
  try {
    const ready = await session.next(180_000);
    const updates = [];
    for (let n = 2; n <= 4; n++) updates.push(await session.send({ cmd: 'invalidate' }));
    const paths = { fourth: join(out, 'fourth.png'), fifth: join(out, 'fifth.png'), after: join(out, 'after.png') };
    const fourth = await session.send({ cmd: 'shown', png: paths.fourth });
    const threw = await session.send({ cmd: 'invalidate' });
    const fifth = await session.send({ cmd: 'shown', png: paths.fifth });
    const pong = await session.send({ cmd: 'ping', seq: 5 });
    const after = await session.send({ cmd: 'shown', png: paths.after });
    const status = await session.finish();
    const page = existsSync(session.page) ? readFileSync(session.page, 'utf8').split('\n').filter((line) => line.trim()).map((line) => { try { return JSON.parse(line); } catch { return { unreadable: line }; } }) : [];
    const pngs = Object.fromEntries(Object.entries(paths).map(([name, path]) => [name, pngAt(path)]));
    return { ready, updates, fourth, threw, fifth, pong, after, status, page, pngs, stderr: session.stderr() };
  } finally {
    if (session.child.exitCode === null && session.child.signalCode === null) session.child.kill('SIGKILL');
  }
}
