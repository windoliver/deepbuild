import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AC, CUT, DOC, FULL, TIMEOUT, failsNaming, isObject, metaOf, none, obj, show, sheetCall, showRun, swordCutDoc, useShow, useTemp, type JsonObject } from './helpers.ts';

const shows = useShow([FULL]);
const temp = useTemp();

function cutMeta(planted?: string): JsonObject {
  const out = join(temp(), 'cut.json');
  const [reply] = showRun(shows.bin(FULL), temp(), [[DOC.a, swordCutDoc()]], [sheetCall(DOC.a, out, CUT.frames, { item: 'blade' })], 'the sword-cut sheet', planted);
  expect(reply!['outcome'], `the sword-cut sheet is exported: ${show(reply)}`).toBe('exported');
  return metaOf(obj(JSON.parse(readFileSync(out, 'utf8')), 'cut.json'), 'cut.json');
}

function beatFailures(meta: JsonObject): string[] {
  const listed = Array.isArray(meta['beats']) ? meta['beats'].filter(isObject) : [];
  return CUT.beats.flatMap((b) => {
    const same = listed.filter((m) => m['kind'] === b.kind && m['time'] === b.time);
    if (!same.length) return [`meta.beats has no ${b.kind} at ${b.time} ms (frame ${b.frame}, hold ${b.hold} ms): ${show(meta['beats'] ?? null, 600)}`];
    return same.some((m) => m['frame'] === b.frame && m['hold'] === b.hold) ? [] : [`meta.beats' ${b.kind} at ${b.time} ms is ${show(same)}, not frame ${b.frame} holding ${b.hold} ms`];
  });
}

describe(`${AC[4]} the sword cut's hitstop match and beat marker under meta.beats`, () => {
  it(`${AC[4]} the hitstop match at 0.06 s holding 140 ms is a hit at 60 ms in frame 1 holding 140 ms, and the beat marker at 0.30 s a beat at 300 ms in frame 9 holding 0, and nothing else`, () => {
    const meta = cutMeta();
    none(beatFailures(meta), 'meta.beats');
    expect((meta['beats'] as unknown[]).length, `meta.beats lists the two and no more: ${show(meta['beats'] ?? null)}`).toBe(CUT.beats.length);
  }, TIMEOUT);

  it(`${AC[4]} a planted exporter that drops beats fails, naming the missing beat`, () => {
    failsNaming(beatFailures(cutMeta('sheet_drops_beats')), /no (hit at 60|beat at 300) ms/, 'the planted beat-dropping exporter');
  }, TIMEOUT);
});
