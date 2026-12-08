import { describe, expect, it } from 'vitest';
import { runShow, useTemp, validate, verdict, writeAsset } from '../415/helpers.ts';
import { kindsLevel } from '../272/level.ts';
import { baseNavEntry } from './base.ts';
import { LEVEL, LOGIC_MESH, MOVING, SKINNED, STILL, assetScene, fromAsset, sourcesScene, staticWorld } from './fixtures.ts';
import { AC, TIMEOUT, bakeGraph, builtOf, builtShape, builtShapesCall, checkCall, errorsOf, physicsOn, prebuild, refusalNaming, show } from './helpers.ts';
import { indexPastVertices, readShapes2 } from './shapes2.ts';

prebuild();
const temp = useTemp();

describe(`${AC[5]} sources that move are refused, static.shapes@1 keeps its bytes, and static.shapes@2 has a validator`, () => {
  it(`${AC[5]} a skinned item, an item with a channel on its transform and a mesh.logic@1 item are each refused as a source, naming the item, while a still item is admitted`, () => {
    const s = sourcesScene();
    const [still, moving, skinned, grown] = physicsOn([STILL, MOVING, SKINNED, LOGIC_MESH].map((id) => checkCall(s[id]!)));
    expect(errorsOf(still, 'a still item as a source').map((e) => e.raw), 'a still item is admitted as a source').toEqual([]);
    refusalNaming(errorsOf(moving, 'an item with a channel on its transform'), [MOVING], 'an item with a channel on its transform');
    refusalNaming(errorsOf(skinned, 'a skinned item'), [SKINNED], 'a skinned item');
    refusalNaming(errorsOf(grown, 'a mesh.logic@1 item'), [LOGIC_MESH], 'a mesh.logic@1 item');
  }, TIMEOUT);

  it(`${AC[5]} a world with no built or mesh shape writes the merge base's static.shapes@1 and graph byte for byte`, async () => {
    const w = kindsLevel();
    const theirs = await bakeGraph(w, baseNavEntry());
    const ours = await bakeGraph(w);
    expect(ours.graph.bytes.equals(theirs.graph.bytes), 'the graph is the merge base\'s bytes').toBe(true);
    expect(ours.shapes?.equals(theirs.shapes ?? Buffer.alloc(0)), 'static.shapes@1 is the merge base\'s bytes').toBe(true);
  }, TIMEOUT);

  it(`${AC[5]} a world holding a built mesh writes static.shapes@2, whose validator admits it and refuses its malformed twin, naming the offset`, async () => {
    const [reply] = physicsOn([builtShapesCall(assetScene([LEVEL], { level_w: staticWorld({ floor: { kind: 'mesh', from: fromAsset(LEVEL, 'floor') } }) }))]);
    const built = builtOf(reply, 'the level');
    const source = String(builtShape(built, 'floor', 'mesh', 'the level')['source']);
    const { shapes } = await bakeGraph(built.world);
    expect(shapes, 'the job writes the world\'s static shapes').toBeDefined();
    const two = readShapes2(shapes!);
    expect(two.version, 'a world with a built shape writes static.shapes@2').toBe(2);
    const floor = two.entries.find((e) => e.id === 'floor');
    expect([floor?.kind, floor?.source, floor?.triangles.length], `static.shapes@2 holds the floor as a mesh with its source hash and triangles: ${show(two.entries.map((e) => [e.id, e.kind]))}`).toEqual(['mesh', source, LEVEL.parts['floor']!.triangles.length]);
    const { twin, offset } = indexPastVertices(shapes!, two, 'floor');
    const good = writeAsset(temp(), 'level.shapes', shapes!);
    const bad = writeAsset(temp(), 'level-twin.shapes', twin);
    const [ok, refused] = runShow(temp(), [validate('static.shapes@2', good.path), validate('static.shapes@2', bad.path)]).map(verdict);
    expect([ok!.outcome, ok!.layout], `static.shapes@2's validator admits the job's asset: ${show(ok)}`).toEqual(['admitted', 'static.shapes@2']);
    expect([refused!.outcome, refused!.code, refused!.asset, refused!.offset], `static.shapes@2's validator refuses the twin at the triangle index past its vertices: ${show(refused)}`).toEqual(['refused', 'layout_refused', bad.sha, offset]);
  }, TIMEOUT);
});
