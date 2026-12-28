import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, BASE_GOLDENS, type Box, GOLDENS, type Image, type JsonObject, type JsonValue, PACKS, SCENE, SHA, arr, baseReleaseDeepGpu, film2d, flatLook, frameAt,
  hex, isObject, maxDiff, none, obj, packLooks, pixel, readFinal, readJson, releaseDeepGpu, requireGpu, runGpu, shown, str, useOut,
} from './helpers.ts';

const out = useOut();
const BASE_SENTENCE = 'A shape drawn over an ink in 2D does not knock it out: the ink lays its whole shape, so paper-colored shapes in front of it take its color';
const FRAME = 30;
const CABIN_OVER_CANAL: Box = [990, 740, 125, 70];
const MILL_FOOT_OVER_DYKE: Box = [410, 580, 165, 70];
const LEAST_CHANGED = 50;

const said = (s: string): boolean => s === BASE_SENTENCE || /knock/i.test(s) || /prints? through/i.test(s) || /in front of it take/i.test(s);

describe(`${AC[3]} print@1's 2D goldens change only where an unseparated shape lies over an ink, and the limits drop print-through`, () => {
  it(`${AC[3]} each print@1 look's limits drop the sentence about print-through and keep at least one limit`, () => {
    const looks = packLooks();
    expect(Object.keys(looks).length, 'print@1 has its fourteen looks').toBe(14);
    none(Object.entries(looks).flatMap(([id, look]) => {
      const limits = arr(obj(look, id)['limits'], `${id}.limits`).map((s, i) => str(s, `${id}.limits[${i}]`));
      return [
        ...(limits.length ? [] : [`${id} states no limits`]),
        ...limits.filter(said).map((s) => `${id}'s limits still hold the sentence about print-through: ${JSON.stringify(s)}`),
      ];
    }), `${AC[3]} the limits`);
  });

  it(`${AC[3]} print@1's fourteen 2D goldens were recorded again, once, on the reference Mac the base's were, and its 3D goldens are the base's`, () => {
    const base = BASE_GOLDENS();
    const ids = Object.keys(packLooks());
    const prints = new Set<string>();
    none(ids.flatMap((id) => {
      const problems: string[] = [];
      const base3d = obj(base[`${id}.3d`], `the base's ${id}.3d golden`);
      const now3d = readJson(join(GOLDENS, `${id}.3d.golden.json`));
      if (JSON.stringify(now3d) !== JSON.stringify(base3d)) problems.push(`${id}.3d.golden.json changed from the base's: ${shown(now3d)}`);
      const base2d = obj(base[`${id}.2d`], `the base's ${id}.2d golden`);
      const now2d = obj(readJson(join(GOLDENS, `${id}.2d.golden.json`)), `${id}.2d.golden.json`);
      if (now2d['fixture'] !== `${id}.2d`) problems.push(`${id}.2d.golden.json names the fixture ${shown(now2d['fixture'])}`);
      if (typeof now2d['pixels'] !== 'string' || !SHA.test(now2d['pixels'])) problems.push(`${id}.2d.golden.json holds no pixel hash: ${shown(now2d['pixels'])}`);
      if (now2d['pixels'] === base2d['pixels']) problems.push(`${id}.2d.golden.json holds the base's pixels ${String(base2d['pixels'])}: it was not recorded again`);
      const gpu = isObject(now2d['fingerprint']) ? now2d['fingerprint']['gpu'] : undefined;
      const baseGpu = obj(base2d['fingerprint'], `the base's ${id}.2d fingerprint`)['gpu'];
      if (gpu !== baseGpu) problems.push(`${id}.2d.golden.json was recorded on ${shown(gpu)}, not the reference Mac the base's goldens were (${shown(baseGpu)})`);
      prints.add(JSON.stringify(now2d['fingerprint']));
      return problems;
    }), `${AC[3]} the goldens`);
    expect([...prints], 'the fourteen 2D goldens were recorded in one sitting, under one fingerprint').toHaveLength(1);
  });

  it(`${AC[3]} each print@1 look's 2D frame of the shared scene changes from the merge base's only where a shape in an unseparated role lies over an ink`, () => {
    requireGpu();
    const looks = packLooks();
    const ids = Object.keys(looks);
    const film = obj(obj(readJson(SCENE), 'the scene')['2d'], 'the scene\'s 2D film');
    const items = Object.values(obj(film['items'], 'the 2D film\'s items')).map((v, i) => obj(v, `items[${i}]`));
    const separatedOf = (id: string): Set<string> => new Set(arr(obj(looks[id], id)['separations'], `${id}.separations`).map((s, i) => str(obj(s, `${id}.separations[${i}]`)['role'], `${id}.separations[${i}].role`)));
    const sets = new Map(ids.map((id) => [[...separatedOf(id)].sort().join(','), separatedOf(id)]));
    const at = { fps: 30, from: FRAME, frames: 1, capture: [FRAME] };
    const scenes = ids.map((id) => film2d(film, id, { packs: PACKS, ...at }));
    const MASK = flatLook('mask-3890', { ground: '#ffffff', mask: '#000000' });
    const maskCalls = [...sets.values()].flatMap((separated) => [film2d(inkMask(film, items, separated), MASK, at), film2d(overMask(film, items, separated), MASK, at)]);

    const change = releaseDeepGpu();
    const base = baseReleaseDeepGpu();
    const now = runGpu(change, out(), [...scenes, ...maskCalls]);
    const then = runGpu(base.bin, out(), scenes);
    const masks = new Map<string, Uint8Array>();
    [...sets.keys()].forEach((key, k) => {
      const n = ids.length + 2 * k;
      const ink = readFinal(out(), frameAt(now[n]!, FRAME, `the ink mask ${key}`), `the ink mask ${key}`);
      const over = readFinal(out(), frameAt(now[n + 1]!, FRAME, `the over mask ${key}`), `the over mask ${key}`);
      masks.set(key, both(ink, over));
    });

    const problems: string[] = [];
    ids.forEach((id, k) => {
      const scene = readFinal(out(), frameAt(now[k]!, FRAME, `look ${id} on the change`), `look ${id} on the change`);
      const before = readFinal(out(), frameAt(then[k]!, FRAME, `look ${id} on the merge base ${base.sha.slice(0, 12)}`), `look ${id} on the merge base`);
      const near = dilate(masks.get([...separatedOf(id)].sort().join(','))!, scene.width, scene.height, reach(obj(looks[id], id)));
      let outside = 0; const named: string[] = [];
      const inArea = [0, 0];
      for (let y = 0; y < scene.height; y++) for (let x = 0; x < scene.width; x++) {
        const a = pixel(scene, x, y); const b = pixel(before, x, y);
        if (maxDiff(a, b) <= 1) continue;
        if (!near[y * scene.width + x]) { outside++; if (named.length < 4) named.push(`(${x}, ${y}) is ${hex(a)}, was ${hex(b)}`); }
        [CABIN_OVER_CANAL, MILL_FOOT_OVER_DYKE].forEach(([bx, by, bw, bh], j) => { if (x >= bx && x < bx + bw && y >= by && y < by + bh) inArea[j]!++; });
      }
      if (outside) problems.push(`look ${id}: ${outside} pixels changed from the merge base where no shape in an unseparated role lies over an ink: ${named.join(', ')}`);
      if (inArea[0]! < LEAST_CHANGED) problems.push(`look ${id}: the barge's cabin still takes the canal's ink: ${inArea[0]} pixels of [${CABIN_OVER_CANAL.join(', ')}] changed from the merge base, not at least ${LEAST_CHANGED}`);
      if (inArea[1]! < LEAST_CHANGED) problems.push(`look ${id}: the mill's foot still takes the dyke's ink: ${inArea[1]} pixels of [${MILL_FOOT_OVER_DYKE.join(', ')}] changed from the merge base, not at least ${LEAST_CHANGED}`);
    });
    none(problems, `${AC[3]} where the 2D frames change from the merge base ${base.sha.slice(0, 12)}`);
  });
});

const roleOf = (item: JsonObject): string | undefined => {
  const paint = isObject(item['params']) && isObject(item['params']['paint']) ? item['params']['paint'] : undefined;
  const fill = paint && isObject(paint['fill']) ? paint['fill']['role'] : undefined;
  const stroke = paint && isObject(paint['stroke']) ? paint['stroke']['role'] : undefined;
  return typeof fill === 'string' ? fill : typeof stroke === 'string' ? stroke : undefined;
};

function withItems(film: JsonObject, items: JsonObject[]): JsonObject {
  const kept = new Set(items.map((i) => String(i['id'])));
  const channels = Object.fromEntries(Object.entries(isObject(film['channels']) ? film['channels'] : {}).filter(([, c]) => {
    const target = isObject(c) ? String(c['target']) : '';
    return kept.has(target.split('/')[1] ?? '');
  }));
  return { ...film, items: Object.fromEntries(items.map((i) => [String(i['id']), i])), channels };
}


function masked(item: JsonObject): JsonObject {
  return JSON.parse(JSON.stringify(item).replace(/"role":"[^"]*"/g, '"role":"mask"')) as JsonObject;
}

function inkMask(film: JsonObject, items: JsonObject[], separated: Set<string>): JsonObject {
  return withItems(film, items.filter((i) => roleOf(i) === undefined || separated.has(roleOf(i)!)).map(masked));
}

function overMask(film: JsonObject, items: JsonObject[], separated: Set<string>): JsonObject {
  const firstInk = items.filter((i) => separated.has(roleOf(i) ?? '')).map((i) => String(i['order'])).sort()[0] ?? '~';
  return withItems(film, items.filter((i) => roleOf(i) === undefined || (!separated.has(roleOf(i)!) && String(i['order']) > firstInk)).map(masked));
}

function both(ink: Image, over: Image): Uint8Array {
  const m = new Uint8Array(ink.width * ink.height);
  const marked = (img: Image, x: number, y: number): boolean => Math.min(...pixel(img, x, y)) < 250;
  for (let y = 0; y < ink.height; y++) for (let x = 0; x < ink.width; x++) m[y * ink.width + x] = marked(ink, x, y) && marked(over, x, y) ? 1 : 0;
  return m;
}

const px = (v: JsonValue | undefined): number => (typeof v === 'number' ? v : typeof v === 'string' ? Number.parseFloat(v) || 0 : 0);

function reach(look: JsonObject): number {
  const shift = Math.max(0, ...arr(look['separations'], 'separations').map((s) => {
    const o = obj(s, 'separation')['offset'];
    if (Array.isArray(o)) return Math.hypot(px(o[0]), px(o[1]));
    if (isObject(o)) return px(o['jitter']) * Math.SQRT2;
    return 0;
  }));
  const wear = (Array.isArray(look['finish']) ? look['finish'] : []).map((f) => (isObject(f) && isObject(f['print_wear']) ? px(f['print_wear']['weave']) : 0));
  return Math.ceil(shift) + Math.ceil(Math.max(0, ...wear)) + 3;
}

function dilate(m: Uint8Array, w: number, h: number, r: number): Uint8Array {
  const across = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    let last = -Infinity;
    for (let x = 0; x < w; x++) { if (m[y * w + x]) last = x; if (x - last <= r) across[y * w + x] = 1; }
    last = Infinity;
    for (let x = w - 1; x >= 0; x--) { if (m[y * w + x]) last = x; if (last - x <= r) across[y * w + x] = 1; }
  }
  const done = new Uint8Array(w * h);
  for (let x = 0; x < w; x++) {
    let last = -Infinity;
    for (let y = 0; y < h; y++) { if (across[y * w + x]) last = y; if (y - last <= r) done[y * w + x] = 1; }
    last = Infinity;
    for (let y = h - 1; y >= 0; y--) { if (across[y * w + x]) last = y; if (last - y <= r) done[y * w + x] = 1; }
  }
  return done;
}

