import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, BURST, DOC, FLICKS_PER_MS, FRAME, FULL, TIMEOUT, arr, bgra, blake3, burstDoc, cellsOf, crop, flicksOf, framesOf, importSheet, imported, importedFrames, isObject,
  jsonOutput, macOnly, none, obj, picture, putEvidence, sameCells, sheetCall, sheetFiles, showRun, snapshotPicture, useShow, useTemp, type JsonObject,
} from './helpers.ts';

const shows = useShow([FULL]);
const temp = useTemp();

function exported(): { json: Buffer; pages: Buffer[]; durations: number[]; cells: ReturnType<typeof cellsOf> } {
  const out = join(temp(), 'burst.json');
  const [reply] = showRun(shows.bin(FULL), temp(), [[DOC.a, burstDoc()]], [sheetCall(DOC.a, out, BURST.frames, { item: 'burst', pivot: 'burst#emitter' })], 'the burst sheet');
  expect(reply!['outcome'], 'the burst sheet is exported').toBe('exported');
  const sheet = sheetFiles(out, 1, false, 'the burst sheet');
  const frames = framesOf(sheet.json, 'burst.json');
  return { json: sheet.jsonBytes, pages: sheet.pages, durations: frames.map((f) => f.duration), cells: cellsOf([picture(sheet.pages[0]!, 'burst.png')], frames) };
}

const startOf = (durations: number[], k: number): number => durations.slice(0, k).reduce((a, d) => a + d, 0);

function flipbookItem(fragment: JsonObject): [string, JsonObject] {
  const items = Object.entries(obj(fragment['items'], 'the fragment\'s items')).filter(([, i]) => isObject(i) && i['name'] === 'burst');
  expect(items.length, 'the fragment holds one flipbook item named for the tag burst').toBe(1);
  return [items[0]![0], obj(items[0]![1], 'the flipbook item')];
}

describe(`${AC[2]} the burst sheet read back by the sprite import: its cells, durations, tag, beat and pivot, and the flipbook against the live render`, () => {
  it(`${AC[2]} the import's 18 frames equal the cells byte for byte, the clip burst holds frames 0 to 17 for the JSON's durations, the beat comes back as a beat marker in frame 6, and the pivot (49, 49) as the flipbook's anchor`, async () => {
    const sheet = exported();
    const outputs = imported(await importSheet(sheet.json, sheet.pages), 'the burst sheet');
    none(sameCells(importedFrames(outputs, 'the import'), sheet.cells, 'the imported frames'), 'the import\'s frames against the exported cells');
    expect(jsonOutput(outputs, 'clips', 'the import'), 'clips: the tag burst, frames 0 to 17 with the JSON\'s durations').toEqual({ burst: sheet.durations.map((ms, frame) => ({ frame, ms })) });
    const fragment = jsonOutput(outputs, 'fragment', 'the import');
    const markers = Object.values(jsonOutput(outputs, 'markers', 'the import')).map((m, i) => obj(m, `markers[${i}]`));
    const beats = markers.filter((m) => m['kind'] === 'beat');
    expect([markers.length, beats.length], 'the import\'s markers: the one beat and no hit').toEqual([1, 1]);
    const at = flicksOf(beats[0]!['t'], 'the beat marker\'s t') / FLICKS_PER_MS;
    const f = BURST.beatFrame;
    expect(at >= startOf(sheet.durations, f) && at < startOf(sheet.durations, f + 1), `the beat marker at ${at} ms lies in frame ${f}, [${startOf(sheet.durations, f)}, ${startOf(sheet.durations, f + 1)}) ms`).toBe(true);
    const [, item] = flipbookItem(fragment);
    const anchor = arr(obj(obj(item['params'], 'params')['atlas'], 'params.atlas')['anchor'], 'params.atlas.anchor');
    expect(anchor.map((v) => Number(v)), 'the flipbook\'s atlas anchor is the pivot over the cell').toEqual([BURST.pivot[0] / BURST.cell[0], BURST.pivot[1] / BURST.cell[1]].map((v) => expect.closeTo(v, 6)));
    expect(arr(obj(item['at'], 'at')['pos'], 'at.pos').slice(0, 2), 'the flipbook sits at the pivot, so its frame fills the fragment').toEqual([...BURST.pivot]);
  }, TIMEOUT);

  it(`${AC[2]} a flipbook item drawing the import at 30 fps shows, in each frame's time, a picture equal by BLAKE3 to the live render of the burst at that frame's time, on this machine`, async () => {
    macOnly('the flipbook against the live render');
    const sheet = exported();
    const outputs = imported(await importSheet(sheet.json, sheet.pages), 'the burst sheet');
    const fragment = jsonOutput(outputs, 'fragment', 'the import');
    const evidence = temp();
    expect(Object.keys(obj(fragment['assets'], 'the fragment\'s assets')), 'the fragment names the import\'s atlas by its SHA-256').toContain(putEvidence(evidence, outputs['atlas']!));
    const flipbook = { ...fragment, transport: { span: '0.6s', frame_rate: [30, 1] } };
    const ks = Array.from({ length: BURST.frames }, (_, k) => k);
    const calls = ks.flatMap((k) => [
      { call: 'eval', doc: DOC.b, t: Math.round((2 * startOf(sheet.durations, k) + sheet.durations[k]!) * (FLICKS_PER_MS / 2)), pixels: true },
      { call: 'eval', doc: DOC.a, t: k * FRAME, pixels: true },
    ]);
    const replies = showRun(shows.bin(FULL), evidence, [[DOC.a, burstDoc()], [DOC.b, flipbook]], calls, 'the flipbook and the live burst');
    const origin = [BURST.emitter[0] - BURST.pivot[0], BURST.emitter[1] - BURST.pivot[1]];
    const failures = ks.flatMap((k) => {
      const shown = snapshotPicture(evidence, replies[2 * k]!, `the flipbook in frame ${k}`);
      const live = crop(snapshotPicture(evidence, replies[2 * k + 1]!, `the live burst at frame ${k}'s time`), [origin[0]!, origin[1]!, BURST.cell[0], BURST.cell[1]]);
      if (shown.width !== BURST.cell[0] || shown.height !== BURST.cell[1]) return [`the flipbook draws ${shown.width} × ${shown.height} in frame ${k}, not the cell's ${BURST.cell.join(' × ')}`];
      const [a, b] = [blake3(bgra(shown)), blake3(bgra(live))];
      return a === b ? [] : [`frame ${k}: the flipbook shows ${a}, the live render at ${k * FRAME} flicks is ${b}`];
    });
    none(failures, 'the flipbook against the live render, frame by frame');
  }, TIMEOUT);
});
