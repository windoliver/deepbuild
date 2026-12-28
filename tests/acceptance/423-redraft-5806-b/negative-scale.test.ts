import { describe, expect, it } from 'vitest';
import { SHOW_SKY, failsNaming, none, readIds, readLinear, requireMetal, sun, useDir, useGpu, type Ids, type Linear } from '../428/helpers.ts';
import { decodePng, det, fromSrgb, imageBytes, list, orthoPoint, orthoProject, trace, traceable, worlds, type Image, type Ortho } from '../428/reference.ts';
import { AC2, ASSET, NEGATIVE_SCALE, RUN_TIMEOUT, drawSample, fetchByHash, importIds, nodeNamed, type Fetched } from './helpers.ts';

const bin = useGpu();
const dir = useDir();

const VIEW: Ortho = { target: [0, 0, 0], viewWidth: 10, size: [1000, 900] };
const SPHERE_TWINS: [string, string][] = [['NotShinyMinus1', 'NotShiny1'], ['Shiny1', 'ShinyMinus1'], ['Dark1', 'DarkMinus1']];
const PLANES = ['PositiveScaleTest', 'NegativeScaleBack', 'NegativeScaleFront'];
const TOLERANCE = 0.01;

type Tint = 'green' | 'red' | 'neither';
const tintOf = (c: readonly number[]): Tint =>
  c[1]! > 0.05 && c[1]! > 4 * c[0]! && c[1]! > 4 * c[2]! ? 'green' : c[0]! > 0.05 && c[0]! > 4 * c[1]! && c[0]! > 4 * c[2]! ? 'red' : 'neither';

function texelTint(image: Image, u: number, v: number): Tint | null {
  const cx = Math.floor(u * image.width); const cy = Math.floor(v * image.height);
  let tint: Tint | null = null;
  for (let y = cy - 2; y <= cy + 2; y++) for (let x = cx - 2; x <= cx + 2; x++) {
    const o = (Math.min(Math.max(y, 0), image.height - 1) * image.width + Math.min(Math.max(x, 0), image.width - 1)) * 4;
    const t = tintOf([fromSrgb(image.rgba[o]!), fromSrgb(image.rgba[o + 1]!), fromSrgb(image.rgba[o + 2]!)]);
    if (tint !== null && t !== tint) return null;
    tint = t;
  }
  return tint;
}

function pixelsOf(ids: Ids, id: string): [number, number][] {
  const out: [number, number][] = [];
  for (let y = 0; y < ids.height; y++) for (let x = 0; x < ids.width; x++) if (ids.at(x, y) === id) out.push([x, y]);
  return out;
}

const insideBy2 = (ids: Ids, id: string, x: number, y: number): boolean => {
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (ids.at(x + dx, y + dy) !== id) return false;
  return true;
};

function sphereFailures(f: Fetched, linear: Linear, ids: Ids): string[] {
  const g = f.gltf; const w = worlds(g); const idOf = importIds(g);
  const failures: string[] = [];
  for (const [mirroredName, twinName] of SPHERE_TWINS) {
    const m = nodeNamed(g, mirroredName); const t = nodeNamed(g, twinName);
    expect(det(w.get(m)!), `${mirroredName}'s world transform mirrors it`).toBeLessThan(0);
    expect(det(w.get(t)!), `${twinName}'s world transform doesn't mirror it`).toBeGreaterThan(0);
    const mid = `${ASSET}#${idOf.get(m)}`; const tid = `${ASSET}#${idOf.get(t)}`;
    const place = orthoProject(VIEW, [w.get(m)![0][3], w.get(m)![1][3], w.get(m)![2][3]]);
    const twinPlace = orthoProject(VIEW, [w.get(t)![0][3], w.get(t)![1][3], w.get(t)![2][3]]);
    const shown = pixelsOf(ids, mid); const twinShown = pixelsOf(ids, tid);
    if (shown.length === 0 || twinShown.length === 0) { failures.push(`${mid} (${shown.length} px) or its unmirrored twin ${tid} (${twinShown.length} px) isn't drawn`); continue; }
    const centroid = [0, 1].map((k) => shown.reduce((s, p) => s + p[k]! + 0.5, 0) / shown.length);
    if (Math.abs(centroid[0]! - place[0]) > 1 || Math.abs(centroid[1]! - place[1]) > 1) {
      failures.push(`${mid} shows centred at (${centroid.map((c) => c.toFixed(1)).join(', ')}) px, not at its world place (${place.map((c) => c.toFixed(1)).join(', ')}) px`);
    }
    if (Math.abs(shown.length - twinShown.length) > 0.01 * twinShown.length) failures.push(`${mid} covers ${shown.length} px where its unmirrored twin ${tid} covers ${twinShown.length} px`);
    const dx = Math.round(twinPlace[0] - place[0]); const dy = Math.round(twinPlace[1] - place[1]);
    let judged = 0; let off = 0; let worst = '';
    let worstBy = 0;
    for (const [x, y] of shown) {
      if (!insideBy2(ids, mid, x, y) || !insideBy2(ids, tid, x + dx, y + dy)) continue;
      judged++;
      const a = linear.at(x, y); const b = linear.at(x + dx, y + dy);
      const by = Math.max(...[0, 1, 2].map((c) => Math.abs(a[c]! - b[c]!) / Math.max(b[c]!, 0.02)));
      if (by > TOLERANCE) off++;
      if (by > worstBy) { worstBy = by; worst = `(${x}, ${y}) reads ${a.map((v) => v.toFixed(4)).join(', ')}, its twin ${b.map((v) => v.toFixed(4)).join(', ')}`; }
    }
    if (judged < 1000) failures.push(`${mid}: only ${judged} pixels lie 2 px inside both it and its twin ${tid}`);
    if (off > 0) failures.push(`${mid}: ${off} of ${judged} pixels shade off its unmirrored twin ${tid} by more than 1%, worst ${(worstBy * 100).toFixed(1)}% at ${worst}`);
  }
  return failures;
}

function planeFailures(f: Fetched, linear: Linear): string[] {
  const g = f.gltf; const tr = traceable(g);
  const planes = new Map(PLANES.map((n) => [nodeNamed(g, n), n]));
  const materials = new Set<number>();
  for (const ni of planes.keys()) for (const p of list(g, 'meshes')[list(g, 'nodes')[ni]!['mesh'] as number]!['primitives'] as { material: number }[]) materials.add(p.material);
  expect(materials.size, 'the three planes share one single-sided material').toBe(1);
  const mi = [...materials][0]!;
  expect(tr.materials.get(mi)!.doubleSided, 'the planes are single-sided').toBe(false);
  const tex = ((list(g, 'materials')[mi]!['pbrMetallicRoughness'] as { baseColorTexture: { index: number } }).baseColorTexture.index);
  const image = decodePng(imageBytes(g, list(g, 'textures')[tex]!['source'] as number));
  const frontAt = (px: number, py: number) => trace(tr, orthoPoint(VIEW, px, py, 1000), [0, 0, -1], (h) => h.front || tr.materials.get(h.tri.material)!.doubleSided);
  const corners = tr.tris.filter((t) => planes.has(t.node)).flatMap((t) => t.p.map((p) => orthoProject(VIEW, p)));
  const [x0, x1] = [Math.floor(Math.min(...corners.map((c) => c[0]))), Math.ceil(Math.max(...corners.map((c) => c[0])))];
  const [y0, y1] = [Math.floor(Math.min(...corners.map((c) => c[1]))), Math.ceil(Math.max(...corners.map((c) => c[1])))];
  const groups = new Map<string, { judged: number; off: number; red: number }>();
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const h = frontAt(x + 0.5, y + 0.5);
    if (!h || !planes.has(h.tri.node)) continue;
    if (![[-2, -2], [2, -2], [-2, 2], [2, 2]].every(([ex, ey]) => frontAt(x + 0.5 + ex!, y + 0.5 + ey!)?.tri.node === h.tri.node)) continue;
    const want = texelTint(image, h.uv[0]![0], h.uv[0]![1]);
    if (want === null) continue;
    const got = tintOf(linear.at(x, y));
    const key = `${planes.get(h.tri.node)}'s front face at x ≈ ${(Math.round(h.p[0] / 1.9) * 1.9).toFixed(1)} m, y ≈ ${h.p[1] < 2.1 ? '1.5' : '2.7'} m`;
    const e = groups.get(key) ?? { judged: 0, off: 0, red: 0 };
    e.judged++;
    if (got !== want) e.off++;
    if (got === 'red' && want !== 'red') e.red++;
    groups.set(key, e);
  }
  const failures: string[] = [];
  for (const [key, e] of groups) if (e.off > 0) failures.push(`${key}: ${e.off} of ${e.judged} pixels don't show the front face's texel, ${e.red} of them red as the X its back face carries`);
  for (const n of PLANES) if (![...groups.keys()].some((k) => k.startsWith(`${n}'s`))) failures.push(`${n}: no pixel shows its front face where the file puts it`);
  return failures;
}

async function negativeScaleFailures(planted?: string): Promise<string[]> {
  requireMetal();
  const out = dir();
  const f = await fetchByHash(NEGATIVE_SCALE, out);
  const { drawn } = drawSample(bin(), out, f, VIEW, { sky: SHOW_SKY, sun: sun(Math.PI, [-30, 30, 0]) }, ['linear', 'ids'], planted);
  const linear = readLinear(out, drawn.frame.linear, VIEW.size, 'NegativeScaleTest: linear');
  const ids = readIds(out, drawn.frame, 'NegativeScaleTest: ids');
  return [...sphereFailures(f, linear, ids), ...planeFailures(f, linear)];
}

describe(`${AC2} NegativeScaleTest`, () => {
  it(`${AC2} NegativeScaleTest, fetched by hash on first use and never committed: each mirrored sphere shows at its world place and shades as its unmirrored twin within 1%, and the single-sided planes show their front faces and cull their back faces`, async () => {
    none(await negativeScaleFailures(), 'NegativeScaleTest drawn orthographically from +Z');
  }, RUN_TIMEOUT);

  it(`${AC2} a planted renderer that winds faces without the world determinant fails, naming each mirrored sphere and the mirrored plane`, async () => {
    failsNaming(await negativeScaleFailures('winding_ignores_determinant'), ['Not Shiny Parent/NotShinyMinus1', 'Shiny Parent/Shiny1', 'Dark Parent/Dark1', 'NegativeScaleFront'], 'winding_ignores_determinant');
  }, RUN_TIMEOUT);
});
