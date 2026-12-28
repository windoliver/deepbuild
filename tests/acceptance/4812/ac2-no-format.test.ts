import { describe, expect, test } from 'vitest';
import { CRITERIA, DOC, FRAMES, PLAIN, PLAIN_TEMPLATE, TIMEOUT, baseHashes, frameHashes, playTexts, prebuild, prebuildShow, show, spinScene, useTemp, writtenValues } from './helpers.ts';

prebuild(['release']);
prebuildShow(['full']);

const ID = CRITERIA[2];
const temp = useTemp();

describe(`${ID} a readout that names no format`, () => {
  test(`${ID} a readout templated ${PLAIN_TEMPLATE} shows every digit its output writes, at every frame`, () => {
    const scene = spinScene({ [PLAIN]: PLAIN_TEMPLATE });
    const written = writtenValues(scene, PLAIN);
    expect(written.problems, written.problems.join('\n')).toEqual([]);
    expect(written.values.length, 'the bake holds the output at each of the scene\'s frames').toBe(FRAMES.length);
    const played = playTexts(scene, DOC(2), temp(), [PLAIN], FRAMES);
    expect(played.presented, 'the scene is presented').toBe('');
    const failures = FRAMES.flatMap((f) => {
      const want = `${String(written.values[f])} °/s`;
      const got = played.texts[f]![PLAIN];
      return got === want ? [] : [`frame ${f}: the readout shows ${show(got)}, its output writes ${want}`];
    });
    console.log(`at 1 s the readout shows ${show(played.texts[FRAMES.length - 1]![PLAIN])}`);
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  test(`${ID} the scene with a readout templated ${PLAIN_TEMPLATE} keeps the base's frame hashes at 0, 0.5 and 1 s`, () => {
    const recorded = frameHashes(spinScene({ [PLAIN]: PLAIN_TEMPLATE }), DOC(3), temp());
    expect(recorded.presented, 'the scene is presented').toBe('');
    console.log(`frame hashes: ${show(recorded.hashes)}`);
    expect(recorded.hashes, `the cross-machine record's raster hashes are the base's: ${show(recorded.reply)}`).toEqual(baseHashes());
  }, TIMEOUT);
});
