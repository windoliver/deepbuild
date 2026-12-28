import { describe, expect, it } from 'vitest';
import {
  BLOCK_TOP, FLANKS, Script, TIMEOUT, cone, flankPoint, measureIn, notPresented, numbersIn, readingText, runShow, scenario, show, toScreen, useShow, useTemp,
} from './helpers.ts';

const AC5 = 'AC5 #1373.d13a1faf';
const bin = useShow();
const temp = useTemp();

describe(`${AC5} a point off the plate reads no number and says why`, () => {
  it(`${AC5} a hover on a part beside the plate reads no number and says why, where a hover on the plate reads all five`, () => {
    const f = cone(7);
    const s = new Script();
    const shown = s.present(f.id, f.document);
    s.measure(true);
    const onPlate = s.hover(toScreen(f.cam, flankPoint(FLANKS.east)));
    const offPlate = s.hover(toScreen(f.cam, BLOCK_TOP));
    const answer = runShow(bin(), scenario(temp(), f.id, f.size, s.calls), 'AC5 hovers on and off the plate');
    expect(answer.ok, `deep-show run takes the scenario: ${show(answer.raw, 2000)}`).toBe(true);
    const r = answer.replies;
    expect(notPresented(r[shown]), 'the cone with a block beside it is presented').toBe('');
    const on = measureIn(r[onPlate]);
    expect(numbersIn(on.reading?.geo ?? null), `a hover on the plate reads longitude, latitude, elevation, slope and aspect: ${readingText(on)}`).toEqual(['lon', 'lat', 'elevation_m', 'slope_deg', 'aspect_deg']);
    const off = measureIn(r[offPlate]);
    expect(off.reading, `a hover off the plate still gives a reading: ${readingText(off)}`).not.toBeNull();
    expect(numbersIn(off.reading!.geo), `a hover on the block beside the plate reads no number: ${readingText(off)}`).toEqual([]);
    expect(off.reading!.why, `a hover off the plate says why it reads no number: ${readingText(off)}`).toEqual(expect.any(String));
  }, TIMEOUT);

  it(`${AC5} a measure from the plate to a part beside it reads no km and no rise and says why, where two points on the plate read both`, () => {
    const f = cone(8);
    const s = new Script();
    const shown = s.present(f.id, f.document);
    s.measure(true);
    s.click(toScreen(f.cam, flankPoint(FLANKS.west)));
    const both = s.click(toScreen(f.cam, flankPoint(FLANKS.east)));
    s.click(toScreen(f.cam, flankPoint(FLANKS.west)));
    const mixed = s.click(toScreen(f.cam, BLOCK_TOP));
    const answer = runShow(bin(), scenario(temp(), f.id, f.size, s.calls), 'AC5 measures on and off the plate');
    expect(answer.ok, `deep-show run takes the scenario: ${show(answer.raw, 2000)}`).toBe(true);
    const r = answer.replies;
    expect(notPresented(r[shown]), 'the cone with a block beside it is presented').toBe('');
    const on = measureIn(r[both]);
    expect([on.a?.item, on.b?.item], `the first two clicks place A and B on the plate: ${readingText(on)}`).toEqual(['ground', 'ground']);
    expect([typeof on.reading?.km, typeof on.reading?.rise_m], `two points on the plate read km and rise_m: ${readingText(on)}`).toEqual(['number', 'number']);
    const off = measureIn(r[mixed]);
    expect([off.a?.item, off.b?.item], `the next two clicks place A on the plate and B on the block: ${readingText(off)}`).toEqual(['ground', 'block']);
    expect(off.reading, `a measure off the plate still gives a reading: ${readingText(off)}`).not.toBeNull();
    expect([off.reading!.km, off.reading!.rise_m], `a measure to a point off the plate reads no km and no rise: ${readingText(off)}`).toEqual([null, null]);
    expect(off.reading!.why, `a measure to a point off the plate says why it reads no number: ${readingText(off)}`).toEqual(expect.any(String));
  }, TIMEOUT);
});
