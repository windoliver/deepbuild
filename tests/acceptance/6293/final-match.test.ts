import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FRAME, THICK, THIN, WHOLE_CLOUD_LEAST_LOG2, YARD_ITEMS, cloudDoc, roomDoc, yardDoc } from './fixtures.ts';
import { AC, LIMIT_EV, TIMEOUT, draw, luminancesOf, meanLog2, passedMatches, refusedMatches, shown, useDir, useGpu, type Match, type Traced } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const thick: Traced = { doc: cloudDoc(THICK), size: FRAME, bounces: 128 };
const thin: Traced = { doc: cloudDoc(THIN), size: FRAME, bounces: 128 };
const room: Traced = { doc: roomDoc(), size: FRAME, bounces: 8 };
const yard: Traced = { doc: yardDoc(), size: FRAME, bounces: 8 };
const byItem = (matches: Match[]): Match[] => [...matches].sort((a, b) => a.item.localeCompare(b.item));

describe(`${AC[1]} the thick cloud passes`, () => {
  it(`${AC[1]} the thick cloud's final, holding all its scattered light, is answered at the default limits with its silhouette matched`, () => {
    const out = dir(); const { finals: [final] } = draw(gpu(), out, { finals: [thick] });
    const matches = passedMatches(final!, 'the thick cloud\'s final');
    expect(matches.map((m) => [m.frame, m.item]), 'final.match read frame 0 and the mast').toContainEqual([0, 'mast']);
    for (const m of matches) expect(m.iou, `final.match ${shown(m)}`).toBeGreaterThanOrEqual(0.99);
    expect(meanLog2(luminancesOf(out, final!, FRAME, 'the thick cloud\'s final')), 'the mean log2 luminance of a final that holds every scatter').toBeGreaterThan(WHOLE_CLOUD_LEAST_LOG2);
  }, TIMEOUT);

  it(`${AC[1]} planted path_cut_short, a final that stops early and so nears the live frame, is not taken for the whole cloud`, () => {
    const out = dir(); const { finals: [final] } = draw(gpu(), out, { finals: [{ ...thick, wideLimits: true }] }, 'path_cut_short');
    expect(meanLog2(luminancesOf(out, final!, FRAME, 'the thick cloud\'s short final')), 'the mean log2 luminance of a final cut short').toBeLessThan(WHOLE_CLOUD_LEAST_LOG2);
  }, TIMEOUT);
});

describe(`${AC[2]} a cloud 1 EV too bright fails`, () => {
  it(`${AC[2]} planted final_light_1ev_bright fails final.match on the thick cloud and on one forty times thinner, naming frame 3`, () => {
    const { finals } = draw(gpu(), dir(), { finals: [{ ...thick, frame: 3 }, { ...thin, frame: 3 }] }, 'final_light_1ev_bright');
    [THICK.id, THIN.id].forEach((id, k) => {
      for (const issue of refusedMatches(finals[k]!, `the ${id} 1 EV too bright`)) {
        expect(issue.frame, `the ${id}'s issue names its frame: ${shown(issue)}`).toBe(3);
        expect(Math.abs(issue.ev), `the ${id}'s issue names an exposure past the limit: ${shown(issue)}`).toBeGreaterThan(LIMIT_EV);
      }
    });
  }, TIMEOUT);
});

describe(`${AC[3]} a scene with no medium is judged as before`, () => {
  it(`${AC[3]} the open yard passes, the closed room lit by bounces alone is refused, and each reads the pictures' own gap`, () => {
    const out = dir(); const { live, finals } = draw(gpu(), out, { live: [yard, room], finals: [yard, { ...room, wideLimits: true }, room] });
    const [yardLive, roomLive] = live.map((r, k) => luminancesOf(out, r, FRAME, `the live ${['yard', 'room'][k]}`)) as [number[], number[]];
    const [yardFinal, roomFinal] = finals.slice(0, 2).map((r, k) => luminancesOf(out, r, FRAME, `the ${['yard', 'room'][k]}'s final`)) as [number[], number[]];

    const unlit = roomLive.flatMap((l, i) => (l < 1e-3 ? [i] : []));
    expect(unlit.length / roomLive.length, 'the share of the live room no sunlight reaches').toBeGreaterThan(0.8);
    expect(unlit.filter((i) => roomFinal[i]! > 1e-3).length / unlit.length, 'the share of it bounces light in the final').toBeGreaterThan(0.95);

    const yardMatches = passedMatches(finals[0]!, 'the yard\'s final'); const yardGap = meanLog2(yardFinal) - meanLog2(yardLive);
    expect(yardMatches.map((m) => m.item), 'final.match read the yard\'s items').toEqual(expect.arrayContaining([...YARD_ITEMS]));
    for (const m of yardMatches) {
      expect(m.iou, `the yard ${shown(m)}`).toBeGreaterThanOrEqual(0.99);
      expect(Math.abs(m.ev - yardGap), `the yard ${shown(m)} against its pictures' ${yardGap} EV`).toBeLessThan(0.01);
    }

    const roomMatches = passedMatches(finals[1]!, 'the room\'s final at wide limits'); const roomGap = meanLog2(roomFinal) - meanLog2(roomLive);
    for (const m of roomMatches) expect(Math.abs(m.ev - roomGap), `the room ${shown(m)} against its pictures' ${roomGap} EV`).toBeLessThan(0.01);
    expect(byItem(refusedMatches(finals[2]!, 'the room at the default limits')), 'the refusal names every item and number of the wide run').toEqual(byItem(roomMatches));
  }, TIMEOUT);

  it(`${AC[3]} planted final_light_1ev_bright fails final.match on the yard, each item 1 EV past its true reading`, () => {
    const { finals: [truth] } = draw(gpu(), join(dir(), 'truth'), { finals: [yard] }); const { finals: [bright] } = draw(gpu(), join(dir(), 'bright'), { finals: [yard] }, 'final_light_1ev_bright');
    const before = byItem(passedMatches(truth!, 'the yard\'s final')); const after = byItem(refusedMatches(bright!, 'the yard 1 EV too bright'));
    expect(after.map((m) => [m.frame, m.item, m.iou]), 'the refusal names each item with its frame and silhouette').toEqual(before.map((m) => [m.frame, m.item, m.iou]));
    after.forEach((m, i) => expect(Math.abs(m.ev - before[i]!.ev - 1), `${shown(m)} against ${shown(before[i])}`).toBeLessThan(0.05));
  }, TIMEOUT);
});
