import { describe, it } from 'vitest';
import { FAILED, arr, blocked, failsNaming, film3d, isObject, mode, none, num, objs, requireGpu, shown, useBins, useOut, writeJson } from '../464/helpers.ts';
import { cube, deepGpu, drawn, filmLook, pin, view } from '../3968/helpers.ts';
import { AC, LIFTED, SKIPS_TRANSFORM, contrast, luminance, unrefusedLook, wordsOnGround } from './helpers.ts';

const bins = useBins(['deep-gpu']);
const out = useOut();

describe(`${AC[1]} view3d holds each role's color through the pinned LUT to the status distance`, () => {
  it(`${AC[1]} a LUT that moves the lamp onto the running color is refused with status_distance, the lamp and running where status shows; the same look draws where nothing binds status, and a LUT that keeps every role clear draws with status bound`, () => {
    requireGpu();
    none(unrefusedLook(bins.bin('deep-gpu'), out()), `${AC[1]} the status distance through the LUT`);
  });
});

describe(`${AC[3]} the legend's words read on a dark ground a pinned LUT lifts to a light one`, () => {
  it(`${AC[3]} each of the legend's words keeps at least 4.5:1 against the lifted ground, both read from the frame's pixels`, () => {
    requireGpu();
    const dir = out();
    const lut = pin(dir, 'lifted.cube', cube(33, LIFTED, 'lifted').text);
    const doc = writeJson(dir, 'film.json', film3d('film-legend-5686', true));
    const reply = deepGpu(bins.bin('deep-gpu'), [{ out: dir, calls: [view(doc, filmLook('legend-5686', lut), [lut], { states: FAILED })] }])[0]![0]!;
    const { final } = drawn(dir, reply, 'the bound film whose LUT lifts its ground');
    const status = isObject(reply['status']) ? reply['status'] : blocked(`view3d reports no status: ${shown(reply)}`);
    const legend = objs(status['legend'], 'status.legend');
    if (legend.length === 0) blocked('the bound film draws no legend');
    const problems = legend.flatMap((entry) => {
      const [x, y, w, h] = arr(entry['label'], "the box of the legend's words").map((v) => num(v, 'a side')) as [number, number, number, number];
      const ground = mode(final, (px, py) => px >= x - 4 && px < x + w + 4 && py >= y - 4 && py < y + h + 4);
      if (luminance(ground) < 0.5) blocked(`the LUT leaves the ground behind the legend dark, at ${ground.join(', ')}`);
      const ratio = wordsOnGround(final, entry['label'], ground);
      return ratio >= 4.5 ? [] : [`the legend's words for ${shown(entry['state'])} keep ${ratio.toFixed(2)}:1 at most against the ground drawn behind them, ${ground.join(', ')}`];
    });
    none(problems, `${AC[3]} the legend over the lifted ground`);
  });
});

describe(`${AC[4]} a check that runs the grade alone fails criterion 1`, () => {
  it(`${AC[4]} the planted status_check_skips_transform draws the look criterion 1 refuses, and so fails it`, () => {
    requireGpu();
    failsNaming(unrefusedLook(bins.bin('deep-gpu'), out(), SKIPS_TRANSFORM), ['view3d draws the film, where status_distance is due'], 'status_check_skips_transform');
  });
});
