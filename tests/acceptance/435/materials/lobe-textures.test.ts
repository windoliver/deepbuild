import { describe, it } from 'vitest';
import {
  DARK_SKY, FURNACE_SKY, PLAIN_LOOK, SAMPLE_VIEWS, arr, box, failsNaming, frameAt, framesOf, inconclusive, insideAt, isObject, none, obj, orthoCamera, readIds, readLinear,
  requireMetal, sceneAsset, sessionDoc, shown, sun, unlit, useDir, useGpu, view3dCall, writeJson, type JsonObject, type SampleView,
} from '../../428/helpers.ts';
import { list, quad, traceable, type Ortho, type Tri, type V3 } from '../../428/reference.ts';
import {
  AC, droppedOf, imageSha, importIds, importOf, khronos, lobeTextures, probe, probeProblems, refusal, runGpu, type Khronos, type Planted, type SampleName,
} from './helpers.ts';
import { baseTextures, decodedImages, lobeReference, type LobePixel, type LobeSetup } from './lobes.ts';

const bin = useGpu();
const dir = useDir();
const SIX: SampleName[] = ['IridescenceLamp', 'AnisotropyBarnLamp', 'SpecularTest', 'AttenuationTest', 'TransmissionTest', 'SheenChair'];
const PIXELS = 20;
const SRGB_OUTPUTS = new Set(['sheen_color', 'specular_color']);

const VIEW_WIDTH: Partial<Record<SampleName, number>> = { IridescenceLamp: 0.1, AnisotropyBarnLamp: 0.08, TransmissionTest: 0.6 };
type Light = 'sun' | 'backlit' | 'furnace';
interface Plan { view: Ortho; light: Light; judged: Set<number>; backdrop: Tri[]; backdropZ: number }
function plan(f: Khronos): Plan {
  const g = f.gltf;
  const lobe = new Set(lobeTextures(g).map((t) => t.material));
  const extended = new Set(list(g, 'materials').flatMap((m, i) => (isObject(m['extensions']) && Object.keys(m['extensions']).some((k) => k.startsWith('KHR_materials_') && k !== 'KHR_materials_emissive_strength') ? [i] : [])));
  const candidates = lobe.size ? lobe : extended;
  const tr = traceable(g);
  const transmissive = new Set([...candidates].filter((i) => (tr.materials.get(i)?.transmission ?? 0) > 0));
  const judged = transmissive.size === candidates.size ? transmissive : new Set([...candidates].filter((i) => !transmissive.has(i)));
  const mirrors = [...judged].every((i) => { const l = tr.materials.get(i)!.lobes; return l.roughness === 0 && l.metallic === 0 && l.base.every((c) => c === 0); });
  const light: Light = transmissive.size === candidates.size ? 'backlit' : mirrors ? 'furnace' : 'sun';
  const lo: V3 = [Infinity, Infinity, Infinity]; const hi: V3 = [-Infinity, -Infinity, -Infinity];
  for (const t of tr.tris) for (const p of t.p) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k]!, p[k]!); hi[k] = Math.max(hi[k]!, p[k]!); }
  const area = (t: Tri): number => Math.abs((t.p[1][0] - t.p[0][0]) * (t.p[2][1] - t.p[0][1]) - (t.p[2][0] - t.p[0][0]) * (t.p[1][1] - t.p[0][1]));
  const big = tr.tris.filter((t) => judged.has(t.material) && t.n[0][2] > 0.5).reduce<Tri | null>((a, t) => (!a || area(t) > area(a) ? t : a), null);
  const centre = big ? [0, 1].map((k) => (big.p[0][k]! + big.p[1][k]! + big.p[2][k]!) / 3) : [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2];
  const tuned = (SAMPLE_VIEWS as Record<string, SampleView | undefined>)[f.sample.name]?.view;
  const width = VIEW_WIDTH[f.sample.name as SampleName];
  const view: Ortho = width ? { target: [centre[0]!, centre[1]!, 0], viewWidth: width, size: [960, 960] } : tuned ?? { target: [centre[0]!, centre[1]!, 0], viewWidth: Math.max(hi[0] - lo[0], hi[1] - lo[1]), size: [960, 960] };
  const backdropZ = tr.tris.filter((t) => judged.has(t.material)).reduce((z, t) => Math.min(z, t.p[0][2], t.p[1][2], t.p[2][2]), Infinity) - 0.01 * Math.max(hi[0] - lo[0], hi[1] - lo[1]);
  return { view, light, judged, backdropZ, backdrop: light === 'backlit' ? quad(-1e3, -1e3, 1e3, 1e3, backdropZ, -1, -1) : [] };
}

function sampleDoc(f: Khronos, p: Plan): JsonObject {
  const items: Record<string, JsonObject> = { cam: orthoCamera(p.view), sky: p.light === 'furnace' ? FURNACE_SKY : DARK_SKY, asset: sceneAsset(f.sha) };
  if (p.light === 'backlit') Object.assign(items, { backdrop_white: unlit([1, 1, 1]), backdrop: box([2e3, 2e3, 0.0001], [0, 0, p.backdropZ - 0.00005], 'backdrop_white') });
  if (p.light === 'sun') items['sun'] = sun(Math.PI, [0, 0, 0]);
  return sessionDoc(`lobes-${f.sample.name}`, p.view.size, items);
}

interface SampleChecked { render: string[]; roles: string[]; unjudged: string[] }
async function sampleProblems(out: string, name: SampleName, judge: boolean, planted?: Planted): Promise<SampleChecked> {
  const f = await khronos(name, out);
  const g = f.gltf;
  const p = plan(f);
  const lobes = lobeTextures(g);
  const materialName = (i: number): string => String(list(g, 'materials')[i]?.['name'] ?? i);
  const texturesOf = (i: number): string => lobes.filter((t) => t.material === i).map((t) => t.input).join(', ') || 'no lobe texture';
  const { entries } = probe(bin(), out, { [f.sha]: f.path }, planted);
  const render = probeProblems(entries[0]!, name);
  const call = { ...view3dCall({ doc: writeJson(out, `lobes-${name}`, sampleDoc(f, p)), look: PLAIN_LOOK, size: p.view.size, targets: ['linear', 'ids'], imports: true, assets: f.assets, licenses: f.licenses }), receipt: true };
  const [reply] = runGpu(bin(), out, [call], planted);
  const roles: string[] = [];
  const unjudged: string[] = [];
  const receiptMaps = isObject(reply!['receipt']) ? arr(reply!['receipt']['maps'], `${name}: receipt.maps`).map((m, i) => obj(m, `${name}: receipt.maps[${i}]`)) : [];
  for (const t of lobes) {
    const sha = imageSha(g, t.texture);
    const withSha = receiptMaps.filter((m) => m['sha256'] === sha);
    const byRole = withSha.filter((m) => Array.isArray(m['roles']) && (m['roles'].includes(t.output) || m['roles'].includes(t.input)));
    const entry = byRole[0] ?? (withSha.length === 1 ? withSha[0] : undefined);
    const at = `${name} material ${t.material} (${t.name}), texture ${t.input} (${sha})`;
    if (!entry) { roles.push(`${at}: the receipt's maps have no entry for it in its role ${t.output}: ${shown(reply!['receipt'] ?? null)}`); continue; }
    const srgb = String(entry['format']).endsWith('-srgb');
    if (srgb !== SRGB_OUTPUTS.has(t.output)) roles.push(`${at}: decoded as ${shown(entry['format'])}, but its role ${t.output} is ${SRGB_OUTPUTS.has(t.output) ? 'sRGB color' : 'linear data'}`);
  }
  const im = importOf(reply!, 'asset', name);
  if (typeof im === 'string') { render.push(im); return { render, roles, unjudged }; }
  for (const d of droppedOf(im.entry['dropped'])) {
    const mi = typeof d['material'] === 'number' ? d['material'] : -1;
    render.push(`${name} material ${shown(d['material'] ?? null)} (${mi >= 0 ? materialName(mi) : '?'}) is listed in dropped: ${shown(d['input'] ?? null)}`);
  }
  if (!judge) return { render, roles, unjudged };
  const refused = refusal(reply!);
  if (refused) { render.push(`${name} is not drawn: ${refused}`); return { render, roles, unjudged }; }
  const frame = frameAt(framesOf(reply!, name), 0, name);
  const linear = readLinear(out, frame.linear, p.view.size, `${name}: linear`);
  const picks = readIds(out, frame, `${name}: ids`);
  const ids = importIds(g);
  const tr = traceable(g, p.backdrop);
  const images = decodedImages(g);
  const textures = baseTextures(g, images);
  const setup: LobeSetup = { view: p.view, lights: p.light === 'sun' ? [{ toward: [0, 0, 1], illuminance: Math.PI, color: [1, 1, 1] }] : [], backdrop: p.backdrop, backdropColor: () => [1, 1, 1], furnace: p.light === 'furnace' };
  const nodeOf = new Map<string, number>([...ids].map(([i, id]) => [`asset#${id}`, i]));
  const candidates: [number, number][] = [];
  for (let y = 0; y < p.view.size[1]; y++) for (let x = 0; x < p.view.size[0]; x++) {
    const id = picks.at(x, y);
    if (id && nodeOf.has(id) && insideAt(picks, id, x, y, 2)) candidates.push([x, y]);
  }
  if (!candidates.length) { render.push(`${name}: no pixel of the sample is drawn in the ids target`); return { render, roles, unjudged }; }
  const order = candidates.map((c, i) => ({ c, k: (i * 2654435761) % 4294967296 })).sort((a, b) => a.k - b.k).map((e) => e.c);
  const share = Math.ceil(PIXELS / p.judged.size);
  const perMaterial = new Map<number, number>();
  const sampled: [number, number, LobePixel][] = []; const spare: [number, number, LobePixel][] = [];
  let tried = 0;
  for (const [x, y] of order) {
    if (sampled.length >= PIXELS || tried >= 4000) break;
    tried++;
    const r = lobeReference(g, tr, setup, images, textures, x, y);
    if (typeof r === 'string' || !p.judged.has(r.material) || Math.max(...r.value) < 0.02) continue;
    const n = perMaterial.get(r.material) ?? 0;
    if (n < share) { perMaterial.set(r.material, n + 1); sampled.push([x, y, r]); } else spare.push([x, y, r]);
  }
  sampled.push(...spare.slice(0, PIXELS - sampled.length));
  const off = new Map<number, { n: number; worst: string }>();
  const judged = sampled.length;
  for (const [x, y, r] of sampled) {
    const drawn = linear.at(x, y);
    for (let c = 0; c < 3; c++) {
      if (r.value[c]! < 0.02) continue;
      const e = Math.abs(drawn[c]! - r.value[c]!) / r.value[c]!;
      if (e > 0.01) { const o = off.get(r.material) ?? { n: 0, worst: '' }; o.n++; o.worst = `(${x}, ${y}) channel ${c}: drawn ${drawn[c]!.toFixed(5)}, reference ${r.value[c]!.toFixed(5)}`; off.set(r.material, o); }
    }
  }
  console.log(`${AC[16]}: ${name}: ${judged} sampled pixels judged against the CPU reference (lit: ${p.light}), ${[...off.values()].reduce((s, o) => s + o.n, 0)} channel values off by more than 1%`);
  if (judged < PIXELS) unjudged.push(`${name}: only ${judged} of ${PIXELS} drawn pixels (${tried} tried) are ones the CPU reference can judge on materials ${[...p.judged].map(materialName).join(', ')}, the rest under a texture that varies between neighbouring pixels or a lobe the reference doesn't model there`);
  for (const [mi, o] of off) render.push(`${name} material ${materialName(mi)} (#${mi}), textures ${texturesOf(mi)}: ${o.n} channel values off the CPU reference by more than 1%, e.g. ${o.worst}`);
  return { render, roles, unjudged };
}

describe(`${AC[16]} the six lobe samples import with nothing dropped and render within 1% of a CPU reference`, () => {
  it(`${AC[16]} IridescenceLamp, AnisotropyBarnLamp, SpecularTest, AttenuationTest, TransmissionTest and SheenChair, fetched by hash, import with an empty dropped and render within 1% of a CPU reference at 20 sampled pixels each`, async () => {
    requireMetal();
    const problems: string[] = []; const unjudged: string[] = [];
    for (const name of SIX) { const c = await sampleProblems(dir(), name, true); problems.push(...c.render); unjudged.push(...c.unjudged); }
    none(problems, 'the six lobe samples');
    if (unjudged.length) inconclusive(unjudged.join('; '));
  }, 3_600_000);

  it(`${AC[16]} planted drops_lobe_texture fails, naming the material and the texture`, async () => {
    requireMetal();
    const { render } = await sampleProblems(dir(), 'SpecularTest', true, 'drops_lobe_texture');
    failsNaming(render, ['M2_SpecTex', 'specularTexture'], 'SpecularTest under drops_lobe_texture');
  }, 3_600_000);
});

describe(`${AC[17]} lobe textures decode by role`, () => {
  it(`${AC[17]} thickness, iridescence thickness, roughness, anisotropy and specular strength decode as linear data, sheen color and specular color from sRGB`, async () => {
    requireMetal();
    const problems: string[] = [];
    for (const name of SIX) problems.push(...(await sampleProblems(dir(), name, false)).roles);
    none(problems, 'the lobe textures\' decode by role');
  }, 3_600_000);

  it(`${AC[17]} planted thickness_from_srgb fails on AttenuationTest, naming the texture`, async () => {
    requireMetal();
    const { render, roles } = await sampleProblems(dir(), 'AttenuationTest', true, 'thickness_from_srgb');
    failsNaming([...render, ...roles], ['thicknessTexture'], 'AttenuationTest under thickness_from_srgb');
  }, 3_600_000);
});
