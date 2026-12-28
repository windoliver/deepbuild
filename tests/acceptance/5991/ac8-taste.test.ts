import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { logicBin, prebuild as prebuildLogic } from '../190/helpers.ts';
import { HALF } from '../251/helpers.ts';
import { LOOK, apng, cleanBuilds, forGpu, gpu, readPng, sha256 } from '../524/helpers.ts';
import { BODY } from '../923/fixtures.ts';
import { LAP_SPAN, WORLD, lapDriven, loop } from './drive.ts';
import { GROUND, ROAD, curve, fourWay, plate, road } from './fixtures.ts';
import { AC, TIMEOUT, arr, brief, obj, scene, useFolders, type JsonObject, type V3 } from './helpers.ts';

prebuildLogic(() => { logicBin(); });
cleanBuilds();
const folder = useFolders();
const ID = AC[8];
const HERE = dirname(fileURLToPath(import.meta.url));
const TASTE = join(HERE, 'TASTE.json');
const PICTURES = join(HERE, '..', '..', '..', 'docs', 'evidence', '5991');
const SIZE: [number, number] = [1280, 720];
const FPS = 10;

function inconclusive(why: string): never {
  throw Error(`INCONCLUSIVE: ${why}; this is not a pass`);
}
const paint = (color: V3): JsonObject => ({ kind: 'material@1', params: { base_color: [...color, 1], roughness: 0.9, metallic: 0 } });
const seen = (position: V3, target: V3): Record<string, JsonObject> => ({
  cam: { kind: 'camera@1', params: { projection: 'perspective', position, target, fov: 45, near: 0.5, far: 900 } },
  sun: { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1], shadow: true }, at: { rot: [-45, 35, 0] } },
  grass: paint([0.3, 0.42, 0.2]), asphalt: paint([0.22, 0.22, 0.24]),
});
const picture = (title: string, position: V3, target: V3, items: Record<string, JsonObject>, more: JsonObject = {}): JsonObject => scene(title, {
  ...seen(position, target), ...Object.fromEntries(Object.entries(items).map(([id, item]) => [id, id === ROAD ? { ...item, material: 'asphalt' } : id === GROUND ? { ...item, material: 'grass' } : item])),
}, { camera: 'cam', size: SIZE, ...more });

const land = (height: string | number, size: number): JsonObject => plate({ height, size: [size, size], spacing: 1, tile: 50, lod_levels: 1 }, true);
const hillside = (): Record<string, JsonObject> => ({
  ridge_way: curve([[-90, 0, 0], [-30, 0, 4], [30, 0, -4], [90, 0, 0]]), [ROAD]: road([{ curve: 'ridge_way' }]),
  [GROUND]: land('0.25 * position.z + 6 * sin(position.x * 0.05)', 200),
});
const STILLS: Record<string, JsonObject> = {
  'junction.png': picture('Four streets meet', [22, 20, 26], [0, 0, 0], { ...fourWay({ crossings: [0, 1, 2, 3].map((line) => ({ line, at: 0.7 })) }), [GROUND]: land(0, 200) }),
  'cut.png': picture('The road in its cut', [4, 14, -26], [34, 0, 2], hillside()),
  'fill.png': picture('The road on its fill', [2, 8, -34], [-32, -1, 0], hillside()),
};

describe(`${ID} one taste call on the check run's own stills and drive`, () => {
  it(`${ID} the check run draws the four-way junction, a cut, a fill and the driver's lap on the road, and the recorded call on exactly these says they look right; without it the run is INCONCLUSIVE`, async () => {
    if (process.platform !== 'darwin') inconclusive('the canvas draws its frames on the reference Mac');
    const track = await lapDriven();
    const { world, items } = loop();
    const out = folder();
    mkdirSync(PICTURES, { recursive: true });
    const drive = picture('A lap on the road', [-20, 75, -45], [-20, 0, 25], { ...items, car: { kind: 'mark.box@1', params: { size: HALF.map((h) => 2 * h) } }, [GROUND]: land(0, 200) }, {
      transport: { span: `${LAP_SPAN}s`, frame_rate: [30, 1] }, worlds: { [WORLD]: { ...world, outputs: { car: { from: BODY, read: 'pose', to: 'items/car/at' } } } },
    });
    const drawn = (name: string, document: JsonObject, frames: number, more: JsonObject): JsonObject => {
      const path = join(out, `${name}.json`);
      writeFileSync(path, JSON.stringify(forGpu(document, name)));
      return { call: 'view3d', look: LOOK, doc: path, size: SIZE, fps: FPS, from: 0, frames, targets: ['final'], ...more };
    };
    const lastStep = Math.max(...track.map((e) => Number(e['step'])));
    const frames = Math.min(LAP_SPAN, Math.ceil(lastStep / Number(world['step_rate']))) * FPS;
    const names = Object.keys(STILLS);
    const replies = gpu(out, [...names.map((n) => drawn(n.replace('.png', '-5991'), STILLS[n]!, 1, { capture: [0] })), drawn('lap-5991', drive, frames, { capture: 'every', tracks: { [WORLD]: track } })]);
    const pngs = replies.map((reply, k) => {
      expect(reply['code'], `${names[k] ?? 'the lap'} is drawn: ${brief(reply)}`).toBeUndefined();
      return arr(reply['frames'], 'the frames').map((f, i) => readPng(out, obj(f, 'a frame')['final'], `${names[k] ?? 'the lap'}, frame ${i}`));
    });
    expect(pngs.at(-1)!.length, 'the recording holds every frame of the lap').toBe(frames);
    const kept: Record<string, Buffer> = { ...Object.fromEntries(names.map((n, k) => [n, pngs[k]![0]!])), 'lap.apng': apng(pngs.at(-1)!, FPS, 'the lap') };
    for (const [name, bytes] of Object.entries(kept)) writeFileSync(join(PICTURES, name), bytes);
    const files = Object.fromEntries(Object.entries(kept).map(([name, bytes]) => [name, sha256(bytes)]));
    const listed = Object.entries(files).map(([name, sha]) => `  docs/evidence/5991/${name}  ${sha}`).join('\n');

    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: show the owner\n${listed}\nand record the call in tests/acceptance/5991/TASTE.json (README: The taste call)`);
    const taste = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonObject;
    expect([taste['issue'], taste['criterion']], 'TASTE.json names this criterion').toEqual([5991, ID]);
    if (JSON.stringify(Object.entries(obj(taste['files'], 'TASTE.json: files')).sort()) !== JSON.stringify(Object.entries(files).sort())) inconclusive(`the recorded call is on other files than this run's:\n${listed}`);
    expect(taste['verdict'], `the recorded taste call: ${String(taste['note'] ?? '')}`).toBe('looks_right');
  }, 2 * TIMEOUT);
});
