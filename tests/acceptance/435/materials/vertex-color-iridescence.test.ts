import { describe, it } from 'vitest';
import {
  DARK_SKY, PLAIN_LOOK, failsNaming, frameAt, framesOf, lobeFieldProblems, none, orthoCamera, readPng, requireMetal, sceneAsset, sessionDoc, sun,
  useDir, useGpu, view3dCall, writeJson, type JsonValue,
} from '../../428/helpers.ts';
import { accessor, apply, decodePng, fromSrgb, imageBytes, list, orthoPoint, orthoProject, trace, traceable, worlds, type Ortho } from '../../428/reference.ts';
import {
  AC, importHolds, importOf, khronos, lobeTextureProblems, paramsOf, probe, probeProblems, runGpu, type Khronos, type Planted,
} from './helpers.ts';

const bin = useGpu();
const dir = useDir();

const VIEW: Ortho = { target: [0.02, 0.34, 0], viewWidth: 1.8, size: [900, 300] };
const LIT = 0.03;
const code = (linear: number): number => Math.round(255 * (linear <= 0.0031308 ? 12.92 * linear : 1.055 * Math.pow(linear, 1 / 2.4) - 0.055));

function vertexColorProblems(out: string, f: Khronos): string[] {
  const g = f.gltf;
  const doc = sessionDoc('vertex-color', VIEW.size, { cam: orthoCamera(VIEW), sky: DARK_SKY, sun: sun(Math.PI * LIT, [0, 0, 0]), asset: sceneAsset(f.sha) });
  const [reply] = runGpu(bin(), out, [view3dCall({ doc: writeJson(out, 'vertex-color', doc), look: PLAIN_LOOK, size: VIEW.size, targets: ['final'], assets: f.assets, licenses: f.licenses })]);
  const final = readPng(out, frameAt(framesOf(reply!, 'VertexColorTest'), 0, 'VertexColorTest').final, 'VertexColorTest: final');
  const node = list(g, 'nodes').findIndex((n) => n['name'] === 'VertexColorTest');
  const world = worlds(g).get(node)!;
  const prim = (list(g, 'meshes')[list(g, 'nodes')[node]!['mesh'] as number]!['primitives'] as { attributes: Record<string, number>; material: number }[])[0]!;
  const pos = accessor(g, prim.attributes['POSITION']!).map((p) => apply(world, p));
  const colors = accessor(g, prim.attributes['COLOR_0']!);
  const texture = decodePng(imageBytes(g, list(g, 'textures')[(list(g, 'materials')[prim.material]!['pbrMetallicRoughness'] as { baseColorTexture: { index: number } }).baseColorTexture.index]!['source'] as number));
  const tr = traceable(g);
  const problems: string[] = [];
  for (const [channel, name] of [[0, 'red'], [1, 'green'], [2, 'blue']] as const) {
    const corners = pos.filter((_, k) => colors[k]![channel] === 1 && colors[k]!.every((c, j) => j === channel || j === 3 || c === 0));
    if (corners.length < 4) { problems.push(`VertexColorTest has no ${name} test check in its file`); continue; }
    const px = corners.map((p) => orthoProject(VIEW, p));
    const [x0, x1] = [Math.ceil(Math.min(...px.map((p) => p[0])) + 4), Math.floor(Math.max(...px.map((p) => p[0])) - 4)];
    const [y0, y1] = [Math.ceil(Math.min(...px.map((p) => p[1])) + 4), Math.floor(Math.max(...px.map((p) => p[1])) - 4)];
    let judged = 0; let leaks = 0; let worst = ''; let worstValue = -1;
    const shows: number[] = []; const wants: number[] = [];
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const h = trace(tr, orthoPoint(VIEW, x + 0.5, y + 0.5, 1000), [0, 0, -1], (q) => q.front || tr.materials.get(q.tri.material)!.doubleSided);
      if (!h || h.tri.node !== node) continue;
      judged++;
      const o = (y * final.width + x) * 4;
      const drawn = [final.rgba[o]!, final.rgba[o + 1]!, final.rgba[o + 2]!];
      for (let c = 0; c < 3; c++) {
        if (c === channel) continue;
        if (drawn[c]! > 2) { leaks++; if (drawn[c]! > worstValue) { worstValue = drawn[c]!; worst = `(${x}, ${y}) reads ${drawn.join(', ')}`; } }
      }
      const [u, v] = h.uv[0]!;
      const tx = Math.min(texture.width - 1, Math.max(0, Math.floor(u * texture.width)));
      const ty = Math.min(texture.height - 1, Math.max(0, Math.floor(v * texture.height)));
      const texel = texture.rgba[(ty * texture.width + tx) * 4 + channel]!;
      if (texel >= 200) { shows.push(drawn[channel]!); wants.push(code(LIT * fromSrgb(texel))); }
    }
    console.log(`${AC[1]}: VertexColorTest's ${name} test check: ${judged} px judged, ${leaks} channel values over 2 of 255 outside ${name}, ${shows.length} px on the check`);
    if (judged < 1000) problems.push(`VertexColorTest's ${name} test check: only ${judged} px of it are drawn where the file puts it`);
    if (leaks > 0) problems.push(`VertexColorTest's ${name} test check: ${leaks} values in the other two channels over 2 of 255, worst ${worst}`);
    const median = (a: number[]): number => [...a].sort((p, q) => p - q)[a.length >> 1] ?? 0;
    if (shows.length < 100) problems.push(`VertexColorTest's ${name} test check: only ${shows.length} px fall on its checkmark`);
    else if (median(shows) < 0.75 * median(wants)) problems.push(`VertexColorTest's ${name} test check doesn't show in ${name}: median ${median(shows)} of 255 where the lit texture gives ${median(wants)}`);
  }
  return problems;
}

interface Checked { problems: string[]; holds: string[] }
async function iridescenceLampProblems(out: string, f: Khronos, planted?: Planted): Promise<Checked> {
  const { entries } = probe(bin(), out, { [f.sha]: f.path }, planted);
  const entry = entries[0]!;
  const holds = await importHolds(f.bytes, entry, { dropped: 0 });
  const problems = [...probeProblems(entry, 'IridescenceLamp'), ...holds.map((h) => `asset.import: ${h}`)];
  const doc = sessionDoc('iridescence-lamp', [64, 64], { cam: orthoCamera({ target: [0, 0.24, 0], viewWidth: 0.5, size: [64, 64] }), sky: DARK_SKY, asset: sceneAsset(f.sha) });
  const [reply] = runGpu(bin(), out, [view3dCall({ doc: writeJson(out, 'iridescence-lamp', doc), look: PLAIN_LOOK, size: [64, 64], imports: true, assets: f.assets, licenses: f.licenses })], planted);
  const im = importOf(reply!, 'asset', 'IridescenceLamp');
  if (typeof im === 'string') return { problems: [...problems, im], holds };
  const materials = new Map([...im.materials].map(([i, m]) => [i, { name: (m['name'] ?? null) as JsonValue, params: paramsOf(m) }]));
  problems.push(...lobeFieldProblems(f.gltf, { materials, dropped: [] }, 'IridescenceLamp'));
  problems.push(...lobeTextureProblems(f.gltf, entry, im, 'IridescenceLamp'));
  return { problems, holds };
}

describe(`${AC[1]} COLOR_0 multiplies base color; IridescenceLamp's lobes and its thickness texture are kept`, () => {
  it(`${AC[1]} VertexColorTest, fetched by hash, shows each test check in its own channel with the other two at or under 2 of 255`, async () => {
    requireMetal();
    const out = dir();
    none(vertexColorProblems(out, await khronos('VertexColorTest', out)), 'VertexColorTest\'s test row');
  }, 3_600_000);

  it(`${AC[1]} IridescenceLamp imports transmission, volume and iridescence on their fields, its thickness texture drives iridescence_thickness through a generated operator, and nothing is dropped`, async () => {
    const out = dir();
    const { problems } = await iridescenceLampProblems(out, await khronos('IridescenceLamp', out));
    none(problems, 'IridescenceLamp\'s import');
  }, 3_600_000);

  it(`${AC[1]} planted drops_iridescence_thickness_texture fails the asset.import check, naming the texture`, async () => {
    const out = dir();
    const { holds } = await iridescenceLampProblems(out, await khronos('IridescenceLamp', out), 'drops_iridescence_thickness_texture');
    failsNaming(holds, ['iridescenceThicknessTexture'], 'the asset.import check under drops_iridescence_thickness_texture');
  }, 3_600_000);
});
