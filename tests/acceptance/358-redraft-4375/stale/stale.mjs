import { randomInt } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { decodePng } from '../judge.mjs';
import { WINDOW, appWithRuntime, checkArgv, childPids, serve } from '../runtime.mjs';

const jitter = ([r, g, b]) => [r, g, b].map((value) => Math.min(255, Math.max(0, value + randomInt(-5, 6))));
const hex = (rgb) => `#${rgb.map((value) => value.toString(16).padStart(2, '0')).join('')}`;

export function stalePanel() {
  const a = randomInt(11, 40), b = randomInt(11, 40);
  const fills = [[250, 196, 196], [196, 250, 196], [196, 204, 250], [250, 246, 184]].map(jitter);
  const area = [100 + randomInt(0, 60), 100 + randomInt(0, 60), 500, 400];
  const id = `com.example.stale358.p${randomInt(100000, 999999)}`;
  const dir = mkdtempSync(join(tmpdir(), 'deep-358r-stale-'));
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ id, name: 'Stale', version: '1.0.0', entry: 'main.js' }));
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
  return { id, dir, area, fills, scale: WINDOW.scale, error: `stale358 ${a * b * 7}`, text: (n) => `update ${n} of ${a * b}` };
}

const pngAt = (path) => (existsSync(path) ? decodePng(readFileSync(path)) : null);

export async function drive(want, { planted } = {}) {
  const out = mkdtempSync(join(tmpdir(), 'deep-358r-stale-out-'));
  const page = join(out, 'author-page.jsonl');
  const extra = ['--author-page', page, ...(planted ? ['--planted', planted] : [])];
  const session = serve(checkArgv(appWithRuntime(), want.dir, { area: want.area, updates: 1, out: join(out, 'report.json'), extra }));
  try {
    const ready = await session.next(180_000);
    const children = childPids(session.child.pid);
    const updates = [];
    for (let n = 2; n <= 4; n++) updates.push(await session.send({ cmd: 'invalidate' }));
    const paths = { fourth: join(out, 'fourth.png'), fifth: join(out, 'fifth.png'), after: join(out, 'after.png') };
    const fourth = await session.send({ cmd: 'shown', png: paths.fourth });
    const threw = await session.send({ cmd: 'invalidate' });
    const fifth = await session.send({ cmd: 'shown', png: paths.fifth });
    const pong = await session.send({ cmd: 'ping', seq: 5 });
    const after = await session.send({ cmd: 'shown', png: paths.after });
    const status = await session.finish();
    const lines = existsSync(page) ? readFileSync(page, 'utf8').split('\n').filter((line) => line.trim()).map((line) => { try { return JSON.parse(line); } catch { return { unreadable: line }; } }) : [];
    const pngs = Object.fromEntries(Object.entries(paths).map(([name, path]) => [name, pngAt(path)]));
    return { ready, children, updates, fourth, threw, fifth, pong, after, status, page: lines, pngs, stderr: session.stderr() };
  } finally {
    await session.close();
  }
}
