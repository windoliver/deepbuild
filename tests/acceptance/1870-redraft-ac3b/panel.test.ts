import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildDeepShow, colorAt, deepShowScreen, inconclusive, namesCodeForLayer, readPng, shareOfColor, shown, type JsonObject } from './helpers.ts';

const DOC = '01JB1870AC3B00000000000001';
const LAYER = 'main';
const WINDOW: [number, number] = [640, 400];
const PANEL: [number, number, number, number] = [40, 40, 480, 300];
const NAME_TAB = 18;
const INSET = 8;

const bigBoxWithNoLight = (): JsonObject => ({
  format: 1, profile: 'scene', id: DOC.toLowerCase(), title: 'A big box', description: 'One box whose size is a word, in a scene with no light.',
  size: [PANEL[2], PANEL[3]], camera: 'cam', transport: { span: '4s' }, requires: { modules: { scene3d: '^1' } },
  layers: { [LAYER]: { writer: 'agent:thread-alpha', title: 'Main', order: 'a0' } },
  items: {
    cam: { id: 'cam', name: 'Camera', kind: 'camera@1', layer: LAYER, order: 'a000', params: { projection: 'perspective', position: [0, 0, 8], target: [0, 0, 0], fov: 40 } },
    box: { id: 'box', name: 'Box', kind: 'mark.box@1', layer: LAYER, order: 'a001', params: { size: 'big', paint: { fill: { role: 'accent' } } } },
  },
});

const canvasPanelScenario = (evidence: string, out: string): JsonObject => ({
  evidence,
  sessions: { 'sess-alpha': { thread: 'thread-alpha', name: 'Test agent', process: { pid: 4100, start: 1_000 } } },
  panels: { canvas: { rect: [...PANEL] } },
  docs: { [DOC]: { panel: 'canvas', document: bigBoxWithNoLight() } },
  window: [...WINDOW],
  calls: [],
  out,
});

let bin = '';
let dir = '';
beforeAll(() => { bin = buildDeepShow(); }, 3_600_000);
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'deep-1870-ac3b-')); });
afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });

describe('#1870 AC3 the canvas panel of a box the draw refuses', () => {
  it('AC3 the one-box document whose size is "big" draws a placeholder in the app\'s canvas panel, and the window\'s reply names out_of_range for its layer', () => {
    if (process.platform !== 'darwin') inconclusive(`deep-show screen draws the app's window on macOS; this is ${process.platform}`);
    const out = join(dir, 'window.png');
    const answer = deepShowScreen(bin, canvasPanelScenario(join(dir, 'evidence'), out));
    if (answer['ok'] !== true && answer['code'] === 'unsupported_platform') inconclusive(`deep-show screen found no GPU here: ${shown(answer)}`);
    expect(answer['ok'], `deep-show screen draws the window: ${shown(answer)}`).toBe(true);
    const window: JsonObject = { ...answer };
    delete window['replies'];
    const failures: string[] = [];
    if (!namesCodeForLayer(window, LAYER, 'out_of_range')) failures.push(`the window's reply names no out_of_range for layer ${LAYER}: ${shown(window)}`);
    const image = readPng(out);
    const scale = image.width / WINDOW[0];
    const ground = colorAt(image, 8 * scale, 8 * scale);
    const interior = [PANEL[0] + INSET, PANEL[1] + NAME_TAB + INSET, PANEL[0] + PANEL[2] - INSET, PANEL[1] + PANEL[3] - INSET].map((v) => v * scale) as [number, number, number, number];
    const share = shareOfColor(image, interior, ground);
    if (share >= 0.98) failures.push(`the canvas panel shows the window's ground #${ground} over ${(100 * share).toFixed(2)}% of its inside: no placeholder is drawn for layer ${LAYER}`);
    expect(failures, failures.join('\n')).toEqual([]);
  }, 600_000);
});
