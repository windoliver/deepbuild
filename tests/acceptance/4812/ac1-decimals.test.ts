import { describe, expect, test } from 'vitest';
import { CRITERIA, FORMATTED, FORMATTED_TEMPLATE, PLAIN, PLAIN_TEMPLATE, SECOND_FRAME, DOC, TIMEOUT, playTexts, prebuildShow, show, spinScene, useTemp } from './helpers.ts';

prebuildShow(['full']);

const ID = CRITERIA[1];
const temp = useTemp();

describe(`${ID} a readout whose template names 1 decimal for {value}`, () => {
  test(`${ID} a readout templated ${FORMATTED_TEMPLATE} shows 114.6 °/s where its output writes 114.59…°/s at 1 s`, () => {
    const scene = spinScene({ [FORMATTED]: FORMATTED_TEMPLATE, [PLAIN]: PLAIN_TEMPLATE });
    const played = playTexts(scene, DOC(1), temp(), [FORMATTED, PLAIN], [SECOND_FRAME]);
    expect(played.presented, 'the scene is presented, its world writing joint_velocity to both readouts').toBe('');
    const { [FORMATTED]: formatted, [PLAIN]: plain } = played.texts[0]!;
    console.log(`at 1 s: ${FORMATTED} shows ${show(formatted)}, ${PLAIN} shows ${show(plain)}`);
    const written = typeof plain === 'string' ? Number(plain.replace(' °/s', '')) : NaN;
    expect(written >= 114.55 && written < 114.65, `the output writes ${show(plain)} at 1 s, a value that rounds to 114.6`).toBe(true);
    expect(formatted, `the readout templated ${FORMATTED_TEMPLATE} shows the written ${show(plain)} to 1 decimal`).toBe('114.6 °/s');
  }, TIMEOUT);
});
