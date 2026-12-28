import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type JsonObject = { [key: string]: Json };
type Rect = [number, number, number, number];
type Card = { id: string; box: Rect; nan: Rect };

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const ID = '#1397.a937d47d';
const HOUR = 3_600_000;
const PLANT = 'nonfinite_last_writer';
const BUILD = ['scripts/lease', 'nice', '-n', '10', 'cargo', 'build', '--locked', '--bin', 'deep-show', '--no-default-features', '--features', 'full,test-export-guards'];
const NO_GPU = ['unsupported_platform', 'gpu_unavailable', 'software_adapter'];

const FRAME: [number, number] = [1920, 1080];
const PX_PER_M = 100;
const CARDS: Card[] = [
  { id: 'card-a', box: [160, 140, 200, 100], nan: [259, 189, 1, 1] },
  { id: 'card-b', box: [60, 590, 1800, 400], nan: [100, 630, 1720, 320] },
  { id: 'card-c', box: [1160, 140, 600, 200], nan: [1200, 180, 520, 120] },
];
const FIRST_DRAWN = CARDS[0]!.id;
const NONFINITE_PX = CARDS.reduce((n, c) => n + c.nan[2] * c.nan[3], 0);

const SESSION = 'sess-alpha';
const DOC = `01JB1397A5594${'1'.padStart(13, '0')}`;

const shown = (v: Json | undefined, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
const isObject = (v: Json | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);

function inconclusive(reason: string): never {
  expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}

function requireMac(): void {
  if (process.platform !== 'darwin') inconclusive(`a 3D render-back draws its frame on macOS's Metal device; this is ${process.platform}`);
}

function useTestBuild(): () => string {
  let dir = '';
  let error = 'not built';
  beforeAll(() => {
    if (process.platform !== 'darwin') return;
    const env = { ...process.env, PATH: `/opt/homebrew/opt/rustup/bin:${process.env['PATH'] ?? ''}`, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0', DEEP_LEASE_WAIT: '90' };
    const run = spawnSync('sh', BUILD, { cwd: REPO, env, encoding: 'utf8', maxBuffer: 1 << 28 });
    if (run.status !== 0) {
      error = `sh ${BUILD.join(' ')} exits ${run.status ?? run.signal}: ${(run.stderr ?? '').slice(-4000)}`;
      return;
    }
    dir = mkdtempSync(join(tmpdir(), 'deep-1397-5594a-bin-'));
    copyFileSync(join(REPO, 'target', 'debug', 'deep-show'), join(dir, 'deep-show'));
    error = '';
  }, 2 * HOUR);
  afterAll(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
  });
  return () => {
    expect(error, 'deep-show builds with the test-export-guards feature').toBe('');
    return join(dir, 'deep-show');
  };
}

function cardItem(c: Card): JsonObject {
  const [x, y, w, h] = c.box;
  return {
    kind: 'mark.box@1',
    params: { size: [w / PX_PER_M, h / PX_PER_M, 0.05] },
    at: { pos: [(x + w / 2 - FRAME[0] / 2) / PX_PER_M, (FRAME[1] / 2 - (y + h / 2)) / PX_PER_M, 0] },
    material: 'mat',
  };
}

function cardsDocument(): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'orthographic', position: [0, 0, 10], target: [0, 0, 0], view_width: FRAME[0] / PX_PER_M, near: 0.1, far: 100 } },
    mat: { kind: 'material@1', params: { base_color: [0.5, 0.5, 0.5, 1], unlit: true, alpha_mode: 'opaque', alpha: 1, double_sided: true } },
    ...Object.fromEntries(CARDS.map((c) => [c.id, cardItem(c)])),
    divide: { kind: 'test.divide@1', params: { rects: CARDS.map((c) => c.nan), guard: false } },
  };
  const named: JsonObject = {};
  Object.entries(items).forEach(([id, item], k) => {
    named[id] = { id, name: id, order: `a${String(k).padStart(4, '0')}`, ...item };
  });
  return {
    format: 1, profile: 'scene', title: 'Three cards a ledgered operator divides 0 by 0 over',
    description: 'Three grey cards face on to an orthographic camera at 100 px a metre, with 0 / 0 over one pixel of the first and over wide rects of the other two.',
    size: [...FRAME], camera: 'cam', requires: { modules: { scene3d: '^1', 'test.guards': '^1' } }, items: named,
  };
}

function scenarioOf(evidence: string, planted?: string): JsonObject {
  return {
    evidence,
    sessions: { [SESSION]: { thread: 'thread-alpha', name: 'Test agent alpha', process: { pid: 4100, start: 1_000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 4100, ppid: 1, start: 1_000 }],
    panels: { main: { rect: [0, 0, 1280, 720] } },
    docs: { [DOC]: { panel: 'main' } },
    ...(planted ? { planted } : {}),
    calls: [{ call: 'deep_show', session: SESSION, doc: DOC, document: cardsDocument(), t: '0s', size: [...FRAME], include: ['issues', 'pixels'] }],
  };
}

function renderBack(bin: string, what: string, planted?: string): JsonObject {
  const evidence = mkdtempSync(join(tmpdir(), 'deep-1397-5594a-'));
  try {
    const run = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(scenarioOf(evidence, planted))}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 1_800_000, killSignal: 'SIGKILL' });
    expect(run.error, `${what}: deep-show run finishes`).toBeUndefined();
    expect(run.status, `${what}: deep-show run exits 0; stderr: ${(run.stderr ?? '').slice(-2000)}`).toBe(0);
    const lines = (run.stdout ?? '').split('\n').filter((l) => l !== '');
    expect(lines.length, `${what}: one answer line`).toBe(1);
    const answer = JSON.parse(lines[0]!) as Json;
    expect(isObject(answer) && answer['ok'], `${what}: deep-show run answers ok: ${shown(answer)}`).toBe(true);
    const replies = (answer as JsonObject)['replies'];
    expect(Array.isArray(replies) && replies.length === 1 && isObject(replies[0]), `${what}: one reply: ${shown(replies)}`).toBe(true);
    return (replies as JsonObject[])[0]!;
  } finally {
    rmSync(evidence, { recursive: true, force: true });
  }
}

function finiteIssueOf(reply: JsonObject, what: string): JsonObject {
  const gpu = [reply['reason'], reply['code']].find((c) => NO_GPU.includes(String(c)));
  if (gpu !== undefined) inconclusive(`${what}: the frame couldn't be drawn on a GPU here (${String(gpu)})`);
  expect(reply['outcome'], `${what}: the render-back is refused as evidence: ${shown(reply)}`).toBe('refused');
  expect(reply['snapshots'], `${what}: the refused render-back returns no snapshot`).toEqual([]);
  const listed = [reply['nonfinite'], reply['issues']].flatMap((l) => (Array.isArray(l) ? l.filter(isObject) : []));
  const issue = listed.find((i) => i['check'] === 'frames.finite');
  expect(issue, `${what}: a frames.finite issue: ${shown(reply)}`).toBeDefined();
  expect(issue!['count'], `${what}: frames.finite counts every non-finite px of the three cards' rects: ${shown(issue)}`).toBe(NONFINITE_PX);
  return issue!;
}

function smallestItemFailures(issues: JsonObject[]): string[] {
  return issues.flatMap((issue, k) => (issue['item'] === FIRST_DRAWN
    ? []
    : [`run ${k + 1} names ${shown(issue['item'])}, not the smallest offending item \`${FIRST_DRAWN}\`, the first card drawn and so pick 1: ${shown(issue, 600)}`]));
}

describe('#1397 frames.finite keeps the smallest offending item by an atomic minimum', () => {
  const bin = useTestBuild();

  it(`${ID} a 1080p render-back with non-finite px over three cards is refused, naming the smallest offending item on each of two runs`, () => {
    requireMac();
    const issues = [1, 2].map((n) => finiteIssueOf(renderBack(bin(), `run ${n}`), `run ${n}`));
    console.log(`PROOF ${ID}: ${shown(issues.map((i) => ({ count: i['count'] ?? null, item: i['item'] ?? null })))}`);
    expect(smallestItemFailures(issues)).toEqual([]);
  }, HOUR);

  it(`${ID} the planted counter that keeps the last writer (${PLANT}) fails the same judge`, () => {
    requireMac();
    const issues = [1, 2].map((n) => finiteIssueOf(renderBack(bin(), `planted run ${n}`, PLANT), `planted run ${n}`));
    const failures = smallestItemFailures(issues);
    console.log(`PROOF ${ID} ${PLANT}: ${shown(failures)}`);
    expect(failures, `${PLANT} names an item other than the smallest offending one`).not.toEqual([]);
  }, HOUR);
});
