import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, LAMP, PLANTED, SHARE, TIMEOUT, canonicalStill, exportShare, lampDoc, namesTime, receiptOf, refusedUnwritten, show, sharePng, useRun,
  type JsonObject,
} from './helpers.ts';

const run = useRun();

function emptyStillRefusal(planted?: string): string[] {
  const what = planted ? `the lamp's still at ${LAMP.emptyAt} s (planted ${planted})` : `the lamp's still at ${LAMP.emptyAt} s`;
  const { reply, out } = exportShare(run.bin(), run.dir(), lampDoc(), 'web', { ...SHARE, still: `${LAMP.emptyAt}s` }, join(run.dir(), 'web'), what, planted);
  const f: string[] = [];
  if (reply['outcome'] !== 'refused') f.push(`${what}: the export is ${String(reply['outcome'])}, not refused, though the camera sees only the background: ${show(reply, 800)}`);
  else {
    refusedUnwritten(reply, out, what);
    if (!namesTime(reply, LAMP.emptyAt)) f.push(`${what}: the refusal doesn't name the time ${LAMP.emptyAt}s: ${show(reply, 800)}`);
  }
  return f;
}

describe(`${AC[3]} a share still set to a marker is that marker's first frame`, () => {
  it(`${AC[3]} with still set to the marker ${LAMP.turn}, share.png equals the canonical still at that marker by hash, and differs from the still at 0 s`, () => {
    const dir = run.dir();
    const evidence = run.dir();
    const doc = lampDoc();
    const { reply, out } = exportShare(run.bin(), evidence, doc, 'web', { ...SHARE, still: LAMP.turn }, join(dir, 'web'), `the lamp shared at the marker ${LAMP.turn}`);
    receiptOf('web', reply, `the lamp shared at the marker ${LAMP.turn}`);
    const still = sharePng(out, `the lamp shared at the marker ${LAMP.turn}`);
    const atMarker = canonicalStill(run.bin(), evidence, doc, { marker: LAMP.turn }, join(dir, 'marker'), `the canonical still at the marker ${LAMP.turn}`);
    const atZero = canonicalStill(run.bin(), evidence, doc, { t: '0s' }, join(dir, 'zero'), 'the canonical still at 0 s');
    expect(atMarker, 'the fixture: the still at the marker differs from the still at 0 s').not.toBe(atZero);
    expect(still.pixels, `share.png's pixels equal the canonical still at the marker ${LAMP.turn}`).toBe(atMarker);
  }, TIMEOUT);
});

describe(`${AC[4]} a still in which the camera sees only the background is refused, naming the time`, () => {
  it(`${AC[4]} the lamp's still at ${LAMP.emptyAt} s, the camera panned off every item, is refused naming the time and nothing is written; at ${LAMP.onScreenAt} s it exports`, () => {
    expect(emptyStillRefusal(), 'the empty still').toEqual([]);
    const share: JsonObject = { ...SHARE, still: `${LAMP.onScreenAt}s` };
    const { reply, out } = exportShare(run.bin(), run.dir(), lampDoc(), 'web', share, join(run.dir(), 'web'), `the lamp's still at ${LAMP.onScreenAt} s`);
    receiptOf('web', reply, `the lamp's still at ${LAMP.onScreenAt} s`);
    sharePng(out, `the lamp's still at ${LAMP.onScreenAt} s`);
  }, TIMEOUT);

  it(`${AC[4]} a planted export that takes a still from an empty view fails the refusal check`, () => {
    const f = emptyStillRefusal(PLANTED.emptyStill);
    expect(f.length, `planted ${PLANTED.emptyStill}: the refusal check fails it`).toBeGreaterThan(0);
    expect(f.some((m) => m.includes('not refused')), `planted ${PLANTED.emptyStill}: the failure says it wasn't refused: ${f.join(' | ')}`).toBe(true);
  }, TIMEOUT);
});
