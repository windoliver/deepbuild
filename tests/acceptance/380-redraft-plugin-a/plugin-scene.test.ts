import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import {
  answered, arr, asSession, BLOOM, blessCall, clone, crop, fixture, fixturePath, goldenCall, goldenReply, GRID, look, obj, project,
  readPng, requireGpu, run, run1, str, strs, useBin, useOut, view3d, writeJson, writePng,
  type Image, type JsonObject, type Startup,
} from '../380/helpers.ts';

type Rect = [number, number, number, number];
type Rgb = [number, number, number];

const PAGE: Rgb = [40, 44, 56];
const WINDOW: [number, number] = [900, 600];
const PANEL: Rect = [60, 40, 480, 300];
const HEADER = 30;
const CANVAS: Rect = [60, 70, 480, 270];
const PLUGIN = 'test.box-grid';
const GLOW_AND_GRID = look({ bloom: BLOOM, ground_3d: GRID });
const DEVICE_CALL = 'gpu.request_device';
const SCRIPT_CALL = 'navigator.gpu.requestAdapter';
const TEN_MINUTES = 600_000;

const bins = useBin();
const out = useOut();

interface Drawn { reply: JsonObject; id: string; window: Image }

function drawPlugin(startup: Startup = {}): Drawn {
  const reply = answered(run1(bins.bin(), out(), {
    call: 'plugin', dir: fixturePath('plugin', 'box-grid'), look: GLOW_AND_GRID,
    window: { size: WINDOW, page: PAGE }, panel: { rect: PANEL, header: HEADER }, capture: true,
  }, startup), 'the plugin call');
  const panel = obj(reply['panel'], 'the plug-in\'s panel');
  expect(panel['loaded'], `the plug-in's panel loaded: ${JSON.stringify(panel)}`).toBe(true);
  expect(panel['rect'], 'the panel sits where the call put it').toEqual(PANEL);
  expect(panel['canvas'], 'the panel\'s canvas view is the panel under its header').toEqual(CANVAS);
  return { reply, id: str(panel['id'], 'panel.id'), window: readPng(out(), str(reply['window'], 'the window capture'), 'the window capture') };
}

function describedScene(): JsonObject {
  const documents = arr(fixture('plugin', 'box-grid', 'documents.json')['documents'], 'the plug-in\'s documents');
  const first = obj(documents[0], 'the plug-in\'s first document');
  return { id: `plugin-${str(first['name'], 'its name')}`, ...asSession(obj(first['document'], 'its description'), `plugin:${PLUGIN}`) };
}

function changed(change: (items: JsonObject) => void): JsonObject {
  const doc = clone(describedScene());
  change(obj(doc['items'], 'the scene\'s items'));
  return doc;
}

function drawDescriptions(scenes: Record<string, { doc: JsonObject; look: JsonObject }>): Record<string, string> {
  const names = Object.keys(scenes);
  const replies = run(bins.bin(), out(), names.map((name) => ({
    ...view3d({ doc: writeJson(out(), `${name}.json`, scenes[name]!.doc), look: scenes[name]!.look, size: [CANVAS[2], CANVAS[3]], frames: 1, capture: [0] }),
    window: { size: WINDOW, view: [CANVAS[0], CANVAS[1]], page: PAGE },
  })));
  return Object.fromEntries(names.map((name, i) => {
    const frame = obj(arr(answered(replies[i]!, name)['frames'], `${name}: frames`)[0], `${name}: frame 0`);
    return [name, writeCanvas(name, readPng(out(), str(frame['window'], `${name}: the window capture`), `${name}: the window capture`))];
  }));
}

const writeCanvas = (name: string, window: Image): string => writePng(out(), name, crop(window, CANVAS));

const rgbAt = (image: Image, x: number, y: number): Rgb => {
  const o = (y * image.width + x) * 4;
  return [image.rgba[o]!, image.rgba[o + 1]!, image.rgba[o + 2]!];
};
const isPage = (c: Rgb): boolean => c.every((v, i) => v === PAGE[i]);
const isRed = ([r, g, b]: Rgb): boolean => r > 150 && g < 80 && b < 80;

function drawnPastPanel({ id, window }: Drawn): string[] {
  const [x0, y0, w, h] = PANEL;
  let count = 0;
  let first = '';
  for (let y = 0; y < window.height; y++) for (let x = 0; x < window.width; x++) {
    const inside = x >= x0 && x < x0 + w && y >= y0 && y < y0 + h;
    if (inside || isPage(rgbAt(window, x, y))) continue;
    count++;
    first ||= `(${x}, ${y})`;
  }
  return count === 0 ? [] : [`panel ${id}: its scene draws ${count} window pixels past its bounds [${PANEL.join(', ')}], the first at ${first}`];
}

test('#380.32634ba0 the plug-in\'s described scene matches the golden your decision blessed, and a scene without its box, grid, glow or shadow fails that golden', () => {
  requireGpu();
  const plugin = drawPlugin();
  expect(plugin.id, 'the panel is the plug-in\'s own').toBe(PLUGIN);
  expect(plugin.reply['documents'], 'the canvas presents the plug-in\'s description').toMatchObject([{ outcome: 'presented' }]);

  const scene = describedScene();
  const { described, ...without } = drawDescriptions({
    described: { doc: scene, look: GLOW_AND_GRID },
    box: { doc: changed((items) => { delete items['lamp']; }), look: GLOW_AND_GRID },
    grid: { doc: scene, look: look({ bloom: BLOOM }) },
    glow: { doc: scene, look: look({ ground_3d: GRID }) },
    shadow: { doc: changed((items) => { obj(obj(items['sun'], 'the sun')['params'], 'its params')['shadow'] = false; }), look: GLOW_AND_GRID },
  });
  const drawn = writeCanvas('plugin', plugin.window);

  const store = join(out(), 'goldens');
  mkdirSync(store);
  const judge = (png: string): JsonObject => goldenCall(store, 'box-grid', { png });
  const parts = Object.keys(without);
  const replies = run(bins.bin(), out(), [
    blessCall(store, 'box-grid', described!, 'agent'), judge(drawn),
    blessCall(store, 'box-grid', described!, 'you'), judge(drawn),
    ...parts.map((part) => judge(without[part]!)),
  ]);

  expect(replies[0], 'an agent\'s decision blesses no golden').toMatchObject({ outcome: 'refused', code: 'not_your_decision' });
  expect(replies[1], 'with no golden blessed the plug-in\'s picture is BLOCKED').toMatchObject({ verdict: 'BLOCKED', reason: 'no_golden' });
  expect(replies[2], 'your decision blesses the golden').toMatchObject({ outcome: 'decided' });
  const matched = goldenReply(replies[3]!, 'the plug-in\'s picture against the golden');
  expect(matched.raw['oracle'], 'the perceptual oracle judges it').toBe('perceptual');
  expect(matched.verdict, `the plug-in's picture matches its golden: ${JSON.stringify(matched.numbers)}`).toBe('PASS');
  const verdicts = parts.map((part, i) => [part, goldenReply(replies[4 + i]!, `the scene without its ${part}`).verdict]);
  expect(Object.fromEntries(verdicts), 'the golden shows each part the criterion names').toEqual({ box: 'FAIL', grid: 'FAIL', glow: 'FAIL', shadow: 'FAIL' });
}, TEN_MINUTES);

test('#380.32634ba0 the bar placed past the panel\'s right edge is drawn up to that edge and clipped there', () => {
  requireGpu();
  const barAt = (x: number): number =>
    CANVAS[0] + project({ position: [3, 3.2, 5.5], target: [0, 0.4, 0], fov: 40, size: [CANVAS[2], CANVAS[3]] }, [x, 0.15, -2])[0];
  const edge = PANEL[0] + PANEL[2];
  expect(barAt(1.2), 'the bar starts inside the panel').toBeLessThan(edge - 40);
  expect(barAt(7.2), 'the bar ends past the panel\'s right edge').toBeGreaterThan(edge + 40);

  const plugin = drawPlugin();
  expect(drawnPastPanel(plugin), 'nothing of the scene draws past the panel').toEqual([]);
  const barRows = Array.from({ length: CANVAS[3] }, (_, i) => CANVAS[1] + i).filter((y) => isRed(rgbAt(plugin.window, edge - 1, y)));
  expect(barRows.length, 'the bar reaches the panel\'s last column').toBeGreaterThanOrEqual(10);
}, TEN_MINUTES);

test('#380.32634ba0 the plug-in\'s call to open a GPU device is refused, naming the call, and its panel script finds no device either', () => {
  requireGpu();
  const { reply } = drawPlugin();
  const answers = arr(reply['requests'], 'the answers to the plug-in\'s requests').map((r) => obj(r, 'an answer'));
  expect(answers, 'the device request is refused').toMatchObject([{ call: DEVICE_CALL, outcome: 'refused' }]);
  expect(str(answers[0]!['reason'], 'the refusal\'s reason'), 'the refusal names the call').toContain(DEVICE_CALL);

  const said = strs(obj(reply['panel'], 'the panel')['text'], 'the panel\'s text').join(' ');
  expect(said, 'the script\'s own call failed').toContain(`device-call:${SCRIPT_CALL}:failed:`);
  expect(said, 'the script ran to its end').toContain('probe:done');
}, TEN_MINUTES);

test('#380.32634ba0 a planted host that lets the scene draw past the panel\'s bounds fails, naming the panel', () => {
  requireGpu();
  const problems = drawnPastPanel(drawPlugin({ planted: 'host_unclipped' }));
  expect(problems, 'the unclipped host fails the bounds check once').toHaveLength(1);
  expect(problems[0], 'the failure names the panel').toContain(`panel ${PLUGIN}: its scene draws`);
}, TEN_MINUTES);
