import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { expect } from 'vitest';
import { CLI, NODE, REPO, World, childEnv, evidenceRoot, makeHome, own, readEvidence, t26, t393, type JsonObject, type Line } from '../806/helpers.ts';

export { cleanup } from '../806/helpers.ts';
export { REPO };

for (const name of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR', 'GIT_OBJECT_DIRECTORY']) delete process.env[name];

export const AC1 = 'AC1 #1553.632f0758';
export const AC2 = 'AC2 #1553.0b9838ca';
export const AC3 = 'AC3 #1553.530d8319';
export const AC4 = 'AC4 #1553.75718912';

export const MINUTE = 60_000;
export const PANEL: [number, number] = [400, 300];
export const LINE_X = 200;
export const MOVE_BOUND_MS = 500;
export const PLANT_KEEPS_OLD = 'keeps_old_picture';
export const PLANT_RASTERIZES_EACH_DRAWN = 'deep-show-rasterizes-each-drawn';

export const sizeAt = (scale: number): [number, number] => [PANEL[0] * scale, PANEL[1] * scale];

export function lineBoard(): JsonObject {
  return t393.board('One-point line', PANEL, [t393.rect('line', 'One-point line', [LINE_X, 20, 1, PANEL[1] - 40], 'a1', 'text')]);
}

export interface Started { hub: t26.Hub; doc: string; home: string; tmp: string; log: string }

export async function hubWithPanel(plant?: string): Promise<Started> {
  const { tmp, home } = makeHome();
  const doc = t26.ulid();
  new World(join(tmp, 'world.json'), { panels: { main: { rect: [0, 0, ...PANEL] } }, docs: { [doc]: { panel: 'main' } } });
  const log = join(tmp, 'rasterized.jsonl');
  const confirm = join(dirname(home), 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  const env = childEnv(home, { DEEP_HUB_TEST_CONFIRM: confirm, DEEP_HUB_TEST_SHOW: join(tmp, 'world.json'), DEEP_HUB_PLANT: plant, DEEP_SHOW_RASTER_LOG: log });
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  own(child.pid);
  let out = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (out += d));
  const ready = await new Promise<boolean>((resolve) => {
    const timer = setTimeout(() => resolve(false), 2 * MINUTE);
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      out += d;
      if (!out.includes('\n')) return;
      clearTimeout(timer);
      try { resolve((JSON.parse(out.split('\n')[0]!) as Line).ready === true); } catch { resolve(false); }
    });
    child.on('exit', () => { clearTimeout(timer); resolve(false); });
  });
  if (!ready) throw Error(`BLOCKED: the hub didn't start${plant ? ` with DEEP_HUB_PLANT=${plant}` : ''}: ${out.slice(0, 2000)}`);
  const hub = { pid: child.pid!, home, socket: join(t26.rootOf(home), 'hub.sock'), child, output: () => out };
  return { hub, doc, home, tmp, log };
}

export async function showOnPanel(s: Started, document: JsonObject): Promise<number> {
  const cli = await t26.control(s.hub);
  try {
    const reply = await cli.call('canvas.show', { doc: s.doc, document: JSON.stringify(document), include: ['issues'] }, 2 * MINUTE);
    expect(reply.result?.outcome, `BLOCKED: the document is presented: ${JSON.stringify(reply.error ?? reply.result).slice(0, 600)}`).toBe('presented');
    return Number(reply.result.rev);
  } finally {
    cli.close();
  }
}

export async function openApp(s: Started): Promise<t26.Conn> {
  const token = readFileSync(join(t26.rootOf(s.home), 'app', 'hub.token'), 'utf8').trim();
  const { conn, answer } = await t26.Conn.open(s.hub.socket, { hello: 'app', token });
  expect(answer?.role, 'BLOCKED: the hub takes the app\'s hello').toBe('app');
  return conn;
}

export async function drawnAtScale(app: t26.Conn, scale: number): Promise<Line[]> {
  const reply = await app.call('canvas.drawn', { scale }, 2 * MINUTE);
  expect(reply.error, `canvas.drawn with scale ${scale} is answered`).toBeUndefined();
  return (reply.result as Line).presented as Line[];
}

export async function pictureOfDoc(s: Started, entries: Line[], rev: number): Promise<{ sha: string; image: t393.Image }> {
  const entry = entries.filter((e) => e.doc === s.doc && Number(e.rev) === rev).at(-1);
  expect(entry, `canvas.drawn hands over revision ${rev} of ${s.doc}: ${JSON.stringify(entries).slice(0, 600)}`).toBeDefined();
  const layer = (entry!.layers as Line[]).find((l) => l.doc === s.doc && typeof l.picture === 'string');
  expect(layer, `the presented revision's layer has a picture: ${JSON.stringify(entry).slice(0, 600)}`).toBeDefined();
  const sha = String(layer!.picture);
  return { sha, image: t393.decodePng(await readEvidence(s.home, sha)) };
}

export const sizeOf = (image: t393.Image): string => `${image.width} × ${image.height}`;

export function coveredColumns(image: t393.Image, row: number): number[] {
  const covered: number[] = [];
  for (let x = 0; x < image.width; x++) if (image.rgba[(row * image.width + x) * 4 + 3]! > 0) covered.push(x);
  return covered;
}

export interface Rasterized { doc: string; rev: number; layer: string; scale: number }

export function rasterizedLines(s: Started): Rasterized[] {
  if (!existsSync(s.log)) return [];
  return readFileSync(s.log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Rasterized);
}

export function overRasterized(lines: Rasterized[], doc: string, rev: number, scales: number[]): string | null {
  const counts = scales.map((scale) => [scale, lines.filter((l) => l.doc === doc && Number(l.rev) === rev && Number(l.scale) === scale).length] as const);
  const wrong = counts.filter(([, n]) => n !== 1);
  if (!wrong.length) return null;
  return `revision ${rev} of ${doc} rasterized ${counts.map(([scale, n]) => `${n} times at scale ${scale}`).join(' and ')}; once per scale is the bound, and each scale seen rasterizes once`;
}

export interface FixtureReport { scale: number; frames: { frame: number; at_ms: number; pictures: string[] }[]; displays: { at_ms: number; scale: number }[]; raw: Line }

export function runFixture(bin: string, home: string, scenario: JsonObject, plant?: string): FixtureReport {
  const dir = mkdtempSync(join(tmpdir(), 'deep-1553-'));
  const file = join(dir, 'scenario.json');
  writeFileSync(file, JSON.stringify(scenario));
  const r = spawnSync(bin, ['--canvas', file], { env: childEnv(home, { DEEP_CANVAS_PLANT: plant }), encoding: 'utf8', timeout: Number(scenario['run_ms']) + 3 * MINUTE, maxBuffer: 1 << 28 });
  const line = (r.stdout ?? '').split('\n').find((l) => l.startsWith('{') && l.includes('"canvas"'));
  expect(line, `deep-app --canvas${plant ? ` with DEEP_CANVAS_PLANT=${plant}` : ''} prints its report (exit ${r.status}): ${(r.stderr ?? '').slice(-2000)}`).toBeDefined();
  const raw = JSON.parse(line!) as Line;
  return { scale: Number(raw.scale), frames: (raw.frames ?? []) as FixtureReport['frames'], displays: (raw.displays ?? []) as FixtureReport['displays'], raw };
}

export async function movedWithinBound(report: FixtureReport, home: string, from: number, to: number): Promise<string | null> {
  const move = report.displays.find((d) => Number(d.scale) === to);
  if (!move) return `the run reports no simulated move from scale ${from} to scale ${to}: displays ${JSON.stringify(report.displays)}`;
  const sizes = new Map<string, string>();
  const sizeOfSha = async (sha: string): Promise<string> => {
    if (!sizes.has(sha)) sizes.set(sha, sizeOf(t393.decodePng(await readEvidence(home, sha))));
    return sizes.get(sha)!;
  };
  const want = sizeAt(to).join(' × ');
  const old = sizeAt(from).join(' × ');
  const after = report.frames.filter((f) => f.at_ms >= move.at_ms);
  for (const f of after) {
    const painted = await Promise.all((f.pictures ?? []).map(sizeOfSha));
    if (painted.includes(want) && !painted.includes(old)) {
      const waited = f.at_ms - move.at_ms;
      return waited <= MOVE_BOUND_MS ? null : `after the move from scale ${from} to scale ${to}, the panel first painted a ${want} picture (scale ${to}) ${Math.round(waited)} ms later, past ${MOVE_BOUND_MS} ms`;
    }
  }
  const last = after.at(-1);
  const kept = last ? (await Promise.all((last.pictures ?? []).map(sizeOfSha))).join(', ') || 'nothing' : 'no frame';
  return `after the move from scale ${from} to scale ${to}, the panel never painted a ${want} picture (scale ${to}); its last frame painted ${kept}, the ${old} picture of scale ${from}`;
}

export const evidenceOf = evidenceRoot;
