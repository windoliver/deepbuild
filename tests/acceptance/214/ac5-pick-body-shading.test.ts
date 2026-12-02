import { describe, expect, it } from 'vitest';
import {
  DIGGER, DROP_FROM, DROP_SURFACE, DROP_WORLD, MARBLE, TERRAIN, TERRAIN_VIEW, TUNNEL_MOUTH, agentDoc, clickAt, dropItems, dropWorld, sessionDoc, terrainItems,
} from './fixtures.ts';
import {
  AC, CHECKED, DRAWN, assembled, assetOf, claimId, claimOn, docId, evalCall, failsNaming, frameAt, framesOf, none, reqId, requireMetal, runGpu, runShow, showCall,
  storedIn, useBins, useOut, verdictCall, view3d, writeJson, type ShowPlant,
} from './helpers.ts';
import { brief, clickFailures, fallFailures, isObject, presentedFailures, type Click, type Height, type JsonObject } from './judges.ts';
import { DIG, FPS, dugTerrainAfter, flicksAtStep, terraceTopOf, trianglesOf, weldedVerticesOf } from './models.ts';
import { dig } from './programs.ts';

const ID = AC[5];
const bin = useBins(['deep-gpu', 'deep-show']);
const out = useOut();
const CARVED = 180;
const READ_AT = [0, 60, 120, 150, 180];
const MARBLE_AT = `items/${MARBLE}/at/pos`;
const COUNTS = `${DIGGER}.counts`;

function heightsOf(replies: readonly JsonObject[], what: string): Height[] {
  return READ_AT.map((step, k) => {
    const values = replies[k]!['values'];
    const pos = isObject(values) ? values[MARBLE_AT] : undefined;
    expect(Array.isArray(pos) && pos.length === 3 && pos.every((x) => typeof x === 'number'), `${what}: eval at step ${step} reads ${MARBLE_AT}: ${brief(replies[k], 400)}`).toBe(true);
    return { seconds: step / FPS, y: (pos as number[])[1]! };
  });
}
function fallFailuresOf(planted?: ShowPlant): string[] {
  const program = assembled(dig());
  const dir = out();
  const worlds = { worlds: { [DROP_WORLD]: dropWorld() } };
  const [over, free] = [docId(51), docId(52)];
  const reads = (doc: string, more: JsonObject = {}): JsonObject[] => READ_AT.map((step) => evalCall(doc, step, { paths: [MARBLE_AT], ...more }));
  const replies = runShow(bin('deep-show'), {
    evidence: dir, docs: [over, free], ...(planted ? { planted } : {}),
    calls: [
      showCall(over, agentDoc('Marble over the terrain', TERRAIN_VIEW.size, dropItems(program.sha), { digger: storedIn(dir, program) }, worlds)),
      showCall(free, agentDoc('Marble over nothing', TERRAIN_VIEW.size, dropItems(null), {}, worlds)),
      ...reads(over, { arrays: [COUNTS] }), ...reads(free),
    ],
  }, 'the marble dropped onto the carved terrain');
  none(presentedFailures(replies[0]!, 'the marble over the terrain'), 'the scene with the terrain and the marble is presented');
  none(presentedFailures(replies[1]!, 'the marble over nothing'), 'the scene with the marble alone is presented');
  const overTerrain = replies.slice(2, 2 + READ_AT.length);
  const arrays = overTerrain[READ_AT.length - 1]!['arrays'];
  expect(isObject(arrays) ? arrays[COUNTS] : null, `the logic item ran: ${COUNTS} at step ${CARVED} holds the carved terrain's vertex and index counts`).toEqual([...dugTerrainAfter(CARVED).counts]);
  return fallFailures(TERRAIN, MARBLE, heightsOf(overTerrain, 'over the terrain'), heightsOf(replies.slice(2 + READ_AT.length), 'over nothing'), DROP_SURFACE);
}

describe(`${ID} the carved mesh is picked by chunk, is never a physics shape, and is read by geometry.shading`, () => {
  it(`${ID} a pick on the carved mesh names <item>#2`, () => {
    requireMetal();
    const program = assembled(dig());
    const dir = out();
    const wanted: Click[] = [
      ...Array.from({ length: DIG.chunks }, (_, c) => ({ what: `chunk ${c}'s terrace`, at: clickAt(TERRAIN_VIEW, terraceTopOf(c)), pick: `${TERRAIN}#${c}` })),
      { what: 'the tunnel through its mouth in chunk 2', at: clickAt(TERRAIN_VIEW, TUNNEL_MOUTH), pick: `${TERRAIN}#${DIG.carvedChunk}` },
    ];
    const doc = writeJson(dir, 'carved-terrain', sessionDoc('carved-terrain', TERRAIN_VIEW.size, terrainItems(program.sha)));
    const call = view3d({ doc, size: TERRAIN_VIEW.size, assets: assetOf(dir, program), from: CARVED, clicks: wanted.map((w) => ({ frame: CARVED, at: w.at })) });
    const [reply] = runGpu(bin('deep-gpu'), dir, [call], 'the carved terrain at 3 s');
    none(clickFailures(frameAt(framesOf(reply!, 'the carved terrain at 3 s'), CARVED, 'the carved terrain'), wanted), 'a pick on each chunk names terrain#<chunk>, and one in the tunnel terrain#2');
  }, DRAWN);

  it(`${ID} a dynamic body dropped onto it falls through, since a mesh from logic is never a physics shape`, () => {
    expect(DROP_FROM[1] - DROP_SURFACE, 'the marble starts 22 m above the terrain, so it reaches it after the carve at 2 s').toBe(22);
    none(fallFailuresOf(), `the marble's height at ${READ_AT.map((s) => `${s / FPS} s`).join(', ')}, over the terrain and over nothing`);
  }, CHECKED);

  it(`${ID} a planted build that registers it as a collider stops the body and fails, naming the item`, () => {
    failsNaming(fallFailuresOf('mesh_registers_collider'), [/^terrain (stopped|moved) marble/], 'mesh_registers_collider');
  }, CHECKED);

  it(`${ID} geometry.shading reads the carved chunk at a sampled time as evaluated data`, () => {
    const program = assembled(dig());
    const dir = out();
    const doc = docId(53);
    const sampled = [60, CARVED];
    const claims = Object.fromEntries(sampled.map((step, k) => [claimId(k + 1), claimOn(doc, reqId(k + 1), { kind: 'geometry.shading', at_times: [flicksAtStep(step)] })]));
    const replies = runShow(bin('deep-show'), {
      evidence: dir, docs: [doc], claims,
      calls: [showCall(doc, agentDoc('Carved terrain', TERRAIN_VIEW.size, terrainItems(program.sha), { digger: storedIn(dir, program) })), ...sampled.map((_, k) => verdictCall(claimId(k + 1)))],
    }, 'geometry.shading on the terrain at 1 s and 3 s');
    none(presentedFailures(replies[0]!, 'the terrain'), 'the terrain is presented');
    const failures: string[] = [];
    sampled.forEach((step, k) => {
      const objects = (v: JsonObject[string] | undefined): JsonObject[] => (Array.isArray(v) ? v.filter(isObject) : []);
      const row = objects(replies[k + 1]!['requirements']).find((r) => r['id'] === reqId(k + 1));
      const read = objects(row?.['results']).find((r) => r['item'] === TERRAIN);
      const want = dugTerrainAfter(step);
      if (!read) { failures.push(`at ${step / FPS} s geometry.shading reports no result for ${TERRAIN}: ${brief(row ?? replies[k + 1], 500)}`); return; }
      if (read['triangles'] !== trianglesOf(want)) failures.push(`at ${step / FPS} s geometry.shading reads ${String(read['triangles'])} triangles of ${TERRAIN}, and its chunks hold ${trianglesOf(want)}`);
      if (read['welded_vertices'] !== weldedVerticesOf(want)) failures.push(`at ${step / FPS} s geometry.shading reads ${String(read['welded_vertices'])} welded vertices of ${TERRAIN}, and its chunks hold ${weldedVerticesOf(want)}`);
    });
    none(failures, 'geometry.shading reads the terrain as its chunks hold it at 1 s, before the carve, and at 3 s, after it');
  }, CHECKED);
});
