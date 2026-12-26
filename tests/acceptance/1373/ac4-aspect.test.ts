import { describe, expect, it } from 'vitest';
import {
  FLANKS, Script, TIMEOUT, aspectApart, cone, flankPoint, fmt, measureIn, notPresented, readingText, runShow, scenario, show, toScreen, useShow, useTemp,
} from './helpers.ts';

const AC4 = 'AC4 #1373.cc8f0c2a';
const bin = useShow();
const temp = useTemp();

describe(`${AC4} aspect on the cone: 90° on the east flank, 0° on the north`, () => {
  it(`${AC4} a hover on the cone's east flank reads aspect 90° within 1°, and on the north flank 0° within 1°`, () => {
    const f = cone(6);
    const s = new Script();
    const shown = s.present(f.id, f.document);
    s.measure(true);
    const east = s.hover(toScreen(f.cam, flankPoint(FLANKS.east)));
    const north = s.hover(toScreen(f.cam, flankPoint(FLANKS.north)));
    const answer = runShow(bin(), scenario(temp(), f.id, f.size, s.calls), 'AC4 the cone');
    expect(answer.ok, `deep-show run takes the scenario: ${show(answer.raw, 2000)}`).toBe(true);
    const r = answer.replies;
    expect(notPresented(r[shown]), 'the cone is presented').toBe('');
    const off = ([['east', east, 90], ['north', north, 0]] as [string, number, number][]).flatMap(([name, i, want]) => {
      const m = measureIn(r[i]);
      const aspect = m.reading?.geo?.aspect_deg;
      if (typeof aspect !== 'number') return [`the ${name} flank at ${fmt(flankPoint(FLANKS[name as 'east' | 'north']))} reads no aspect: ${readingText(m)}`];
      return aspectApart(aspect, want) <= 1 ? [] : [`the ${name} flank reads aspect ${aspect}°, not ${want}° within 1°`];
    });
    expect(off, 'each flank faces its compass direction, 0 north and 90 east').toEqual([]);
  }, TIMEOUT);
});
