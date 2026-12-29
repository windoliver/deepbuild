import { expect } from 'vitest';
import {
  FLICKS, WORLD, arr, blocked, camera, exportOnce, markBox, obj, present, presented, runShow, sceneDoc, scenarioOf, show, str, webExport, webReceiptOf,
  world60, type JsonObject, type Probe, type Tab,
} from '../172/helpers.ts';

export const AC = { held: 'AC1 #6220.4236b23d', lastStep: 'AC2 #6220.a4b484cb' } as const;
export const SPAN_STEPS = 60;
export const LAST_FLICK_SECONDS = (FLICKS - 1) / FLICKS;
export const OWN_LEFT = 20;
export const LAST_KEY_LEFT = 280;
export const FIRST_KEY_LEFT = 100;
const BOX = 20;

const docId = (k: number): string => `01JB6220D${String(k).padStart(17, '0')}`;
export const DOCS = { sliding: docId(1), standing: docId(2), falling: docId(3) } as const;

const rect = (id: string, order: string, box: [number, number, number, number], role: string, pos: [number, number, number]): JsonObject =>
  ({ id, kind: 'rect@1', name: id, order, params: { box, paint: { fill: { role } } }, at: { pos } });

export function slidingBoxDoc(id: string, withClip: boolean): JsonObject {
  return {
    format: 1, id, profile: 'film', title: 'A box that slides for a second', description: 'A 1 s piece whose 1 s clip slides a box, for the #6220 acceptance tests.',
    size: [320, 180], camera: 'cam', transport: { span: '1s', frame_rate: [60, 1] },
    items: {
      cam: { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0000', params: { projection: 'orthographic', target: [160, 90, 0], view_width: 320 } },
      back: rect('back', 'a0001', [0, 0, 320, 180], 'ground', [0, 0, 0]),
      box: rect('box', 'a0002', [0, 0, BOX, BOX], 'accent', [OWN_LEFT, 80, 0]),
    },
    ...(withClip ? {
      clips: { slide: { slots: { target: { type: 'rect@1', required: true } }, span: '1s', channels: { x: { target: 'slot:target/at/pos/0', type: 'f32', keys: {
        k0: { t: '0s', value: FIRST_KEY_LEFT, interp: 'linear' }, k1: { t: '1s', value: LAST_KEY_LEFT, interp: 'linear' },
      } } } } },
      placements: { p: { clip: 'slide', slots: { target: 'box' }, start: '0s' } },
    } : {}),
  };
}

export function exportPiece(bin: string, evidence: string, doc: JsonObject, out: string, what: string): void {
  webReceiptOf(exportOnce(bin, evidence, doc, out, what), what);
}

export interface Picture { left: number; right: number; marked: number }

const PICTURE_OF_CANVAS = `async (url) => {
  const img = new Image(); img.src = url;
  if (!(await img.decode().then(() => true, () => false))) return null;
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const g = c.getContext('2d'); g.drawImage(img, 0, 0);
  const px = g.getImageData(0, 0, c.width, c.height).data;
  let opaque = 0; for (let i = 3; i < px.length; i += 4) if (px[i] > 0) opaque += 1;
  if (opaque === 0) return null;
  const ground = [px[0], px[1], px[2]];
  let left = Infinity, right = -Infinity, marked = 0;
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
    const i = 4 * (y * c.width + x);
    if (Math.abs(px[i] - ground[0]) + Math.abs(px[i + 1] - ground[1]) + Math.abs(px[i + 2] - ground[2]) > 48) { marked += 1; left = Math.min(left, x); right = Math.max(right, x); }
  }
  return { left, right, marked };
}`;

async function pictureOf(tab: Tab, takeUrl: string, what: string): Promise<Picture> {
  const got = await tab.evaluate<Picture | null>(`(async () => { const url = await (${takeUrl}); return (${PICTURE_OF_CANVAS})(url); })()`, 120_000);
  if (!got) blocked(`${what}: the player drew its frame but its WebGPU canvas reads back with no pixel set (toDataURL in the drawing task); this Chrome can't show the frame to a test. Unblock: run where headless Chrome reads back its WebGPU canvas, such as the Mac`);
  return got!;
}

export function pictureAfterSeek(tab: Tab, seconds: number, what: string): Promise<Picture> {
  return pictureOf(tab, `(async () => { const p = document.querySelector('deep-player'); p.pause(); p.currentTime = ${seconds}; return p.querySelector('canvas').toDataURL('image/png'); })()`, what);
}

export function pictureAtEnded(tab: Tab, what: string): Promise<Picture> {
  return pictureOf(tab, `new Promise((done) => { const p = document.querySelector('deep-player');
    const t = setTimeout(() => done(''), 60000);
    p.addEventListener('ended', () => { clearTimeout(t); done(p.querySelector('canvas').toDataURL('image/png')); }, { once: true });
    p.currentTime = 0; p.play(); })`, what);
}

export async function duration(tab: Tab): Promise<number> {
  return tab.evaluate<number>(`document.querySelector('deep-player').duration`);
}

export function heldPictureFailures(where: string, held: Picture, lastFlick: Picture): string[] {
  const f: string[] = [];
  if (Math.abs(lastFlick.left - LAST_KEY_LEFT) > 1) f.push(`the picture of the last flick shows the box's left edge at ${lastFlick.left} px, not at the clip's last key ${LAST_KEY_LEFT} px`);
  if (Math.abs(held.left - OWN_LEFT) <= 1) f.push(`${where}: the box is back at its own place, its left edge at ${held.left} px (its own x is ${OWN_LEFT} px), where the last flick shows it at ${lastFlick.left} px`);
  else if (held.left !== lastFlick.left || held.right !== lastFlick.right || held.marked !== lastFlick.marked) f.push(`${where}: the box spans ${held.left} to ${held.right} px (${held.marked} px marked), where the last flick shows ${lastFlick.left} to ${lastFlick.right} px (${lastFlick.marked} px marked)`);
  return f;
}

export function fallingBallDoc(): JsonObject {
  const field = world60({
    contact_materials: { turf: { friction: 0.6, restitution: 0.1, density: 1000 }, leather: { friction: 0.5, restitution: 0.4, density: 80 } },
    shapes: { floor: { kind: 'box', half: [30, 0.1, 30] }, ball: { kind: 'sphere', radius: 0.11 } },
    bodies: {
      floor: { kind: 'static', shapes: [{ shape: 'floor', contact_material: 'turf' }], pose: { pos: [0, -0.1, 0] } },
      ball: { kind: 'dynamic', shapes: [{ shape: 'ball', contact_material: 'leather' }], pose: { pos: [0, 3, 0] }, mass: 0.43 },
    },
    checkpoint: { every: 60 },
    outputs: { ball: { from: 'ball', read: 'pose', to: 'items/ball/at' } },
  });
  return sceneDoc(DOCS.falling, 'A ball that falls for a second', '1s', {
    cam: camera([0, 2, 8], [0, 1, 0]),
    ball: markBox([0.22, 0.22, 0.22]),
  }, { requires: { modules: { scene3d: '^1' } }, worlds: { [WORLD]: field } });
}

export function appStepHashes(bin: string, evidence: string, document: JsonObject, out: string, what: string): string[] {
  const doc = String(document['id']);
  const calls = [present(doc, document), { call: 'physics_bake', doc, world: WORLD, track: [] }, webExport(doc, out)];
  const r = runShow(bin, scenarioOf({ evidence, docs: [doc], calls }), what);
  presented(r[0], what);
  const baked = obj(r[1], `${what}: physics_bake`);
  expect(baked['ok'], `${what}: physics_bake answers the world's bake: ${show(baked)}`).toBe(true);
  const hashes = arr(baked['step_hashes'], `${what}: physics_bake.step_hashes`).map((v, i) => str(v, `${what}: step_hashes[${i}]`));
  expect(hashes.length, `${what}: the app's bake holds a hash for each of steps 0 to ${SPAN_STEPS}`).toBe(SPAN_STEPS + 1);
  webReceiptOf(r[2], `${what}: the web export`);
  return hashes;
}

export function lastStepFailures(where: string, p: Probe, app: string[]): string[] {
  if (p.step !== SPAN_STEPS) return [`${where}: probe().step is ${p.step}, not the last step ${SPAN_STEPS}`];
  const got = p.step_hash[WORLD];
  return got === app[SPAN_STEPS] ? [] : [`${where}: step ${SPAN_STEPS}: the world ${WORLD}'s step hash is ${String(got)} in the player, ${app[SPAN_STEPS]} in the app`];
}
