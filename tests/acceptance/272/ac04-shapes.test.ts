import { describe, expect, it } from 'vitest';
import { claimsBothTriples } from '../183/triples.ts';
import { runShow, useTemp, validate, verdict, writeAsset } from '../415/helpers.ts';
import { AC, TIMEOUT, bakeLevel, runTool, show, type JsonObject } from './helpers.ts';
import { KINDS_LEVEL, MESH_ID, boxLevel, boxParams, gridParams, kindsLevel, meshLevel, patchLevel, patchParams, pierLevel, pierParams } from './level.ts';
import { SHAPE_COUNT_AT, countPastTheEnd, shapeMisses } from './shapes.ts';
import { otherMachineMisses, writeJobFor } from './triples.ts';

const temp = useTemp();
const withShapes = (params: JsonObject): JsonObject => ({ ...params, shapes: true });

describe(`${AC[4]} shapes: true writes the world's static shapes as static.shapes@1, the same bytes on both triples, which its validator checks`, () => {
  it(`${AC[4]} the box, sphere, capsule and cylinder level's static.shapes@1 has the graph's source and the world document's poses and sizes`, async () => {
    const { graph, shapes } = await bakeLevel(withShapes(gridParams()), kindsLevel());
    expect(shapes.source, 'the asset\'s source is the graph\'s').toBe(graph.source);
    expect(shapeMisses(shapes, KINDS_LEVEL), 'each static shape\'s kind, pose and sizes are the world document\'s, as f32').toEqual([]);
  }, TIMEOUT);

  it(`${AC[4]} a world with a static mesh shape fails the job with shapes: true, naming the shape`, async () => {
    const a = await runTool(withShapes(gridParams()), meshLevel());
    expect(a.refused, `the job fails for the mesh shape, writing none of ${show(Object.keys(a.outputs))}`).not.toBeNull();
    expect(a.refused, 'the failure names the shape').toContain(MESH_ID);
  }, TIMEOUT);

  it(`${AC[4]} static.shapes@1's validator admits the job's asset and refuses a twin whose shape count runs past the asset's end, naming that offset`, async () => {
    const { shapes } = await bakeLevel(withShapes(gridParams()), kindsLevel());
    const good = writeAsset(temp(), 'kinds.shapes', shapes.bytes);
    const bad = writeAsset(temp(), 'kinds-twin.shapes', countPastTheEnd(shapes));
    const [ok, refused] = runShow(temp(), [validate('static.shapes@1', good.path), validate('static.shapes@1', bad.path)]).map(verdict);
    expect([ok!.outcome, ok!.layout], `static.shapes@1's validator admits the job's asset: ${show(ok)}`).toEqual(['admitted', 'static.shapes@1']);
    expect([refused!.outcome, refused!.code, refused!.asset, refused!.offset, refused!.field], `static.shapes@1 refuses the twin at its shape count: ${show(refused)}`).toEqual(['refused', 'layout_refused', bad.sha, SHAPE_COUNT_AT, 'header.shape_count']);
  }, TIMEOUT);

  it(`${AC[4]} the pier, patch, box and kinds levels' graphs and static.shapes@1 assets are the same bytes twice here and in the Linux x86_64 export; without that export the test is INCONCLUSIVE`, async () => {
    await claimsBothTriples();
    const levels: Record<string, [JsonObject, JsonObject]> = {
      pier: [withShapes(pierParams()), pierLevel()],
      patch: [withShapes(patchParams()), patchLevel()],
      box: [boxParams(), boxLevel()],
      kinds: [withShapes(gridParams()), kindsLevel()],
    };
    const here: Record<string, Record<string, Buffer>> = {};
    for (const [name, [params, from]] of Object.entries(levels)) {
      const once = await bakeLevel(params, from);
      const again = await bakeLevel(params, from);
      expect([again.graph.sha, again.shapes.sha], `${name}: baked again here, the same bytes`).toEqual([once.graph.sha, once.shapes.sha]);
      here[name] = { graph: once.graph.bytes, shapes: once.shapes.bytes };
      writeJobFor(name, params, from);
    }
    expect(otherMachineMisses(here), 'the Linux x86_64 graphs and shapes are this machine\'s bytes').toEqual([]);
  }, TIMEOUT);
});
