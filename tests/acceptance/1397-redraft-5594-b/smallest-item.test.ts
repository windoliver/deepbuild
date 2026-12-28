import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect, it } from 'vitest';

type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
type JsonObject = { [key: string]: JsonValue };
type V3 = [number, number, number];
type Rect = [number, number, number, number];

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const CRITERION = '#1397.a937d47d';
const TIMEOUT = 3_600_000;
const SIZE: [number, number] = [1920, 1080];
const BUILD_ARGS = ['nice', '-n', '10', 'cargo', 'build', '--locked', '--bin', 'deep-show', '--no-default-features', '--features', 'full,test-export-guards'];
const PLANT = 'nonfinite_last_writer';

const CAMERA = { position: [0, 0, 10] as V3, target: [0, 0, 0] as V3, fov: 60 };
const INSET_PX = 8;

interface Panel { id: string; order: string; centre: V3; size: V3; nan: 'one_px' | 'face' }
const PANELS: Panel[] = [
  { id: 'panel-a', order: 'a001', centre: [-3, 0.2, 0], size: [0.6, 0.6, 0.1], nan: 'one_px' },
  { id: 'panel-b', order: 'a002', centre: [0, 2.6, 0], size: [16, 1.6, 0.1], nan: 'face' },
  { id: 'panel-c', order: 'a003', centre: [0, -2.6, 0], size: [16, 1.6, 0.1], nan: 'face' },
];

const SESSION = 'sess-alpha';
const THREAD = 'thread-alpha';
const LAYER = 'alpha-main';
const DOC = `01JB1397B${'1'.padStart(17, '0')}`;
const PERIOD = 705_600_000 / 120;

function inconclusive(reason: string): never {
  expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}

function isObject(v: JsonValue | undefined): v is JsonObject {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

const brief = (v: JsonValue | undefined, n = 1200): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);

function projectToPx(p: V3): [number, number] {
  const focal = Math.max(...SIZE) / 2 / Math.tan((CAMERA.fov * Math.PI) / 360);
  const depth = CAMERA.position[2] - p[2];
  return [SIZE[0] / 2 + (focal * p[0]) / depth, SIZE[1] / 2 - (focal * p[1]) / depth];
}

function nanRectOf(panel: Panel): Rect {
  const z = panel.centre[2] + panel.size[2] / 2;
  const [xa, ya] = projectToPx([panel.centre[0] - panel.size[0] / 2, panel.centre[1] + panel.size[1] / 2, z]);
  const [xb, yb] = projectToPx([panel.centre[0] + panel.size[0] / 2, panel.centre[1] - panel.size[1] / 2, z]);
  if (panel.nan === 'one_px') return [Math.floor((xa + xb) / 2), Math.floor((ya + yb) / 2), 1, 1];
  const x0 = Math.max(0, Math.ceil(xa + INSET_PX));
  const y0 = Math.max(0, Math.ceil(ya + INSET_PX));
  const x1 = Math.min(SIZE[0], Math.floor(xb - INSET_PX));
  const y1 = Math.min(SIZE[1], Math.floor(yb - INSET_PX));
  return [x0, y0, x1 - x0, y1 - y0];
}

function firstPickedAmong(panels: Panel[]): string {
  return [...panels].sort((a, b) => (a.order < b.order ? -1 : a.order > b.order ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0))[0]!.id;
}

function documentWithNanOver(panels: Panel[]): JsonObject {
  const rects = panels.map(nanRectOf);
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', order: 'a100', params: { projection: 'perspective', position: CAMERA.position, target: CAMERA.target, fov: CAMERA.fov, near: 0.1, far: 100 } },
    sky: { kind: 'sky@1', order: 'a101', params: { top: [0.1, 0.1, 0.1, 1], low: [0.1, 0.1, 0.1, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } },
    paint: { kind: 'material@1', order: 'a102', params: { base_color: [0.5, 0.5, 0.5, 1], unlit: true, alpha_mode: 'opaque', alpha: 1, double_sided: true } },
    divide: { kind: 'test.divide@1', order: 'a103', params: { rects, guard: false } },
  };
  for (const p of panels) items[p.id] = { kind: 'mark.box@1', order: p.order, params: { size: p.size }, at: { pos: p.centre }, material: 'paint' };
  const full: JsonObject = {};
  for (const [id, item] of Object.entries(items)) full[id] = { id, name: id, layer: LAYER, ...item };
  return {
    format: 1, profile: 'scene', title: 'Three panels with 0 / 0 over each', description: 'A #1397 redraft fixture: a ledgered operator divides 0 by 0 over px of three panels.',
    size: SIZE, camera: 'cam', transport: { span: '10s' },
    requires: { modules: { scene3d: '^1', 'test.guards': '^1' } },
    layers: { [LAYER]: { writer: `agent:${THREAD}`, title: 'Test agent alpha', order: 'a0' } },
    items: full,
  };
}

function renderBackScenario(evidence: string, document: JsonObject, planted?: string): JsonObject {
  return {
    evidence,
    sessions: { [SESSION]: { thread: THREAD, name: 'Test agent alpha', process: { pid: 4100, start: 1_000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 4100, ppid: 1, start: 1_000 }],
    clock: { refresh_hz: 120, lead: 2 * 705_600, check: 705_600 / 2 },
    panels: { main: { rect: [0, 0, SIZE[0], SIZE[1]] } },
    docs: { [DOC]: { panel: 'main', document } },
    calls: [{ call: 'render_back', at: 120 * PERIOD, session: SESSION, doc: DOC, t: 0, rev: 0, size: SIZE }],
    ...(planted ? { planted } : {}),
  };
}

function buildShowInto(dir: string): { path: string; error: string; ran: boolean } {
  const env = { ...process.env, PATH: `/opt/homebrew/opt/rustup/bin:${process.env['PATH'] ?? ''}`, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0', DEEP_LEASE_WAIT: '90' };
  const r = spawnSync('sh', ['scripts/lease', ...BUILD_ARGS], { cwd: REPO, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.error) return { path: '', error: `the build could not start: ${r.error.message}`, ran: false };
  if (r.status !== 0) return { path: '', error: `sh scripts/lease ${BUILD_ARGS.join(' ')} failed:\n${(r.stderr ?? '').split('\n').filter((l) => !/Compiling|Blocking waiting/.test(l)).join('\n').slice(-4000)}`, ran: true };
  const target = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
  const path = join(dir, 'deep-show');
  copyFileSync(join(target, 'debug', 'deep-show'), path);
  return { path, error: '', ran: true };
}

let binDir = '';
let built: { path: string; error: string; ran: boolean } | undefined;
const evidenceDirs: string[] = [];

beforeAll(() => {
  if (process.platform !== 'darwin') return;
  binDir = mkdtempSync(join(tmpdir(), 'deep-1397-5594-b-bin-'));
  built = buildShowInto(binDir);
}, TIMEOUT);

afterAll(() => {
  for (const d of [binDir, ...evidenceDirs.splice(0)]) if (d) rmSync(d, { recursive: true, force: true });
});

function showBinary(): string {
  if (process.platform !== 'darwin') inconclusive(`the frame is drawn and counted on macOS's Metal device; this is ${process.platform}`);
  if (!built) throw Error('the build never ran');
  if (!built.ran) inconclusive(built.error);
  expect(built.error, 'deep-show builds with full,test-export-guards').toBe('');
  return built.path;
}

function renderBackOnce(bin: string, document: JsonObject, planted?: string): JsonObject {
  const evidence = mkdtempSync(join(tmpdir(), 'deep-1397-5594-b-'));
  evidenceDirs.push(evidence);
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(renderBackScenario(evidence, document, planted))}\n`, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL' });
  if (r.error) expect.fail(`deep-show run: ${r.error.message}`);
  expect(r.status, `deep-show run exits 0; stdout: ${(r.stdout ?? '').slice(0, 1200)}; stderr: ${(r.stderr ?? '').slice(-2000)}`).toBe(0);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, 'deep-show run answers one line').toBe(1);
  const answer = JSON.parse(lines[0]!) as JsonValue;
  expect(isObject(answer) && answer['ok'] === true, `deep-show run accepts the scenario: ${brief(answer)}`).toBe(true);
  const replies = (answer as JsonObject)['replies'];
  expect(Array.isArray(replies) && replies.length === 1 && isObject(replies[0]), `one reply for the render-back: ${brief(replies)}`).toBe(true);
  const reply = (replies as JsonValue[])[0] as JsonObject;
  const why = [reply['code'], reply['reason']];
  if (why.includes('unsupported_platform') || why.includes('gpu_unavailable')) inconclusive(`the render-back could not draw its frame on a GPU here: ${brief(reply, 600)}`);
  return reply;
}

interface Failure { about: 'item' | 'refusal'; text: string }

function smallestItemFailures(replies: JsonObject[], want: { item: string; count: number }): Failure[] {
  const failures: Failure[] = [];
  const named: JsonValue[] = [];
  replies.forEach((reply, i) => {
    const run = `run ${i + 1}`;
    if (reply['outcome'] !== 'refused') {
      failures.push({ about: 'refusal', text: `${run}: the render-back of a frame with non-finite px was not refused: ${brief(reply, 600)}` });
      return;
    }
    const list = Array.isArray(reply['nonfinite']) ? reply['nonfinite'] : [];
    const issue = list.filter(isObject).find((x) => x['code'] === 'frames.finite');
    if (!issue) {
      failures.push({ about: 'refusal', text: `${run}: the refusal carries no frames.finite issue: ${brief(reply, 600)}` });
      return;
    }
    console.log(`PROOF ${CRITERION} ${run}: frames.finite count ${String(issue['count'])}, item ${String(issue['item'])}, what: ${String(issue['what'])}`);
    if (issue['count'] !== want.count) failures.push({ about: 'refusal', text: `${run}: frames.finite counts ${brief(issue['count'])} non-finite px, the frame holds ${want.count}` });
    named.push(issue['item'] ?? null);
    if (issue['item'] !== want.item) failures.push({ about: 'item', text: `${run}: frames.finite names ${brief(issue['item'] ?? null)}, not ${want.item}, the smallest offending item` });
  });
  if (new Set(named.map((n) => JSON.stringify(n))).size > 1) failures.push({ about: 'item', text: `the runs name different items: ${named.map((n) => brief(n)).join(', ')}` });
  return failures;
}

function judgeTwoRenderBacks(bin: string, planted?: string): Failure[] {
  const document = documentWithNanOver(PANELS);
  const count = PANELS.map(nanRectOf).reduce((n, r) => n + r[2] * r[3], 0);
  const replies = [renderBackOnce(bin, document, planted), renderBackOnce(bin, document, planted)];
  return smallestItemFailures(replies, { item: firstPickedAmong(PANELS), count });
}

it(`${CRITERION} a 1080p render-back with 0 / 0 over px of three panels is refused on each of two runs, and frames.finite names panel-a, the offending item the renderer picks first, both times`, () => {
  const bin = showBinary();
  const failures = judgeTwoRenderBacks(bin);
  expect(failures.map((f) => f.text), 'the smallest offending item, the same on every run').toEqual([]);
}, TIMEOUT);

it(`${CRITERION} the planted counter that keeps the last writer instead of the minimum fails that judge, naming an item other than panel-a`, () => {
  const bin = showBinary();
  const failures = judgeTwoRenderBacks(bin, PLANT);
  expect(failures.filter((f) => f.about === 'refusal').map((f) => f.text), `under ${PLANT} each frame is still refused with its full count`).toEqual([]);
  expect(failures.filter((f) => f.about === 'item').map((f) => f.text), `${PLANT} fails the smallest-item judge`).not.toEqual([]);
}, TIMEOUT);
