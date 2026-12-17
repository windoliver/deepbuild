import { describe, expect, it } from 'vitest';
import {
  PLAIN_LOOK, SHOW_SKY, failsNaming, frameAt, framesOf, none, orthoCamera, readIds, readLinear, requireMetal, sessionDoc, sun, useDir, useGpu,
  view3dCall, writeJson, type Ids, type JsonObject, type Linear,
} from '../428/helpers.ts';
import {
  apply, decodePng, det, fromSrgb, imageBytes, list, nodeName, orthoPoint, orthoProject, trace, traceable, worlds,
  type Image, type Ortho, type Rgb, type Traced,
} from '../428/reference.ts';
import { AC2, ASSET, NEGATIVE_SCALE, disk, fetchByHash, importIds, probeCall, probeEntry, runGpu, sceneItem, type Fetched } from './helpers.ts';

const bin = useGpu();
const dir = useDir();

const VIEW: Ortho = { target: [0, 0, 0], viewWidth: 11.2, size: [560, 480] };
const SPHERE_SHARE = 0.8;
const PANEL_SHARE = 0.6;
const RELATIVE = 0.03;
const FLOOR = 0.002;

interface Drawn { linear: Linear; ids: Ids; picked: (node: number) => string }

function drawNegativeScale(out: string, f: Fetched, planted?: string): Drawn {
  const doc = sessionDoc('ac2-negative-scale', VIEW.size, { cam: orthoCamera(VIEW), sky: SHOW_SKY, sun: sun(Math.PI, [0, 0, 0]), [ASSET]: sceneItem(f) });
  const view = view3dCall({
    doc: writeJson(out, 'ac2-negative-scale', doc), look: PLAIN_LOOK, size: VIEW.size, targets: ['linear', 'ids'], imports: true,
    assets: { [f.pin.sha256]: f.path }, licenses: { [f.pin.sha256]: f.pin.license },
  });
  const [probe, reply] = runGpu(bin(), out, [probeCall(f), view], planted);
  const ids = importIds(probeEntry(probe!, f), f);
  const frame = frameAt(framesOf(reply!, 'NegativeScaleTest'), 0, 'NegativeScaleTest');
  return {
    linear: readLinear(out, frame.linear, VIEW.size, 'NegativeScaleTest: linear'),
    ids: readIds(out, frame, 'NegativeScaleTest: ids'),
    picked: (node) => `${ASSET}#${ids.get(node) ?? `node ${node}`}`,
  };
}

const meanOf = (linear: Linear, pixels: [number, number][]): Rgb => {
  const sum: Rgb = [0, 0, 0];
  for (const [x, y] of pixels) { const c = linear.at(x, y); for (let k = 0; k < 3; k++) sum[k] = sum[k]! + c[k]!; }
  return sum.map((s) => s / Math.max(pixels.length, 1)) as Rgb;
};
const differs = (a: Rgb, b: Rgb): boolean => [0, 1, 2].some((k) => Math.abs(a[k]! - b[k]!) > RELATIVE * Math.max(a[k]!, b[k]!) + FLOOR);
const shown3 = (c: readonly number[]): string => `(${c.map((v) => v.toFixed(4)).join(', ')})`;

function misplaced(d: Drawn, node: number, pixels: [number, number][]): string[] {
  return pixels.map(([x, y]) => d.ids.at(x, y)).filter((id) => id !== d.picked(node)).map((id) => id ?? 'nothing');
}

function sphereFailures(f: Fetched, d: Drawn): string[] {
  const g = f.gltf;
  const world = worlds(g);
  const nodes = list(g, 'nodes');
  const failures: string[] = [];
  const parents = [...world.keys()].filter((i) => ((nodes[i]!['children'] as number[] | undefined) ?? []).length === 2);
  expect(parents.length, 'NegativeScaleTest holds three sphere pairs, each a parent of two spheres').toBe(3);
  for (const parent of parents) {
    const children = nodes[parent]!['children'] as number[];
    const mirrored = children.find((c) => det(world.get(c)!) < 0);
    const twin = children.find((c) => det(world.get(c)!) > 0);
    expect(mirrored !== undefined && twin !== undefined, `${nodeName(g, parent)} holds one mirrored sphere and its unmirrored twin`).toBe(true);
    const mesh = list(g, 'meshes')[nodes[mirrored!]!['mesh'] as number]!;
    const position = ((mesh['primitives'] as JsonObject[])[0]!['attributes'] as JsonObject)['POSITION'] as number;
    const radius = Math.max(...(list(g, 'accessors')[position]!['max'] as number[]).map(Math.abs)) * Math.cbrt(Math.abs(det(world.get(mirrored!)!)));
    const placeOf = (node: number) => {
      const centre = apply(world.get(node)!, [0, 0, 0]);
      const [cx, cy] = orthoProject(VIEW, centre);
      return { centre, pixels: disk(cx, cy, SPHERE_SHARE * radius * (VIEW.size[0] / VIEW.viewWidth)) };
    };
    const m = placeOf(mirrored!);
    const t = placeOf(twin!);
    for (const [node, place] of [[mirrored!, m], [twin!, t]] as const) {
      const wrong = misplaced(d, node, place.pixels);
      if (wrong.length) failures.push(`${nodeName(g, node)}${node === mirrored ? ', mirrored,' : ''} doesn't show at its world place (${place.centre.slice(0, 2).map((v) => v.toFixed(2)).join(', ')}): ${wrong.length} of ${place.pixels.length} pixels within ${SPHERE_SHARE} of its radius show ${[...new Set(wrong)].slice(0, 4).join(', ')}`);
    }
    const ours = meanOf(d.linear, m.pixels);
    const theirs = meanOf(d.linear, t.pixels);
    if (differs(ours, theirs)) failures.push(`${nodeName(g, mirrored!)}, mirrored, shades ${shown3(ours)} where its unmirrored twin ${nodeName(g, twin!)} shades ${shown3(theirs)} (mean linear over ${SPHERE_SHARE} of their radius)`);
  }
  return failures;
}

interface Panel { row: 'top' | 'middle'; column: number; x: [number, number]; y: [number, number] }

function checkPanels(tr: Traced, g: Fetched['gltf']): Panel[] {
  const images = list(g, 'images');
  const textured = new Set([...tr.materials.values()].filter((m) => !m.doubleSided && m.baseTexture && images[m.baseTexture.image]?.['name'] === 'CheckAndX').map((m) => m.index));
  const points = tr.tris.filter((t) => textured.has(t.material)).flatMap((t) => t.p);
  const steps = (k: 0 | 1): number[] => [...new Set(points.map((p) => Math.round(p[k] * 100) / 100))].sort((a, b) => a - b);
  const xs = steps(0);
  const ys = steps(1);
  expect([xs.length, ys.length], 'the single-sided checks-and-X planes stand in three columns and two rows').toEqual([6, 4]);
  const panels: Panel[] = [];
  for (const [row, y] of [['top', [ys[2]!, ys[3]!]], ['middle', [ys[0]!, ys[1]!]]] as const) {
    for (let c = 0; c < 3; c++) panels.push({ row, column: c + 1, x: [xs[2 * c]!, xs[2 * c + 1]!], y: [y[0], y[1]] });
  }
  return panels;
}

const texel = (im: Image, u: number, v: number): Rgb => {
  const wrap = (a: number, n: number): number => ((Math.floor(a * n) % n) + n) % n;
  const o = (wrap(v, im.height) * im.width + wrap(u, im.width)) * 4;
  return [fromSrgb(im.rgba[o]!), fromSrgb(im.rgba[o + 1]!), fromSrgb(im.rgba[o + 2]!)];
};

function planeFailures(f: Fetched, d: Drawn): string[] {
  const g = f.gltf;
  const tr = traceable(g);
  const panels = checkPanels(tr, g);
  const decoded = new Map<number, Image>();
  const imageOf = (i: number): Image => { if (!decoded.has(i)) decoded.set(i, decodePng(imageBytes(g, i))); return decoded.get(i)!; };
  const k = VIEW.size[0] / VIEW.viewWidth;
  const failures: string[] = [];
  const drawn = new Map<string, Rgb>();
  for (const p of panels) {
    const inset = ((1 - PANEL_SHARE) / 2) * (p.x[1] - p.x[0]);
    const [x0, y0] = orthoProject(VIEW, [p.x[0] + inset, p.y[1] - inset, 0]);
    const [x1, y1] = orthoProject(VIEW, [p.x[1] - inset, p.y[0] + inset, 0]);
    const pixels: [number, number][] = [];
    for (let y = Math.ceil(y0); y < Math.floor(y1); y++) for (let x = Math.ceil(x0); x < Math.floor(x1); x++) pixels.push([x, y]);
    expect(pixels.length, `the ${p.row} row's panel ${p.column} covers pixels at ${k} px per metre`).toBeGreaterThan(100);
    const albedo: Rgb = [0, 0, 0];
    const wrongIds: string[] = [];
    const expected = new Set<number>();
    for (const [x, y] of pixels) {
      const o = orthoPoint(VIEW, x + 0.5, y + 0.5, 50);
      const hit = trace(tr, o, [0, 0, -1], (h) => h.front || tr.materials.get(h.tri.material)!.doubleSided);
      expect(hit, `a ray at pixel (${x}, ${y}) of the ${p.row} row's panel ${p.column} meets the sample`).not.toBeNull();
      const m = tr.materials.get(hit!.tri.material)!;
      const base = m.lobes.base;
      const c = m.baseTexture ? texel(imageOf(m.baseTexture.image), hit!.uv[m.baseTexture.uv]![0], hit!.uv[m.baseTexture.uv]![1]) : ([1, 1, 1] as Rgb);
      for (let ch = 0; ch < 3; ch++) albedo[ch] = albedo[ch]! + (base[ch]! * c[ch]!) / pixels.length;
      expected.add(hit!.tri.node);
      const id = d.ids.at(x, y);
      if (id !== d.picked(hit!.tri.node)) wrongIds.push(`${id ?? 'nothing'} where ${nodeName(g, hit!.tri.node)} faces the camera`);
    }
    const names = [...expected].map((n) => nodeName(g, n)).join(' and ');
    if (wrongIds.length) failures.push(`the ${p.row} row's panel ${p.column} (${names}): ${wrongIds.length} of ${pixels.length} pixels show ${[...new Set(wrongIds)].slice(0, 3).join('; ')}`);
    const mean = meanOf(d.linear, pixels);
    drawn.set(`${p.row}${p.column}`, mean);
    if ((mean[1] > mean[0]) !== (albedo[1] > albedo[0])) {
      failures.push(`the ${p.row} row's panel ${p.column} (${names}) draws ${shown3(mean)}, ${mean[1] > mean[0] ? 'more green than red' : 'more red than green'}, where the face toward the camera carries texels of mean albedo ${shown3(albedo)}`);
    }
  }
  for (let c = 1; c <= 3; c++) {
    const middle = drawn.get(`middle${c}`)!;
    const top = drawn.get(`top${c}`)!;
    if (differs(middle, top)) failures.push(`the middle row's panel ${c} shades ${shown3(middle)} where the unmirrored panel above it shades ${shown3(top)}`);
  }
  return failures;
}

async function negativeScaleFailures(planted?: string): Promise<string[]> {
  const out = dir();
  const f = await fetchByHash(NEGATIVE_SCALE, out);
  const d = drawNegativeScale(out, f, planted);
  const failures = [...sphereFailures(f, d), ...planeFailures(f, d)];
  console.log(`${AC2} NegativeScaleTest${planted ? ` --planted ${planted}` : ''}: ${failures.length} failures${failures.map((x) => `\n  ${x}`).join('')}`);
  return failures;
}

describe(`${AC2} NegativeScaleTest`, () => {
  it(`${AC2} NegativeScaleTest fetched by hash and never committed: each mirrored sphere shows at its world place and shades as its unmirrored twin, and the single-sided planes show their front faces and cull their back faces`, async () => {
    requireMetal();
    none(await negativeScaleFailures(), 'NegativeScaleTest keeps its mirrored parts\' front faces outward');
  }, 1_800_000);

  it(`${AC2} a planted renderer that winds mirrored parts without their determinant fails, naming the mirrored plane`, async () => {
    requireMetal();
    failsNaming(await negativeScaleFailures('winding_ignores_determinant'), ['NegativeScaleFront'], '--planted winding_ignores_determinant');
  }, 1_800_000);
});
