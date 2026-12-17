import { copyFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BLOOM, GRID, answered, arr, blessCall, crop, fixture, fixturePath, goldenCall, goldenReply, look, luma, obj, project, readPng, requireGpu, run, run1, str, useBin,
  useOut, writeJson, writePng, type Image, type JsonObject, type Startup, type V3,
} from '../380/helpers.ts';

const TEST_MS = 600_000;
const FIXTURE = 'plugin-box-grid';
const WINDOW: [number, number] = [760, 440];
const PAGE: [number, number, number] = [40, 90, 60];
const HEADER = 24;
const PANEL: [number, number, number, number] = [60, 40, 480, HEADER + 270];
const CANVAS: [number, number, number, number] = [PANEL[0], PANEL[1] + HEADER, PANEL[2], PANEL[3] - HEADER];

const GLOWING_ON_GRID: JsonObject = { bloom: BLOOM, ground_3d: GRID };
const WITHOUT_GLOW: JsonObject = { ground_3d: GRID };
const WITHOUT_GRID: JsonObject = { bloom: BLOOM };

const pluginDir = fixturePath('plugin', 'box-grid');
const panelCall = (dir: string, lookChange: JsonObject): JsonObject => ({
  call: 'plugin', dir, look: look(lookChange), window: { size: WINDOW, page: PAGE }, panel: { rect: PANEL, header: HEADER }, capture: true,
});

function pluginWithoutShadow(out: string): string {
  const dir = join(out, 'without-shadow');
  mkdirSync(dir);
  copyFileSync(join(pluginDir, 'main.js'), join(dir, 'main.js'));
  const described = fixture('plugin', 'box-grid', 'documents.json');
  const doc = obj(obj(arr(described['documents'], 'documents')[0], 'documents[0]')['document'], 'the scene');
  obj(obj(obj(doc['items'], 'items')['sun'], 'the sun')['params'], 'the sun\'s params')['shadow'] = false;
  writeJson(dir, 'documents.json', described);
  return dir;
}

interface Drawn { reply: JsonObject; panel: string; window: Image; scene: Image }
function drawnPanel(out: string, reply: JsonObject, what: string): Drawn {
  answered(reply, what);
  const window = readPng(out, str(reply['window'], `${what}: window`), `${what}: the window's picture`);
  return { reply, panel: str(obj(reply['panel'], `${what}: panel`)['id'], `${what}: panel.id`), window, scene: crop(window, CANVAS) };
}
function drawPlugin(bin: string, out: string, startup: Startup = {}): Drawn {
  requireGpu();
  return drawnPanel(out, run1(bin, out, panelCall(pluginDir, GLOWING_ON_GRID), startup), 'the plug-in\'s panel');
}

function pixelOf(point: V3): [number, number] {
  const [x, y] = project({ position: [3, 3.2, 5.5], target: [0, 0.4, 0], fov: 40, size: [CANVAS[2], CANVAS[3]] }, point);
  return [Math.floor(x), Math.floor(y)];
}
function rgbAt(image: Image, x: number, y: number): number[] {
  return [...image.rgba.subarray((y * image.width + x) * 4, (y * image.width + x) * 4 + 3)];
}
const isRed = ([r, g, b]: number[]): boolean => r! > 100 && r! > 2 * g! && r! > 2 * b!;

function barRowAtPanelEdge(): number {
  for (let x = 1.2; x <= 7.2; x += 0.001) {
    const [column, row] = pixelOf([x, 0.15, -1.85]);
    if (column === CANVAS[2] - 1) return row;
  }
  throw Error('the bar ends before the panel\'s right edge');
}

function drawnPastPanel({ window, panel }: Drawn): string[] {
  let count = 0;
  let first = '';
  for (let y = 0; y < window.height; y++) for (let x = 0; x < window.width; x++) {
    const inside = x >= PANEL[0] && x < PANEL[0] + PANEL[2] && y >= PANEL[1] && y < PANEL[1] + PANEL[3];
    if (inside || rgbAt(window, x, y).every((c, i) => c === PAGE[i])) continue;
    count++;
    first ||= `(${x}, ${y})`;
  }
  return count === 0 ? [] : [`panel ${panel}: its scene draws on ${count} window pixels past the panel's bounds [${PANEL.join(', ')}], first at ${first}`];
}

describe('#380.32634ba0 a test plug-in draws a 3D scene of a box on the ground grid with glow and a shadow by describing it, matching that scene\'s golden, blessed by your decision, through the perceptual oracle; a part of its scene placed past the panel\'s edge is clipped there, and its call to open a GPU device is refused, naming the call; a planted host that lets the scene draw past the panel\'s bounds fails, naming the panel', () => {
  const bins = useBin();
  const out = useOut();

  it('the panel shows the described box on the ground grid, with its glow around it and its shadow beside it', () => {
    const { scene } = drawPlugin(bins.bin(), out());
    const lumaAt = (point: V3, dx = 0): number => { const [x, y] = pixelOf(point); return luma(scene, x + dx, y); };
    const floor = lumaAt([-1.5, 0, 1.5]);
    expect(lumaAt([0, 1, 0]), 'the box\'s lid is brighter than the floor it stands on').toBeGreaterThan(floor + 0.2);
    expect(lumaAt([-1, 0.001, 0.5]), 'the ground grid draws its line at x = -1 over the floor').toBeGreaterThan(floor + 0.05);
    expect(lumaAt([0.72, 0, -0.2]), 'the floor behind the box, away from the sun, is in its shadow').toBeLessThan(0.8 * floor);
    expect(lumaAt([-0.5, 0.5, 0.5], -5), 'the box glows past its left edge').toBeGreaterThan(floor + 0.02);
  }, TEST_MS);

  it('a fresh run matches the golden your decision blessed, through the perceptual oracle, and the scene without its glow, its shadow or its grid does not', () => {
    const dir = out();
    const store = join(dir, 'store');
    mkdirSync(store);
    const blessed = writePng(dir, 'blessed', drawPlugin(bins.bin(), dir).scene);
    const [unblessed, byAgent, byYou] = run(bins.bin(), dir, [
      goldenCall(store, FIXTURE, { png: blessed }), blessCall(store, FIXTURE, blessed, 'agent'), blessCall(store, FIXTURE, blessed, 'you'),
    ]);
    expect(unblessed, 'with no golden the scene is BLOCKED and asks for your blessing').toMatchObject({ verdict: 'BLOCKED', reason: 'no_golden' });
    expect(byAgent, 'an agent can\'t bless the golden').toMatchObject({ outcome: 'refused', code: 'not_your_decision' });
    expect(byYou, 'your decision blesses the golden').toMatchObject({ outcome: 'decided' });

    const names = ['fresh', 'without its glow', 'without its shadow', 'without its grid'];
    const snapshots = run(bins.bin(), dir, [
      panelCall(pluginDir, GLOWING_ON_GRID), panelCall(pluginDir, WITHOUT_GLOW), panelCall(pluginWithoutShadow(dir), GLOWING_ON_GRID), panelCall(pluginDir, WITHOUT_GRID),
    ]).map((reply, i) => writePng(dir, `snapshot-${i}`, drawnPanel(dir, reply, names[i]!).scene));
    const verdicts = run(bins.bin(), dir, snapshots.map((png) => goldenCall(store, FIXTURE, { png }))).map((reply, i) => {
      const golden = goldenReply(reply, names[i]!);
      return [names[i], golden.verdict, golden.raw['oracle'], golden.numbers !== null];
    });
    expect(verdicts, 'each snapshot\'s verdict, its oracle and whether it was compared').toEqual([
      ['fresh', 'PASS', 'perceptual', true],
      ['without its glow', 'FAIL', 'perceptual', true],
      ['without its shadow', 'FAIL', 'perceptual', true],
      ['without its grid', 'FAIL', 'perceptual', true],
    ]);
  }, TEST_MS);

  it('the bar running past the panel\'s edge is clipped there, and the plug-in\'s call to open a GPU device is refused, naming the call', () => {
    const drawn = drawPlugin(bins.bin(), out());
    const row = barRowAtPanelEdge();
    expect(isRed(rgbAt(drawn.scene, CANVAS[2] - 1, row)), `the bar reaches the panel's last column, at row ${row}: ${rgbAt(drawn.scene, CANVAS[2] - 1, row).join(', ')}`).toBe(true);
    expect(drawnPastPanel(drawn), 'nothing of the scene is drawn past the panel').toEqual([]);

    const requests = arr(drawn.reply['requests'], 'requests').map((r, i) => obj(r, `requests[${i}]`));
    expect(requests.map((r) => [r['call'], r['outcome']]), 'the plug-in\'s one request').toEqual([['gpu.request_device', 'refused']]);
    expect(str(requests[0]!['reason'], 'the refusal'), 'the refusal names the call').toContain('gpu.request_device');
    const panel = obj(drawn.reply['panel'], 'panel');
    expect(arr(panel['text'], 'the panel\'s text').join(' '), 'the panel script\'s own try fails too').toContain('device-call:navigator.gpu.requestAdapter:failed');
  }, TEST_MS);

  it('a planted host that lets the scene draw past the panel\'s bounds fails, naming the panel', () => {
    const problems = drawnPastPanel(drawPlugin(bins.bin(), out(), { planted: 'host_unclipped' }));
    expect(problems, 'the clip check fails the planted host').toEqual([expect.stringContaining('panel test.box-grid: its scene draws on')]);
  }, TEST_MS);
});
