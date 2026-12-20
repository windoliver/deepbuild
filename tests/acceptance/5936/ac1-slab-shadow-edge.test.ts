import { describe, it } from 'vitest';
import { type CpuEdge, type EdgeReading, type V3, cpuEdge, describeOffence, readEdge } from './edge.ts';
import {
  AC1, type Frame0, type JsonObject, arr, frame0Of, none, num, obj, readIds, readLinear, repoJson, requireHardware, requireReference, runGpu, useDir, useGpu,
} from './helpers.ts';
import { CASTLE_LOOK, CASTLE_PACKS, ISLAND_BODY, LAWN, SIZE, VARIANTS, castleDocs, castleScene, fixture, islandRecipeProblems } from './scenes.ts';

const bin = useGpu();
const dir = useDir();

const STATUS: JsonObject = { pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464' };
const GLYPHS: JsonObject = { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' };
const FIXTURE_LOOK: JsonObject = {
  id: 'look-5936-filmic', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'A #5936 acceptance look.',
  palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97' }, roles: { ground: 'night', ink: 'graphite', muted: 'slate' }, themes: { light: {}, dark: {} },
  fonts: {
    body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
  },
  tone_map: 'filmic', exposure: 0, finish: [], deband: 'none', bloom: 'none', ground_3d: { kind: 'none' },
  status: { ...STATUS }, status_treatment: { core_min_px: 4, glyph: { ...GLYPHS } }, min_distance: 0.1,
  attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
};

const view3dCall = (doc: string, look: JsonObject, extra: JsonObject): JsonObject =>
  ({ call: 'view3d', doc, look, size: SIZE, frames: 1, capture: [0], targets: ['final', 'linear', 'ids'], cascades: true, ...extra });

interface Frames { casting: Frame0; linear: Float32Array[]; ids: string[] }
function readFrames(out: string, replies: JsonObject[], what: string): Frames {
  const frames = replies.map((r, k) => frame0Of(r, `${what}, ${VARIANTS[k]}`));
  return {
    casting: frames[0]!,
    linear: frames.map((f, k) => readLinear(out, f.linear, SIZE, `${what}, ${VARIANTS[k]}: linear`)),
    ids: readIds(out, frames[0]!, SIZE, `${what}, casting: ids`),
  };
}

function guards(what: string, frames: Frames, cascades: number, edge: CpuEdge, reading: EdgeReading, receiver: (id: string) => boolean): string[] {
  const problems: string[] = [];
  if (!frames.casting.passes.includes('scene3d.shadow')) problems.push(`${what}: the casting frame's passes (${frames.casting.passes.join(', ')}) hold no scene3d.shadow, so the sun drew no shadow map`);
  if (frames.casting.cascades !== cascades) problems.push(`${what}: the casting frame reports ${frames.casting.cascades} cascade maps, not the sun's ${cascades}`);
  let named = 0; let whole = 0; let firstMiss = '';
  for (let i = 0; i < edge.whole.length; i++) {
    if (!edge.whole[i]) continue;
    whole++;
    if (receiver(frames.ids[i]!)) named++;
    else if (!firstMiss) firstMiss = `(${i % SIZE[0]}, ${Math.floor(i / SIZE[0])}) names ${frames.ids[i] || 'nothing'}`;
  }
  if (named < 0.99 * whole) problems.push(`${what}: the object-ID target names the receiving surface at ${named} of the ${whole} px the CPU rays put on it, under 99% (first: ${firstMiss})`);
  if (reading.unlit > 0.01 * (reading.judged + reading.unlit)) problems.push(`${what}: ${reading.unlit} px beside the slab gain little from the sun (shadow: false against the sun off), so the frames can't say where it is drawn`);
  if (reading.cpuShadowed === 0 || reading.drawnInShadow === 0) problems.push(`${what}: of ${reading.cpuShadowed} px the CPU rays put in the slab's shadow, ${reading.drawnInShadow} are drawn shadowed: the frame draws no shadow beside the slab`);
  return problems;
}

function report(what: string, reading: EdgeReading): string[] {
  const rows = reading.worstByRow;
  console.log([
    `${AC1} ${what}: judged ${reading.judged} px (more than 1 px inside the shadow ${reading.inside}, more than 1 px outside ${reading.outside}, within 1 px ${reading.band}); ${reading.offences.length} px in ${rows.length} rows more than 1 px from the CPU rays' edge drawn partly or wholly on its other side (lit under 3/4 of the sun's light, shadowed over 1/4)`,
    ...rows.slice(0, 15).map((o) => `  ${describeOffence(o)}`),
  ].join('\n'));
  if (!rows.length) return [];
  return [`${what}: the drawn edge of the slab's shadow strays more than 1 px from the edge the CPU rays give in ${rows.length} rows (${reading.offences.length} px); the worst is ${describeOffence(rows[0]!)}; next: ${rows.slice(1, 8).map((o) => `row ${o.y} ${o.distance.toFixed(2)} px`).join(', ') || 'none'}`];
}

describe(`${AC1} the slab's shadow edge stays within 1 px of the edge CPU rays give`, () => {
  it(`${AC1} the fixture: a slab on a plane under a 12° sun at 1280 × 800, under the castle's sun settings, draws its shadow's edge within 1 px of the CPU rays' edge, or fails naming the worst row`, (ctx) => {
    requireReference(ctx.skip);
    const out = dir();
    requireHardware(bin(), out);
    const fx = fixture(out);
    const replies = runGpu(bin(), out, VARIANTS.map((v) => view3dCall(fx.docs[v], FIXTURE_LOOK, { assets: fx.assets })));
    const frames = readFrames(out, replies, 'the fixture');
    const edge = cpuEdge(fx.scene, fx.view, fx.toSun);
    const reading = readEdge(edge, SIZE, frames.linear[0]!, frames.linear[1]!, frames.linear[2]!);
    const problems = guards('the fixture', frames, fx.cascades, edge, reading, (id) => id === fx.receiverId);
    if (reading.inside < 200) problems.push(`the fixture: only ${reading.inside} judged px lie more than 1 px inside the slab's shadow, under the 200 it is judged on`);
    if (reading.outside < 2000) problems.push(`the fixture: only ${reading.outside} judged px lie more than 1 px outside the slab's shadow, under the 2,000 it is judged on`);
    none([...problems, ...report('the fixture', reading)], 'the slab on a plane under a 12° sun');
  }, 1_800_000);

  it(`${AC1} the castle as it ships at 1280 × 800: the lawn's shadow on the island draws its edge within 1 px of the CPU rays' edge, or fails naming the worst row`, (ctx) => {
    requireReference(ctx.skip);
    const out = dir();
    requireHardware(bin(), out);
    none(islandRecipeProblems(), 'the castle\'s lawn is the island recipe\'s grass plate');
    const shape = castleDocs(out);
    const look = repoJson(CASTLE_LOOK);
    const named = Object.values(shape.parts).flat();
    const replies = runGpu(bin(), out, VARIANTS.map((v) => view3dCall(shape.docs[v], look, { packs: CASTLE_PACKS, world: [LAWN, ISLAND_BODY, ...named] })));
    const frames = readFrames(out, replies, 'the castle');
    const world0 = obj(arr(replies[0]!['frames'], 'frames').map((f) => obj(f, 'frame')).find((f) => f['frame'] === 0)!['world'], 'the castle frame 0 world');
    const vertices = (id: string): V3[] => arr(world0[id], `world ${id}`).map((p) => arr(p, 'a vertex').map((c) => num(c, 'a coordinate')) as V3);
    const problems: string[] = [];
    const placed: Record<string, V3[]> = {};
    for (const [item, ids] of Object.entries(shape.parts)) {
      for (const id of ids) { const vs = vertices(id); if (vs.length) placed[id] = vs; }
      if (!ids.some((id) => placed[id])) problems.push(`the castle: the GPU layer reports no world vertices for ${item} (${ids.join(', ')}), so the CPU rays can't place it`);
    }
    const { pos, radius } = shape.island;
    const half = radius * 1.3 / 2;
    const lawn = vertices(LAWN);
    const span = (vs: V3[]): number[] => vs.length ? [Math.min(...vs.map((p) => p[0])), Math.max(...vs.map((p) => p[0])), Math.min(...vs.map((p) => p[1])), Math.max(...vs.map((p) => p[1])), Math.min(...vs.map((p) => p[2])), Math.max(...vs.map((p) => p[2]))] : [];
    const want = [pos[0] - half, pos[0] + half, pos[1] + 0.02, pos[1] + 0.02, pos[2] - half, pos[2] + half];
    if (span(lawn).length !== 6 || span(lawn).some((v, k) => Math.abs(v - want[k]!) > 1e-3)) problems.push(`the castle: ${LAWN}'s vertices span ${JSON.stringify(span(lawn))} (x, y, z), not the lawn the CPU rays model ${JSON.stringify(want)}`);
    const body = vertices(ISLAND_BODY);
    const top = body.length ? Math.max(...body.map((p) => p[1])) : NaN;
    const rim = Math.max(0, ...body.filter((p) => Math.abs(p[1] - top) < 1e-4).map((p) => Math.hypot(p[0] - pos[0], p[2] - pos[2])));
    if (!(Math.abs(top - pos[1]) < 1e-3 && Math.abs(rim - radius) < 1e-3)) problems.push(`the castle: ${ISLAND_BODY}'s top is at y = ${top} with a rim ${rim} m from its centre, not the flat top at y = ${pos[1]} of radius ${radius} the CPU rays model`);
    const scene = castleScene(shape, placed);
    const edge = cpuEdge(scene, shape.view, shape.toSun);
    const reading = readEdge(edge, SIZE, frames.linear[0]!, frames.linear[1]!, frames.linear[2]!);
    problems.push(...guards('the castle', frames, shape.cascades, edge, reading, (id) => id === ISLAND_BODY || id === 'island'));
    if (reading.edgeRows < 10) problems.push(`the castle: only ${reading.edgeRows} rows hold judged px beside the lawn, under the 10 it is judged on`);
    none([...problems, ...report('the castle', reading)], 'the castle\'s lawn');
  }, 1_800_000);
});
