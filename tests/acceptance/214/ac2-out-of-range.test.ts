import { describe, it } from 'vitest';
import { TERRAIN, TERRAIN_VIEW, agentDoc, clickAt, sessionDoc, terrainItems } from './fixtures.ts';
import {
  AC, DRAWN, assembled, assetOf, docId, evalCall, failsNaming, finalOf, frameAt, framesOf, none, requireMetal, runGpu, runShow, showCall, storedIn, useBins, useOut,
  view3d, writeJson, type GpuPlant, type Image,
} from './helpers.ts';
import { clickFailures, presentedFailures, quietRangeFailures, rangeIssueFailures, strayRangeFailures, type Click, type Pixel, type Wanted } from './judges.ts';
import { DIG, dugTerrainAfter, terraceTopOf, vertexCount, type DigFault } from './models.ts';
import { dig } from './programs.ts';

const ID = AC[2];
const bin = useBins(['deep-gpu', 'deep-show']);
const out = useOut();
const BEFORE = DIG.faultStep - 1;
const SOUND = [0, 2, 3];
const SKY: Pixel = [2.5, 2.5];
const terraceOf = (c: number): Pixel => clickAt(TERRAIN_VIEW, terraceTopOf(c));
const everyChunk = (hidden: number | null): Click[] => Array.from({ length: DIG.chunks }, (_, c) =>
  ({ what: `chunk ${c}'s terrace`, at: terraceOf(c), pick: c === hidden ? null : `${TERRAIN}#${c}` }));
const PAST_THE_COUNT = vertexCount(dugTerrainAfter(0), DIG.faultChunk) + DIG.faultPast;

function codesApart(image: Image, a: Pixel, b: Pixel): number {
  const at = (p: Pixel): number => (Math.floor(p[1]) * image.width + Math.floor(p[0])) * 4;
  return Math.max(...[0, 1, 2].map((k) => Math.abs(image.rgba[at(a) + k]! - image.rgba[at(b) + k]!)));
}
function drawnFailures(fault: DigFault, planted?: GpuPlant): string[] {
  const what = `the terrain whose chunk ${DIG.faultChunk} goes out of range at step ${DIG.faultStep} (${fault})`;
  const program = assembled(dig(fault));
  const dir = out();
  const doc = writeJson(dir, `terrain-${fault}`, sessionDoc(`terrain-${fault}`, TERRAIN_VIEW.size, terrainItems(program.sha)));
  const clicks = [BEFORE, DIG.faultStep].flatMap((frame) => everyChunk(null).map((c) => ({ frame, at: c.at })));
  const [reply] = runGpu(bin('deep-gpu'), dir, [view3d({ doc, size: TERRAIN_VIEW.size, assets: assetOf(dir, program), from: BEFORE, frames: 2, capture: [BEFORE, DIG.faultStep], clicks })], what, planted);
  const frames = framesOf(reply!, what);
  const [sound, faulty] = [frameAt(frames, BEFORE, what), frameAt(frames, DIG.faultStep, what)];
  const failures = [...clickFailures(sound, everyChunk(null)), ...clickFailures(faulty, everyChunk(DIG.faultChunk))];
  const shown = (frame: typeof sound, c: number): number => codesApart(finalOf(dir, frame, what), terraceOf(c), SKY);
  for (let c = 0; c < DIG.chunks; c++) {
    if (!(shown(sound, c) >= 16)) failures.push(`frame ${BEFORE}, chunk ${c}'s terrace: its pixel is the sky's, so the chunk isn't drawn before the fault`);
    const apart = shown(faulty, c);
    if (c === DIG.faultChunk && !(apart <= 2)) failures.push(`frame ${DIG.faultStep}, chunk ${c}'s terrace: its pixel is ${apart} code values off the sky's, so the chunk out of range is still drawn`);
    if (c !== DIG.faultChunk && !(apart >= 16)) failures.push(`frame ${DIG.faultStep}, chunk ${c}'s terrace: its pixel is the sky's, so a chunk in range stopped drawing`);
  }
  return failures;
}
function raisedFailures(fault: DigFault, value: Wanted): string[] {
  const program = assembled(dig(fault));
  const dir = out();
  const doc = docId(fault === 'index' ? 21 : 22);
  const document = agentDoc(`Terrain ${fault}`, TERRAIN_VIEW.size, terrainItems(program.sha), { digger: storedIn(dir, program) });
  const [shown, before, at] = runShow(bin('deep-show'), { evidence: dir, docs: [doc], calls: [showCall(doc, document), evalCall(doc, BEFORE), evalCall(doc, DIG.faultStep)] }, `the terrain (${fault})`);
  return [
    ...presentedFailures(shown!, `the terrain (${fault})`),
    ...quietRangeFailures(before!['issues'], TERRAIN, `step ${BEFORE}`),
    ...rangeIssueFailures(at!['issues'], { item: TERRAIN, chunk: DIG.faultChunk, step: DIG.faultStep, value }, `step ${DIG.faultStep}`),
    ...strayRangeFailures(at!['issues'], TERRAIN, SOUND, `step ${DIG.faultStep}`),
  ];
}

describe(`${ID} a chunk whose index or value goes out of range is hidden and named, and the others draw`, () => {
  it(`${ID} an index past chunk 1's vertex count at step 50 hides chunk 1, which isn't drawn or hit, and raises mesh.out_of_range naming chunk 1, the value and step 50, while the other chunks draw`, () => {
    requireMetal();
    none(drawnFailures('index'), 'chunk 1 is drawn and hit at step 49 and neither at step 50, and chunks 0, 2 and 3 are drawn and hit at both');
    none(raisedFailures('index', PAST_THE_COUNT), `mesh.out_of_range at step 50 alone, naming terrain, chunk 1, the index's value ${PAST_THE_COUNT} and step 50`);
  }, DRAWN);

  it(`${ID} a NaN position does the same`, () => {
    requireMetal();
    none(drawnFailures('nan'), 'chunk 1 is drawn and hit at step 49 and neither at step 50, and chunks 0, 2 and 3 are drawn and hit at both');
    none(raisedFailures('nan', 'not finite'), 'mesh.out_of_range at step 50 alone, naming terrain, chunk 1, a value that is not finite and step 50');
  }, DRAWN);

  it(`${ID} a planted mesh that clamps the index draws chunk 1 and fails, naming the chunk`, () => {
    requireMetal();
    failsNaming(drawnFailures('index', 'mesh_clamps_index'), [/frame 50, chunk 1's terrace/, /terrain#1|still drawn/], 'mesh_clamps_index');
  }, DRAWN);
});
